// Checks that your keys work. It only reads, so nothing is changed.
// Run from the main folder: node backend/check.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const axios = require('axios');
const mongoose = require('mongoose');

const INDEX = 'movie-users-index';
const DIMENSION = 388;
let problems = 0;
const ok = (name, text) => console.log(`OK       ${name}: ${text}`);
const bad = (name, text) => { problems += 1; console.log(`PROBLEM  ${name}: ${text}`); };
const reason = (error) => (error.response ? `it answered with error ${error.response.status}` : error.message);

// The database is empty. Look for the site's data under another name on the same cluster.
async function lookElsewhere(db) {
  const found = [];
  try {
    const { databases } = await db.admin().listDatabases({ nameOnly: true });
    for (const { name } of databases) {
      if (['admin', 'local', 'config', db.databaseName].includes(name)) continue;
      const other = mongoose.connection.getClient().db(name);
      const [users, movies] = await Promise.all(['users', 'movies'].map((c) => other.collection(c).countDocuments()));
      if (users + movies) found.push(`"${name}" (${users} users, ${movies} movies)`);
    }
  } catch (error) {
    console.log(`         Could not look at the other databases: ${error.message}`);
    return;
  }
  if (found.length) {
    bad('Atlas', `this database is empty, but the same cluster has data in ${found.join(', ')}.\n`
      + '         To use it, put its name in MONGO_URI after ".mongodb.net/" and before any "?".');
  } else {
    console.log('         This cluster has no site data. That is fine for a fresh start. If you expected old data, it is in another cluster.');
  }
}

async function atlas() {
  if (!process.env.MONGO_URI) return bad('Atlas', 'MONGO_URI is empty in backend/.env');
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
    const db = mongoose.connection.db;
    const [users, movies, clusters] = await Promise.all(
      ['users', 'movies', 'clusters'].map((name) => db.collection(name).countDocuments())
    );
    const summary = `database "${db.databaseName}" has ${users} users, ${movies} movies and ${clusters} clusters`;
    ok('Atlas', summary);
    if (users + movies === 0) await lookElsewhere(db);

    for (const name of ['users', 'movies']) {
      const wrong = await db.collection(name).countDocuments({
        'vector.0': { $exists: true },
        vector: { $not: { $size: DIMENSION } }
      });
      if (wrong) bad('Atlas', `${wrong} ${name} have a vector that is not ${DIMENSION} numbers long. Clustering will fail or be wrong.`);
    }
    const withVector = await db.collection('users').countDocuments({ 'vector.0': { $exists: true } });
    console.log(`         ${withVector} users have a vector and can be clustered`);
  } catch (error) {
    bad('Atlas', `${error.message}\n         Resume the cluster if it is paused, and allow your IP under Network Access.`);
  } finally {
    await mongoose.disconnect();
  }
}

async function pinecone() {
  if (!process.env.PINECONE_API_KEY) return bad('Pinecone', 'PINECONE_API_KEY is empty in backend/.env');
  try {
    const { data } = await axios.get(`${process.env.PINECONE_CONTROLLER_HOST || 'https://api.pinecone.io'}/indexes/${INDEX}`, {
      headers: { 'Api-Key': process.env.PINECONE_API_KEY, 'X-Pinecone-API-Version': '2025-04' },
      timeout: 15000
    });
    if (data.dimension !== DIMENSION) bad('Pinecone', `${INDEX} has dimension ${data.dimension}, but it must be ${DIMENSION}`);
    else ok('Pinecone', `${INDEX} exists (${data.dimension} dimensions, ${data.metric})`);
  } catch (error) {
    if (error.response?.status === 404) ok('Pinecone', `the key works. ${INDEX} does not exist yet, so the first start creates it.`);
    else if (error.response?.status === 401) bad('Pinecone', 'the key was refused');
    else bad('Pinecone', reason(error));
  }
}

async function omdb() {
  if (!process.env.OMDBAPI) return bad('OMDb', 'OMDBAPI is empty, so you can only rate movies already in the database');
  try {
    await axios.get('https://www.omdbapi.com/', { params: { apikey: process.env.OMDBAPI, t: 'Inception' }, timeout: 15000 });
    ok('OMDb', 'the key works');
  } catch (error) {
    bad('OMDb', error.response?.status === 401 ? 'the key was refused' : reason(error));
  }
}

async function tmdb() {
  const key = (process.env.TMDB_API_KEY || '').trim();
  if (!key) return bad('TMDB', 'TMDB_API_KEY is empty in backend/.env, so the home page and search will show no movies');
  const short = /^[0-9a-f]{32}$/i.test(key);
  try {
    await axios.get('https://api.themoviedb.org/3/movie/popular', {
      params: short ? { api_key: key } : {},
      headers: short ? {} : { Authorization: `Bearer ${key}` },
      timeout: 15000
    });
    ok('TMDB', 'the key works');
  } catch (error) {
    bad('TMDB', error.response?.status === 401 ? 'the key was refused' : `${reason(error)}. Some networks block TMDB.`);
  }
}

(async () => {
  for (const check of [atlas, pinecone, omdb, tmdb]) await check();
  console.log(problems ? `\n${problems} problem(s) found.` : '\nEverything works. Now run: node start.js');
  process.exitCode = problems ? 1 : 0;
})();
