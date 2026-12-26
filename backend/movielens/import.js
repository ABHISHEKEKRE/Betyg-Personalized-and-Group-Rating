// Fills the database in backend/.env with real ratings from MovieLens.
//   node backend/movielens/import.js            add the films, users and ratings (safe to run again)
//   node backend/movielens/import.js --remove   take them all out again
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const axios = require('axios');
const mongoose = require('mongoose');
const Movie = require('../models/movieModel');
const User = require('../models/userModel');
const Cluster = require('../models/clusterModel');
const Group = require('../models/userGroupModel');
const allowSameTitles = require('../starter/utils/movieIndexes');
const { createMovieEmbedding } = require('../starter/controllers/vectorController');
const sample = require('./sample.json'); // films: [imdbId, title, year], users: { id, ratings: [[film number, 1 to 10]] }

const TAG = 'movielens'; // stored as "source" on everything this script adds
const OMDB = process.env.OMDB_URL || 'https://www.omdbapi.com/';
const FETCH_AT_ONCE = 5;

// "source" isn't in the site's schemas, so write through the plain collections
const movies = () => Movie.collection;
const users = () => User.collection;

// The same MovieLens user always gets the same id, so running this again never makes duplicates
const userId = (id) =>
  new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`${TAG}:${id}`).digest('hex').slice(0, 24));

class StopImport extends Error {}

