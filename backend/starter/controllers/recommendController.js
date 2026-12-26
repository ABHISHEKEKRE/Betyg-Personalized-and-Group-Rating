const User = require('./../../models/userModel');
const Movie = require('./../../models/movieModel');
const Group = require('./../../models/userGroupModel');
const mongoose = require('mongoose');
require('dotenv').config();
const popularMovies = require('./../utils/popularMovies');
const recommend = require('./../utils/recommend');
const { groupPicks, groupNumbers, similarities } = require('./../utils/groupPicks');
const { newFilm, findMovie, findSameFilm } = require('./../utils/newFilm');

const PICKS = 10;
const RATINGS_NEEDED = 3; // before we predict someone's ratings, same as on the film pages
const KEEP_FOR = 60 * 1000;
let everyone = null; // { at, loading }: all films and everybody's ratings, shared by all visitors for a minute

function loadEveryone() {
  if (!everyone || Date.now() - everyone.at > KEEP_FOR) {
    const loading = readEveryone();
    everyone = { at: Date.now(), loading };
    loading.catch(() => { everyone = null; }); // try again next time
  }
  return everyone.loading;
}

async function readEveryone() {
  const [movies, users] = await Promise.all([
    Movie.find().select('title year genre imdbRating vector').lean(),
    // The newest accounts, so that the page stays quick when there are many
    User.find({ 'ratings.0': { $exists: true } }).sort({ _id: -1 }).limit(1000)
      .select('ratings.movie_id ratings.rating').lean()
  ]);
  const films = movies.map((movie) => ({ ...movie, vector: Float64Array.from(movie.vector || []) }));
  const numberOf = new Map(films.map((film, i) => [film._id.toString(), i]));
  return { films, numberOf, people: users.map((user) => ({ id: user._id.toString(), ...asPerson(user, numberOf) })) };
}

// The form that utils/recommend.js works with: film numbers and the ratings that go with them
function asPerson(user, numberOf) {
  const known = user.ratings.filter((r) => r.movie_id && numberOf.has(r.movie_id.toString()));
  return { films: known.map((r) => numberOf.get(r.movie_id.toString())), ratings: known.map((r) => r.rating) };
}

// What we have in memory, read again if one of these users rated a film that is newer than that
async function loadEveryoneFor(users) {
  const loaded = await loadEveryone();
  const known = (r) => !r.movie_id || loaded.numberOf.has(r.movie_id.toString());
  if (users.every((user) => user.ratings.every(known))) return loaded;
  everyone = null;
  return loadEveryone();
}

const brief = ({ _id, title, year }) => ({ _id, title, year });

// The user behind this request with everyone else's ratings, and a function that turns film numbers into an answer
async function forUser(req) {
  const user = await User.findById(req.user.id).select('ratings').lean(); // always the latest ratings
  if (!user) return null;
  const { films, numberOf, people } = await loadEveryoneFor([user]);
  const me = asPerson(user, numberOf);
  const others = people.filter((person) => person.id !== user._id.toString());
  // Each film with the rating we expect, the same number as on its own page
  const answer = (picks) => {
    if (me.films.length < RATINGS_NEEDED) return picks.map((f) => ({ ...brief(films[f]), predicted_rating: null }));
    return groupNumbers(films, [me], others, picks)
      .map((n) => ({ ...brief(films[n.film]), predicted_rating: n.groupRating }));
  };
  return { films, me, others, answer };
}

const popular = async () => (await popularMovies(PICKS)).map((film) => ({ ...brief(film), predicted_rating: null }));

