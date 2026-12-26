// Fills an empty test database with made-up users, so that clustering has something to group.
const bcrypt = require('bcrypt');
const Movie = require('../models/movieModel');
const User = require('../models/userModel');
const { createMovieEmbedding } = require('../starter/controllers/vectorController');
const films = require('./films.json');

const PASSWORD = 'demo1234';
const USERS_PER_TASTE = 15;
const MIXED_USERS = 8;

// Same "random" numbers every time, so every test database looks the same
let state = 42;
function random() {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
}
const between = (min, max) => min + Math.floor(random() * (max - min + 1));
function pick(list, count) {
  const left = [...list];
  return Array.from({ length: count }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
}

exports.seedDemo = async function seedDemo() {
  if (await User.exists({})) return;

  console.log('Adding demo movies and users. The first time, this downloads the text model...');
  const movies = [];
  for (const { taste, ...film } of films) {
    let movie = await Movie.findOne({ title: film.title, year: film.year });
    if (!movie) {
      movie = new Movie(film);
      const vector = await createMovieEmbedding(movie);
      if (!vector) throw new Error('the text model did not load. Check your internet connection and try again.');
      movie.vector = vector;
    }
    movies.push({ taste, movie });
  }

  const password = await bcrypt.hash(PASSWORD, 10);
  const users = [];
  const addUser = (username, rated) => {
    const total = rated.reduce((sum, r) => sum + r.rating, 0);
    const vector = rated[0].movie.vector.map(
      (_, i) => rated.reduce((sum, r) => sum + r.movie.vector[i] * r.rating, 0) / total
    );
    const user = new User({
      name: username,
      username,
      password,
      vector,
      ratings: rated.map((r) => ({ movie_id: r.movie._id, movie_title: r.movie.title, rating: r.rating }))
    });
    rated.forEach((r) => r.movie.personal_ratings.push({ user_id: user._id, prating: r.rating }));
    users.push(user);
  };

  const tastes = [...new Set(movies.map((m) => m.taste))];
  for (const taste of tastes) {
    const own = movies.filter((m) => m.taste === taste);
    const other = movies.filter((m) => m.taste !== taste);
    for (let n = 1; n <= USERS_PER_TASTE; n++) {
      addUser(`demo_${taste}_${n}`, [
        ...pick(own, 5).map(({ movie }) => ({ movie, rating: between(8, 10) })),
        ...pick(other, 1).map(({ movie }) => ({ movie, rating: between(2, 5) }))
      ]);
    }
  }
  for (let n = 1; n <= MIXED_USERS; n++) {
    addUser(`demo_mixed_${n}`, pick(movies, 6).map(({ movie }) => ({ movie, rating: between(4, 10) })));
  }

  for (const { movie } of movies) await movie.save();
  await User.insertMany(users);
  console.log(`Added ${movies.length} demo movies and ${users.length} demo users.`);
};
