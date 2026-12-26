// Works through uploaded Letterboxd files in the background. Everything it does is saved right away,
// so it carries on where it was after a restart, or after OMDb's daily limit.
const User = require('./../../models/userModel');
const Movie = require('./../../models/movieModel');
const Import = require('./../../models/importModel');
const tmdb = require('./tmdb');
const { newFilm, saveFilm, lookupsToday } = require('./newFilm');
const { updateUserPreferenceVector, assignClusterToUser } = require('./../controllers/vectorController');

const DAILY_LIMIT = Number(process.env.OMDB_DAILY_LIMIT) || 1000; // a free OMDb key
const FOR_VISITORS = Math.round(DAILY_LIMIT / 10); // lookups that imports leave for people rating new films on the site
const KNOWN_AT_ONCE = 500;
const NEW_AT_ONCE = 5;
const TURN = 4; // after this many rounds of new films, the next user's file gets a turn

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const LOCK = 2 * MINUTE;
const RETRY = { limit: 60 * MINUTE, key: 60 * MINUTE, offline: 5 * MINUTE };

const after = (time) => new Date(Date.now() + time);
let tmdbDownUntil = 0;

class Replaced extends Error {} // the user uploaded a new file in the meantime

async function update(job, change) {
  const { matchedCount } = await Import.updateOne({ _id: job._id }, change);
  if (!matchedCount) throw new Replaced();
}

// Saves ratings that belong to films in our database. rows: [{ index, movie, rating }]
async function saveRatings(job, rows) {
  const user = await User.findById(job.user_id).select('ratings').lean();
  if (!user) throw new Replaced(); // the account is gone

  const before = new Map(user.ratings.filter((r) => r.movie_id).map((r) => [String(r.movie_id), r.rating]));
  const byFilm = new Map(rows.map((row) => [String(row.movie._id), row])); // one rating per film
  const added = [];
  const changed = [];
  const states = {};
  for (const [id, row] of byFilm) {
    if (!before.has(id)) added.push(row);
    else if (before.get(id) !== row.rating) changed.push(row);
  }
  for (const row of rows) {
    const id = String(row.movie._id);
    const first = byFilm.get(id) === row;
    states[`rows.${row.index}.state`] = first && !before.has(id) ? 'added' : first && before.get(id) !== row.rating ? 'updated' : 'same';
    if (states[`rows.${row.index}.state`] === 'updated') states[`rows.${row.index}.was`] = before.get(id);
  }

  if (added.length || changed.length) {
    await update(job, { $set: { vector_old: true } });
    // Films first. If this stops halfway, the user doesn't have the rating yet, so it is done again.
    const user_id = job.user_id;
    await Movie.bulkWrite([...added, ...changed].flatMap(({ movie, rating }) => [
      { updateOne: {
        filter: { _id: movie._id, 'personal_ratings.user_id': user_id },
        update: { $set: { 'personal_ratings.$.prating': rating } }
      } },
      { updateOne: {
        filter: { _id: movie._id, 'personal_ratings.user_id': { $ne: user_id } },
        update: { $push: { personal_ratings: { user_id, prating: rating } } }
      } }
    ]));

    const change = ({ movie, rating }) => User.updateOne(
      { _id: user_id, 'ratings.movie_id': movie._id }, { $set: { 'ratings.$.rating': rating } });
    const entry = ({ movie, rating }) => ({ movie_id: movie._id, movie_title: movie.title, rating });
    if (added.length) {
      const { matchedCount } = await User.updateOne(
        { _id: user_id, 'ratings.movie_id': { $nin: added.map(({ movie }) => movie._id) } },
        { $push: { ratings: { $each: added.map(entry) } } });
      // The user rated one of these films on the site a moment ago, so add them one by one
      if (!matchedCount) {
        for (const row of added) {
          const { matchedCount: isNew } = await User.updateOne(
            { _id: user_id, 'ratings.movie_id': { $ne: row.movie._id } }, { $push: { ratings: entry(row) } });
          if (!isNew) await change(row);
        }
      }
    }
    for (const row of changed) await change(row);
  }
  await update(job, { $set: states });
}

// Builds the user's vector from all their ratings, once for many changes
async function rebuildVector(job) {
  const { vector_old } = await Import.findById(job._id).select('vector_old').lean() || {};
  if (!vector_old) return;
  await updateUserPreferenceVector(await User.findById(job.user_id));
  await update(job, { $set: { vector_old: false } });
}

// Films we already have cost no lookups, so they all go first
async function knownFilms(job) {
  const waiting = job.rows.map((row, index) => ({ ...row, index })).filter((row) => row.state === 'new');
  for (let start = 0; start < waiting.length; start += KNOWN_AT_ONCE) {
    const rows = waiting.slice(start, start + KNOWN_AT_ONCE);
    const movies = await Movie.find({
      $or: [{ aliases: { $in: rows.map((r) => r.key) } }, { title: { $in: rows.map((r) => r.name) } }]
    }).select('title year aliases').lean();

    const byKey = new Map(movies.flatMap((movie) => (movie.aliases || []).map((key) => [key, movie])));
    const found = [];
    const states = {};
    for (const row of rows) {
      const same = movies.filter((movie) => movie.title === row.name && movie.year === row.year);
      const movie = byKey.get(row.key) || (same.length === 1 ? same[0] : null);
      if (movie) found.push({ index: row.index, movie, rating: row.rating });
      // A film without a year isn't out yet, or isn't a film, so there is nothing to look up
      else states[`rows.${row.index}.state`] = row.year ? 'lookup' : 'missing';
    }
    await update(job, { $set: { ...states, locked_until: after(LOCK) } });
    if (found.length) await saveRatings(job, found);
  }
}