// The best picks for this user, highest expected rating first. See utils/recommend.js for how they are chosen.
exports.collab = async (req, res) => {
  try {
    const user = await forUser(req);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!user.me.films.length) return res.json({ recommended: await popular() });
    const picks = user.answer(recommend(user.films, user.me, user.others, PICKS));
    res.json({ recommended: picks.sort((a, b) => b.predicted_rating - a.predicted_rating) });
  } catch (err) {
    console.error('Error in recommendation:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// The films most like the ones this user rates highly
exports.content = async (req, res) => {
  try {
    const user = await forUser(req);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { films, me } = user;
    if (!me.films.length) return res.json(await popular());
    const seen = new Set(me.films);
    const similar = similarities(films, [me]);
    const picks = films.map((_, f) => f)
      .filter((f) => !seen.has(f) && films[f].vector.length)
      .sort((a, b) => similar[b] - similar[a])
      .slice(0, PICKS);
    res.json(user.answer(picks));
  } catch (err) {
    console.error('Error in similar films:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const stop = (status, message) => Object.assign(new Error(message), { status });

const failed = (res, error) => {
  if (error.status) return res.status(error.status).json({ message: error.message }); // something the visitor can act on
  console.error('Error in group recommendation:', error);
  return res.status(500).json({ message: 'Something went wrong on our side. Try again in a minute.' });
};

// One group with everything that is needed to work out its numbers
async function openGroup(req) {
  const { groupId } = req.params;
  const group = mongoose.Types.ObjectId.isValid(groupId) ? await Group.findById(groupId).lean() : null;
  if (!group) throw stop(404, 'This group does not exist.');
  // The answers show what each member thinks of films, so they are only for the group itself
  const allowed = [group.createdBy, ...group.members].some((id) => String(id) === req.user.id);
  if (!allowed) throw stop(403, 'You are not in this group.');

  const found = await User.find({ _id: { $in: group.members } }).select('username ratings').lean(); // always the latest ratings
  const { films, numberOf, people } = await loadEveryoneFor(found);
  const users = group.members.map((id) => found.find((user) => user._id.equals(id))).filter(Boolean);
  // Members who haven't rated anything can't be predicted, so they don't count
  const members = users
    .map((user) => ({ id: user._id.toString(), username: user.username, ...asPerson(user, numberOf) }))
    .filter((member) => member.films.length);
  const inGroup = new Set(members.map((member) => member.id));
  const others = people.filter((person) => !inGroup.has(person.id));
  const describe = (numbers, film) => ({
    movie: { ...brief(film), genre: film.genre || [] },
    group_rating: numbers.groupRating,
    likes: numbers.likes,
    similarity: numbers.similarity,
    // rated: a real rating, which the group may see. Otherwise it's the rating we expect.
    members: numbers.members.map(({ rating, rated }, i) => ({
      _id: members[i].id, username: members[i].username, rated, rating
    }))
  });
  const about = {
    _id: group._id,
    name: group.name,
    members: users.map(({ _id, username }) => ({ _id, username, counted: inGroup.has(_id.toString()) }))
  };
  return { about, films: [...films], numberOf, members, others, describe }; // a copy, so that films can be added
}

// The choices on the group page. A film has to have every tag of its choice.
const GENRES = {
  All: [],
  Horror: ['Horror'],
  Romcom: ['Romance', 'Comedy'],
  Comedy: ['Comedy'],
  Romance: ['Romance'],
  Thriller: ['Thriller'],
  'Sci-Fi': ['Sci-Fi'],
  Animation: ['Animation'],
  Drama: ['Drama']
};

// The best films for a group. See utils/groupPicks.js for how they are chosen.
exports.getGroupRecommendation = async (req, res) => {
  try {
    const genre = req.query.genre || 'All';
    if (!Object.hasOwn(GENRES, genre)) throw stop(400, 'Unknown genre.');
    const { about, films, members, others, describe } = await openGroup(req);
    const fits = (film) => GENRES[genre].every((tag) => film.genre?.includes(tag));
    const picks = groupPicks(films, members, others, PICKS, fits);
    res.json({ group: about, genres: Object.keys(GENRES), picks: picks.map((pick) => describe(pick, films[pick.film])) });
  } catch (error) {
    failed(res, error);
  }
};

const MOST_FILMS = 10;

// The group's numbers for films that someone searched for: [{ title, year, movieId }], where movieId is TMDB's.
// Films outside the database cost an OMDb lookup, so those stay null unless "lookup" is set, for one film.
// Nothing is saved: a film joins the site when someone rates it.
exports.getGroupFilms = async (req, res) => {
  try {
    const { films: asked, lookup } = req.body;
    const valid = Array.isArray(asked) && asked.length > 0 && asked.length <= (lookup ? 1 : MOST_FILMS)
      && asked.every((film) => film && typeof film.title === 'string' && film.title);
    if (!valid) throw stop(400, 'Which film?');
    const { films, numberOf, members, others, describe } = await openGroup(req);

    const numberFor = async ({ title, year, movieId }) => {
      const wanted = { title, year, tmdbId: Number(movieId) || undefined };
      let movie = await findMovie(wanted);
      if (!movie && lookup) {
        const film = await newFilm(wanted);
        movie = await findSameFilm(film); // it can be here under another name
        if (!movie) return films.push(film) - 1;
      }
      return movie ? numberOf.get(movie._id.toString()) : undefined;
    };
    const wanted = await Promise.all(asked.map(numberFor));
    const numbers = groupNumbers(films, members, others, [...new Set(wanted.filter((f) => f !== undefined))]);
    const byFilm = new Map(numbers.map((n) => [n.film, describe(n, films[n.film])]));
    res.json({ films: wanted.map((f) => byFilm.get(f) || null) });
  } catch (error) {
    failed(res, error);
  }
};
