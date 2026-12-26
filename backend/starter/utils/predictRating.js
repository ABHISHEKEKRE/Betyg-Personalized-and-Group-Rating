// Predicts what one user would rate a film. There are no groups or clusters: it only needs the
// films this user rated, and how everyone else rated those films.
//
//   your rating = film average + how strict you are + your taste
//
// For every film you rated, take the gap between your rating and that film's average. A new film gets
// a share of each gap, and more from films that are similar to it. All films are a little similar, so
// if you are always 0.5 below the average, that carries over to every film. That part is your strictness.
// Films that are very similar to each other share their weight, so five Marvel films don't count five times.
//
// The settings were picked with MovieLens users who are not in the import.
const { CholeskyDecomposition, Matrix } = require('ml-matrix');
const averageFilm = require('./averageFilm.json'); // the middle of 600 popular films

const IMDB_WEIGHT = 16; // the IMDb rating counts as this many ratings in a film's average
const NO_IMDB = 7; // the starting average of a film without an IMDb rating
const EVERY_FILM = 0.1;
const SIMILAR_FILMS = 9.6;
const IMDB_TASTE = 0.2; // whether you prefer films with a high or a low IMDb rating
const CAUTION = 1; // higher means less trust in each single rating

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// film: { vector, imdbRating, sum, count }, where sum and count are other people's ratings of it
function filmAverage(film) {
  return ((film.sum || 0) + IMDB_WEIGHT * (film.imdbRating || NO_IMDB)) / ((film.count || 0) + IMDB_WEIGHT);
}

const directions = new WeakMap(); // vector -> its direction, because group picks need the same films for every member

function directionOf(vector) {
  if (vector?.length !== averageFilm.vector.length) return null;
  if (!directions.has(vector)) {
    // Without taking the average film away, all films look nearly the same
    const difference = vector.map((value, i) => value - averageFilm.vector[i]);
    const length = Math.sqrt(difference.reduce((sum, value) => sum + value * value, 0));
    directions.set(vector, length > 0 ? difference.map((value) => value / length) : null);
  }
  return directions.get(vector);
}

function prepare(film) {
  const direction = directionOf(film.vector);
  const imdb = film.imdbRating ? clamp((film.imdbRating - averageFilm.imdbMean) / averageFilm.imdbSd, -3, 3) : 0;
  return { average: filmAverage(film), direction, imdb };
}

function similarity(a, b) {
  let cosine = 0; // a film without a usable vector is treated as neither similar nor different
  if (a === b) cosine = 1;
  else if (a.direction && b.direction) {
    for (let i = 0; i < a.direction.length; i++) cosine += a.direction[i] * b.direction[i];
  }
  return EVERY_FILM + SIMILAR_FILMS * Math.exp(cosine - 1) + IMDB_TASTE * a.imdb * b.imdb;
}

// Learns one user's taste from the films they rated: [{ film, rating }].
// Returns a function that gives their expected rating of any film, from 1 to 10.
function learnTaste(rated) {
  const films = rated.map((r) => prepare(r.film));
  let weights = [];
  if (films.length) {
    const between = Matrix.zeros(films.length, films.length);
    for (let i = 0; i < films.length; i++) {
      for (let j = 0; j <= i; j++) {
        const value = similarity(films[i], films[j]) + (i === j ? CAUTION : 0);
        between.set(i, j, value);
        between.set(j, i, value);
      }
    }
    const gaps = Matrix.columnVector(rated.map((r, i) => r.rating - films[i].average));
    weights = new CholeskyDecomposition(between).solve(gaps).to1DArray();
  }
  return (film) => {
    const target = prepare(film);
    const personal = weights.reduce((sum, weight, i) => sum + weight * similarity(films[i], target), 0);
    return clamp(target.average + personal, 1, 10);
  };
}

const predictRating = (rated, film) => learnTaste(rated)(film);

module.exports = { predictRating, learnTaste, filmAverage };