// Letterboxd takes its titles and years from TMDB, so TMDB can tell exactly which film a line means.
// Without TMDB, all we can do is ask OMDb for the title and year.
async function findNewFilm({ key, name, year }) {
  const remember = async (movie, ids = {}) => {
    await Movie.updateOne({ _id: movie._id }, { $addToSet: { aliases: key }, ...(Object.keys(ids).length && { $set: ids }) });
    return movie;
  };
  const known = await Movie.findOne({ aliases: key }).select('title').lean();
  if (known) return known; // added by another user's import in the meantime

  let tmdbId = null;
  let imdbId = null;
  let yearIsSure = false;
  if (tmdb.isSetUp() && Date.now() > tmdbDownUntil) {
    try {
      tmdbId = await tmdb.findTmdbId(name, year);
      if (tmdbId) {
        const movie = await Movie.findOne({ tmdbId }).select('title').lean();
        if (movie) return remember(movie);
        imdbId = await tmdb.imdbIdOf(tmdbId);
      }
      yearIsSure = true;
    } catch (error) {
      console.error('Import: TMDB could not be used:', error.response?.status || error.code || error.message);
      tmdbDownUntil = Date.now() + 5 * MINUTE; // don't wait for it at every film
      tmdbId = null;
    }
  }
  if (imdbId) {
    const movie = await Movie.findOne({ imdbId }).select('title').lean();
    if (movie) return remember(movie, { tmdbId });
  }
  const film = await newFilm({ title: name, year, tmdbId, imdbId, exact: true, yearIsSure });
  return remember(await saveFilm(film));
}

// Returns why it has to wait, or null when it can carry on
async function newFilms(job) {
  const waiting = job.rows.map((row, index) => ({ ...row, index })).filter((row) => row.state === 'lookup');
  for (let start = 0; start < Math.min(waiting.length, TURN * NEW_AT_ONCE); start += NEW_AT_ONCE) {
    if (await lookupsToday() >= DAILY_LIMIT - FOR_VISITORS) return 'limit';
    const rows = waiting.slice(start, start + NEW_AT_ONCE);
    const answers = await Promise.allSettled(rows.map(findNewFilm));

    const found = [];
    const missing = {};
    let wait = null;
    answers.forEach(({ value: movie, reason: error }, i) => {
      const { index, rating, name } = rows[i];
      if (movie) return found.push({ index, movie, rating });
      if (RETRY[error.reason]) { wait = error.reason; return null; }
      if (/^Mongo/.test(error.name)) throw error; // the database is away, which says nothing about the film
      if (error.reason !== 'missing') console.error(`Import: "${name}" failed:`, error.message);
      missing[`rows.${index}.state`] = 'missing';
      return null;
    });
    await update(job, { $set: { ...missing, locked_until: after(LOCK) } });
    if (found.length) await saveRatings(job, found);
    if (wait) return wait;
  }
  return null;
}

async function work(job) {
  try {
    await knownFilms(job);
    const fresh = await Import.findById(job._id).lean();
    if (!fresh) return;
    const left = fresh.rows.filter((row) => row.state === 'lookup').length;
    // Show results for the films we know before starting on the slow part
    if (job.rows.some((row) => row.state === 'new')) await rebuildVector(job);

    const wait = left ? await newFilms(fresh) : null;
    if (wait) {
      await rebuildVector(job);
      await update(job, {
        $set: { status: 'waiting', waiting_for: wait, next_run: after(RETRY[wait]), locked_until: new Date(0) }
      });
    } else if (left > TURN * NEW_AT_ONCE) {
      await update(job, { $set: { status: 'running', next_run: new Date(), locked_until: new Date(0) } });
    } else {
      await rebuildVector(job);
      await update(job, { $set: { status: 'done', locked_until: new Date(0) } });
      const user = await User.findById(job.user_id);
      if (user) await assignClusterToUser(user);
    }
  } catch (error) {
    if (error instanceof Replaced) return;
    console.error('Import stopped for now:', error.message);
    await Import.updateOne({ _id: job._id }, {
      $set: { status: 'waiting', waiting_for: 'offline', next_run: after(RETRY.offline), locked_until: new Date(0) }
    }).catch(() => {}); // if the database is away, the lock runs out by itself
  }
}

let busy = false;
let again = false;

// Works on every file that is due, one turn at a time
async function runImports() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    do {
      again = false;
      for (;;) {
        const now = new Date();
        const job = await Import.findOneAndUpdate(
          { status: { $in: ['running', 'waiting'] }, next_run: { $lte: now }, locked_until: { $lte: now } },
          { $set: { locked_until: after(LOCK) } },
          { sort: { next_run: 1 }, new: true }
        ).lean();
        if (!job) break;
        await work(job);
      }
    } while (again);
  } catch (error) {
    console.error('Imports could not run:', error.message);
  } finally {
    busy = false;
  }
}

// Also picks up files that were waiting, or were cut off when the server stopped
function startImports() {
  runImports();
  setInterval(runImports, 30 * SECOND).unref();
}

module.exports = { runImports, startImports };