async function fetchFilm(imdbId) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { data } = await axios.get(OMDB, {
        params: { apikey: process.env.OMDBAPI, i: imdbId },
        timeout: 20000
      });
      if (data.Response === 'False' && /limit/i.test(data.Error || '')) throw new StopImport('limit');
      return data.Response === 'False' || !data.Title ? null : data;
    } catch (error) {
      if (error instanceof StopImport) throw error;
      const answer = error.response?.data?.Error || '';
      if (/limit/i.test(answer)) throw new StopImport('limit');
      if (error.response?.status === 401) throw new StopImport(`OMDb refused the key: ${answer || 'error 401'}`);
      // Don't print the whole error: it contains the key
      if (attempt === 4) throw new StopImport(`OMDb could not be reached (${error.code || error.response?.status || 'unknown error'})`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

// Same fields as when someone rates a new film on the site
async function buildFilm(data) {
  const number = (value) => (value && value !== 'N/A' ? Number(value) : 0);
  const film = {
    title: data.Title,
    year: parseInt(data.Year) || 0,
    rated: data.Rated || 'N/A',
    runtime: data.Runtime || 'N/A',
    genre: data.Genre && data.Genre !== 'N/A' ? data.Genre.split(', ') : [],
    director: data.Director || 'N/A',
    plot: data.Plot || 'N/A',
    actors: data.Actors || 'N/A',
    imdbRating: number(data.imdbRating),
    metascore: number(data.Metascore),
    personal_ratings: [],
    cluster_ratings: []
  };
  film.vector = await createMovieEmbedding(film);
  if (!film.vector) throw new StopImport('the text model did not load. Check your internet connection');
  return film;
}

// Returns imdbId -> { _id, title, vector } for every film that is in the database
async function addFilms() {
  const fields = { projection: { imdbId: 1, title: 1, vector: 1 } };
  const wanted = sample.films.map(([imdbId]) => imdbId);
  const known = new Map();
  for (const film of await movies().find({ imdbId: { $in: wanted } }, fields).toArray()) known.set(film.imdbId, film);

  const missing = sample.films.filter(([imdbId]) => !known.has(imdbId));
  console.log(`Films: ${known.size} already there, ${missing.length} to add.`);
  if (missing.length && !process.env.OMDBAPI) throw new StopImport('OMDBAPI is empty in backend/.env');

  const skipped = [];
  for (let start = 0; start < missing.length; start += FETCH_AT_ONCE) {
    const batch = missing.slice(start, start + FETCH_AT_ONCE);
    const answers = await Promise.allSettled(batch.map(([imdbId]) => fetchFilm(imdbId)));
    for (const [i, answer] of answers.entries()) {
      const [imdbId, name, year] = batch[i];
      if (answer.status === 'rejected') continue; // handled below, after saving the films that did arrive
      if (!answer.value) { skipped.push(`${name} (${year}): not in OMDb`); continue; }

      // The film may already be there because someone rated it on the site. Then use that one.
      const existing = await movies().findOne(
        { title: answer.value.Title, year: parseInt(answer.value.Year), imdbId: null, 'vector.0': { $exists: true } },
        { projection: { title: 1, vector: 1 } }
      );
      if (existing) {
        await movies().updateOne({ _id: existing._id }, { $set: { imdbId } });
        known.set(imdbId, existing);
        continue;
      }
      const film = { ...(await buildFilm(answer.value)), imdbId, source: TAG };
      const { insertedId } = await movies().insertOne(film);
      known.set(imdbId, { _id: insertedId, title: film.title, vector: film.vector });
    }
    const failed = answers.find((answer) => answer.status === 'rejected');
    if (failed) throw failed.reason;
    const done = Math.min(start + FETCH_AT_ONCE, missing.length);
    if (done % 50 === 0 || done === missing.length) console.log(`  ${done} of ${missing.length} films done`);
  }
  if (skipped.length) console.log(`Left out ${skipped.length} films:\n  ${skipped.join('\n  ')}`);
  return known;
}

async function addUsers(known) {
  const films = sample.films.map(([imdbId]) => known.get(imdbId));
  const userWrites = [];
  const byFilm = new Map(); // film _id -> its new ratings
  let count = 0;

  for (const { id, ratings } of sample.users) {
    const rated = ratings.filter(([film]) => films[film]).map(([film, rating]) => ({ film: films[film], rating }));
    if (rated.length < 3) continue;
    const _id = userId(id);

    // The same sum as the site does: each film's vector times its rating, divided by all the ratings
    const total = rated.reduce((sum, r) => sum + r.rating, 0);
    const vector = new Array(rated[0].film.vector.length).fill(0);
    for (const { film, rating } of rated) film.vector.forEach((value, i) => { vector[i] += (value * rating) / total; });

    userWrites.push({
      updateOne: {
        filter: { _id },
        update: {
          $set: {
            name: `MovieLensUser${id}`,
            username: `MovieLensUser${id}`,
            password: '!', // not a valid password hash, so nobody can log in to this account
            source: TAG,
            vector,
            ratings: rated.map(({ film, rating }) => ({
              _id: new mongoose.Types.ObjectId(), movie_id: film._id, movie_title: film.title, rating
            }))
          }
        },
        upsert: true
      }
    });
    for (const { film, rating } of rated) {
      const key = String(film._id);
      if (!byFilm.has(key)) byFilm.set(key, { _id: film._id, ratings: [] });
      byFilm.get(key).ratings.push({ _id: new mongoose.Types.ObjectId(), user_id: _id, prating: rating });
      count += 1;
    }
  }

  for (let start = 0; start < userWrites.length; start += 50) await users().bulkWrite(userWrites.slice(start, start + 50));

  // Take out these users' old ratings first, so that a second run doesn't count them twice
  const ids = sample.users.map(({ id }) => userId(id));
  await movies().updateMany({ 'personal_ratings.user_id': { $in: ids } }, { $pull: { personal_ratings: { user_id: { $in: ids } } } });
  const filmWrites = [...byFilm.values()].map(({ _id, ratings }) => ({
    updateOne: { filter: { _id }, update: { $push: { personal_ratings: { $each: ratings } } } }
  }));
  for (let start = 0; start < filmWrites.length; start += 100) await movies().bulkWrite(filmWrites.slice(start, start + 100));
  console.log(`Users: ${userWrites.length}, with ${count} ratings.`);
}

async function removeFromPinecone(ids) {
  const key = process.env.PINECONE_API_KEY;
  if (!key || !ids.length) return;
  try {
    const headers = { 'Api-Key': key, 'X-Pinecone-API-Version': '2025-04' };
    const control = process.env.PINECONE_CONTROLLER_HOST || 'https://api.pinecone.io';
    const { data } = await axios.get(`${control}/indexes/movie-users-index`, { headers, timeout: 20000 });
    const host = /^https?:/.test(data.host) ? data.host : `https://${data.host}`;
    for (let start = 0; start < ids.length; start += 500) {
      await axios.post(`${host}/vectors/delete`, { ids: ids.slice(start, start + 500) }, { headers, timeout: 20000 });
    }
    console.log('Pinecone: removed their vectors.');
  } catch (error) {
    if (error.response?.status === 404) return; // no index, or nothing was ever sent to it
    console.log(`Pinecone: could not remove their vectors (${error.response?.status || error.code}). They do no harm there.`);
  }
}

async function remove() {
  const ids = (await users().find({ source: TAG }, { projection: { _id: 1 } }).toArray()).map((user) => user._id);

  await movies().updateMany({ 'personal_ratings.user_id': { $in: ids } }, { $pull: { personal_ratings: { user_id: { $in: ids } } } });
  await Group.collection.updateMany({ members: { $in: ids } }, { $pull: { members: { $in: ids } } });

  // Clusters built with these users mean nothing without them. Everyone gets a new one at the next clustering run.
  if (await Cluster.collection.countDocuments({ 'users.user_id': { $in: ids } }, { limit: 1 })) {
    await Cluster.collection.deleteMany({});
    await users().updateMany({}, { $unset: { cluster_name: '' } });
    await movies().updateMany({}, { $set: { cluster_ratings: [] } });
    console.log('Clusters: cleared, because they were built with the MovieLens users.');
  }

  // Keep a film if a real user has rated it since
  const stillRated = await users().distinct('ratings.movie_id', { source: { $ne: TAG } });
  const films = await movies().deleteMany({ source: TAG, _id: { $nin: stillRated } });
  await movies().updateMany({ source: TAG }, { $unset: { source: '' } });

  // The users go last. If this is interrupted, running it again finishes the job.
  await users().deleteMany({ source: TAG });
  console.log(`Removed ${ids.length} MovieLens users and ${films.deletedCount} films. Real accounts and their ratings are untouched.`);
  await removeFromPinecone(ids.map(String));
}

async function main() {
  if (!process.env.MONGO_URI) throw new StopImport('MONGO_URI is empty in backend/.env');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  console.log(`Database: "${mongoose.connection.db.databaseName}"`);
  if (process.argv.includes('--remove')) return remove();

  const log = console.log;
  console.log = (...args) => { if (!String(args[0]).startsWith('✅ Embedding')) log(...args); }; // one line per film is too much
  await allowSameTitles();
  await addUsers(await addFilms());
  console.log('\nDone. Now start the site with "node start.js".');
}

main()
  .catch((error) => {
    process.exitCode = 1;
    if (error instanceof StopImport && error.message === 'limit') {
      console.error("\nOMDb's daily limit is reached. The films so far are saved. Run this again tomorrow and it carries on from here.");
    } else if (error instanceof StopImport) {
      console.error(`\nStopped: ${error.message}.\nWhat was added so far is saved. Run this again to carry on.`);
    } else {
      console.error(`\nStopped: ${error.message}`);
    }
  })
  .finally(() => mongoose.disconnect());
