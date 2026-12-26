const axios = require('axios');
const Movie = require('./../../models/movieModel');
const Usage = require('./../../models/usageModel');
const { createMovieEmbedding } = require('./../controllers/vectorController');
const tmdb = require('./tmdb');

const OMDB = process.env.OMDB_URL || 'https://www.omdbapi.com/';
const KEEP = 500;
const looked = new Map(); // title, year and ids -> film, so that opening a page again costs no OMDb lookup

// "status" and "message" go to the visitor. "reason" tells the import what to do:
// limit, key and offline mean "try again later", missing means that OMDb doesn't have the film.
function problem(status, reason, message) {
  return Object.assign(new Error(message), { status, reason });
}

const today = () => new Date().toISOString().slice(0, 10);

async function lookupsToday() {
  return (await Usage.findById(today()).lean())?.omdb || 0;
}

async function askOmdb(params) {
  if (!process.env.OMDBAPI) {
    throw problem(503, 'key', 'This movie is not in the database yet. Add your OMDb key (OMDBAPI) to backend/.env to add new movies.');
  }
  await Usage.updateOne({ _id: today() }, { $inc: { omdb: 1 } }, { upsert: true });
  let data;
  try {
    ({ data } = await axios.get(OMDB, { params: { apikey: process.env.OMDBAPI, ...params }, timeout: 15000 }));
  } catch (error) {
    // Never pass the axios error on: it contains the key
    data = error.response?.data;
    if (!/limit/i.test(data?.Error || '')) {
      if (error.response?.status === 401) throw problem(503, 'key', 'OMDb refused the key (OMDBAPI) in backend/.env');
      throw problem(502, 'offline', `OMDb could not be reached (${error.response?.status || error.code || 'unknown error'})`);
    }
  }
  if (data?.Response === 'False' && /limit/i.test(data.Error || '')) {
    throw problem(503, 'limit', "Today's lookups for new movies are used up. Try this movie again tomorrow.");
  }
  return data?.Response === 'False' ? null : data;
}

// exact: only accept a film with this title, from this year or the year before or after
// yearIsSure: TMDB was asked too, so don't spend a second lookup on other years
async function askByTitle(title, year, { exact, yearIsSure }) {
  // The year tells films with the same title apart. TMDB and OMDb don't always agree on it, so also try without.
  const right = (data) => data && (!exact ||
    (tmdb.sameTitle(data.Title, title) && Math.abs(parseInt(data.Year) - year) <= 1));
  const data = year ? await askOmdb({ t: title, y: year }) : null;
  if (right(data)) return data;
  if (yearIsSure) return null;
  const other = await askOmdb({ t: title });
  return right(other) ? other : null;
}

// Looks a film up on OMDb and gives it a vector. It doesn't save anything.
async function newFilm({ title, year, tmdbId, imdbId, exact = false, yearIsSure = false }) {
  const key = [title, year, tmdbId, imdbId, exact, yearIsSure].join('|');
  if (looked.has(key)) return looked.get(key);

  // The IMDb id is the only sure way to get the right film. TMDB knows it.
  let id = imdbId;
  if (!id && tmdbId) id = await tmdb.imdbIdOf(tmdbId).catch(() => null);
  let data = id ? await askOmdb({ i: id }) : null;
  const sure = Boolean(data);
  if (!data) data = await askByTitle(title, year, { exact, yearIsSure });
  if (!data) throw problem(404, 'missing', 'Movie not found in OMDB');
  if (!data.Title) throw problem(500, 'missing', 'Invalid movie data');

  const film = {
    title: data.Title,
    year: parseInt(data.Year) || 0,
    rated: data.Rated || 'N/A',
    runtime: data.Runtime || 'N/A',
    genre: data.Genre ? data.Genre.split(', ') : [],
    director: data.Director || 'N/A',
    plot: data.Plot || 'N/A',
    actors: data.Actors || 'N/A',
    imdbRating: parseFloat(data.imdbRating) || 0,
    metascore: Number(data.Metascore) || 0,
    ...(data.imdbID && { imdbId: data.imdbID }),
    ...(sure && tmdbId && { tmdbId })
  };
  film.vector = await createMovieEmbedding(film);
  if (!film.vector) throw problem(500, 'offline', 'Failed to generate movie embedding');

  if (looked.size >= KEEP) looked.delete(looked.keys().next().value);
  looked.set(key, film);
  return film;
}

const FIELDS = 'title year imdbId tmdbId';

// Finds a film in our database from what the site knows about it: TMDB's title, year and id
async function findMovie({ title, year, tmdbId }) {
  if (tmdbId) {
    const movie = await Movie.findOne({ tmdbId }).select(FIELDS).lean();
    if (movie) return movie;
  }
  const movies = (await Movie.find({ title: String(title) }).select(FIELDS).lean())
    .filter((movie) => !tmdbId || !movie.tmdbId); // one with another TMDB id is another film
  const wanted = parseInt(year);
  if (!wanted) return movies[0] || null;
  // OMDb and TMDB can be a year apart, for example when a film first ran at a festival
  return movies.find((movie) => movie.year === wanted)
    || movies.find((movie) => Math.abs(movie.year - wanted) === 1)
    || null;
}

// Finds the film that newFilm() returned, in case it is in our database under another name
async function findSameFilm(film) {
  if (film.imdbId) {
    const movie = await Movie.findOne({ imdbId: film.imdbId }).select(FIELDS).lean();
    if (movie) return movie;
  }
  const movies = await Movie.find({ title: film.title, year: film.year }).select(FIELDS).lean();
  return movies.find((movie) => !film.imdbId || !movie.imdbId) || null;
}

// Adds the film to our database unless it is already there. Returns the saved one.
async function saveFilm(film) {
  let movie = await findSameFilm(film);
  if (!movie) {
    try {
      movie = await Movie.create({ ...film, personal_ratings: [], cluster_ratings: [] });
      console.log(`Movie "${movie.title}" added to database.`);
      return movie;
    } catch (error) {
      if (error.code !== 11000) throw error;
      movie = await findSameFilm(film); // someone else added it a moment ago
      if (!movie) throw error;
    }
  }
  const ids = {};
  if (film.imdbId && !movie.imdbId) ids.imdbId = film.imdbId;
  if (film.tmdbId && !movie.tmdbId) ids.tmdbId = film.tmdbId;
  if (Object.keys(ids).length) await Movie.updateOne({ _id: movie._id }, { $set: ids });
  return movie;
}

module.exports = { newFilm, findMovie, findSameFilm, saveFilm, lookupsToday };
