// Picks films for one user. No groups or clusters. Every film gets four scores, which are added up:
//
//   taste mix          films liked by people who like what you like. This counts the most.
//   popular boost      films that most people like. Strong while you have few ratings, gone at 30.
//   gap vector         films similar to the ones you liked more than expected
//   expected rating    what we think you'd rate it. This leads while the site has few ratings,
//                      because the taste mix needs other people to learn from.
//
// The settings were picked with MovieLens users who are not in the import.
const { learnTaste, filmAverage } = require('./predictRating');

const PATTERNS = 10; // tastes that explain most of everyone's ratings
const THEMES = 12; // overlapping groups of films, such as Marvel or 90s classics. Everyone is a mix of them.
const THEMES_NEED = 30; // other users
const THEME_WEIGHT = 0.5;
const GAP_WEIGHT = 0.3;
const BOOST = [[3, 3], [10, 2], [20, 0.5], [30, 0]]; // [films you rated, strength]
const RATINGS_FOR_HALF = 1000; // with this many ratings by others, the taste mix and the expected rating count equally
const MOST_USERS = 1000; // more would make the page slow
const MOST_RATINGS = 300; // for the expected rating, same as on the film pages

function boostFor(count) {
  if (count <= BOOST[0][0]) return BOOST[0][1];
  for (let i = 1; i < BOOST.length; i++) {
    const [from, high] = BOOST[i - 1];
    const [to, low] = BOOST[i];
    if (count <= to) return high + ((low - high) * (count - from)) / (to - from);
  }
  return 0;
}

// The same "random" numbers every time, so that the picks don't change when the page is opened again
function numbers() {
  let state = 7;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

// A person is { films: [film number], ratings: [1 to 10] }. A table is one Float64Array per column, one value per film.

// Finds the strongest patterns in people's ratings: the first singular vectors of the user-by-film table.
// Each round multiplies by the table and makes the columns independent again.
function findPatterns(people, weights, filmCount, start, rounds) {
  let patterns = start;
  for (let round = 0; round < rounds; round++) {
    const next = patterns.map(() => new Float64Array(filmCount));
    people.forEach((person, p) => {
      if (!weights[p]) return;
      patterns.forEach((pattern, k) => {
        const amount = weights[p] * match(person, pattern);
        for (let i = 0; i < person.films.length; i++) next[k][person.films[i]] += amount * person.ratings[i];
      });
    });
    patterns = independent(next);
  }
  return patterns;
}

function match(person, pattern) {
  let sum = 0;
  for (let i = 0; i < person.films.length; i++) sum += person.ratings[i] * pattern[person.films[i]];
  return sum;
}

function independent(columns) {
  const kept = [];
  for (const column of columns) {
    const before = Math.sqrt(dot(column, column));
    // Twice, because rounding errors add up when columns are nearly the same
    for (let pass = 0; pass < 2; pass++) {
      for (const other of kept) addTo(column, other, -dot(column, other));
    }
    const length = Math.sqrt(dot(column, column));
    if (length > 1e-9 * before) kept.push(column.map((value) => value / length)); // else there are fewer patterns than asked
  }
  return kept;
}

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
function addTo(total, values, weight) {
  for (let i = 0; i < total.length; i++) total[i] += weight * values[i];
}

// What the patterns say about every film, given what this person rated
function scoreWith(patterns, person, filmCount) {
  const scores = new Float64Array(filmCount);
  for (const pattern of patterns) addTo(scores, pattern, match(person, pattern));
  return scores;
}

// Splits films into overlapping themes, and people into mixes of them (non-negative matrix factorization)
function findThemes(people, filmCount) {
  const random = numbers();
  const themes = Array.from({ length: THEMES }, () => Float64Array.from({ length: filmCount }, () => random() + 0.1));
  const mixes = people.map(() => Float64Array.from({ length: THEMES }, () => random() + 0.1));
  for (let round = 0; round < 100; round++) {
    const overlap = themes.map((a) => themes.map((b) => dot(a, b)));
    people.forEach((person, p) => improveMix(mixes[p], person, themes, overlap));

    const mixOverlap = themes.map((_, a) => themes.map((__, b) => mixes.reduce((sum, mix) => sum + mix[a] * mix[b], 0)));
    const wanted = themes.map(() => new Float64Array(filmCount));
    people.forEach((person, p) => {
      for (let k = 0; k < THEMES; k++) {
        for (let i = 0; i < person.films.length; i++) wanted[k][person.films[i]] += mixes[p][k] * person.ratings[i];
      }
    });
    const old = themes.map((theme) => theme.slice());
    for (let k = 0; k < THEMES; k++) {
      for (let f = 0; f < filmCount; f++) {
        let now = 1e-9;
        for (let j = 0; j < THEMES; j++) now += mixOverlap[k][j] * old[j][f];
        themes[k][f] *= wanted[k][f] / now;
      }
    }
  }
  return { themes, mixes };
}

function improveMix(mix, person, themes, overlap) {
  const old = mix.slice();
  for (let k = 0; k < mix.length; k++) {
    let now = 1e-9;
    for (let j = 0; j < mix.length; j++) now += overlap[k][j] * old[j];
    mix[k] *= match(person, themes[k]) / now;
  }
}

const shares = (mix) => {
  const total = mix.reduce((sum, value) => sum + value, 0);
  return mix.map((value) => (total > 0 ? value / total : 1 / mix.length));
};

function tasteMix(people, me, filmCount) {
  const random = numbers();
  const start = Array.from({ length: Math.min(PATTERNS, people.length) }, () => Float64Array.from({ length: filmCount }, random));
  const everyone = findPatterns(people, people.map(() => 1), filmCount, start, 20);
  const scores = scoreWith(everyone, me, filmCount);
  addTo(scores, scoreWith(everyone.slice(0, 1), me, filmCount), boostFor(me.films.length)); // the strongest pattern is popularity

  if (people.length >= THEMES_NEED) {
    const { themes, mixes } = findThemes(people, filmCount);
    const mine = new Float64Array(THEMES).fill(1);
    const overlap = themes.map((a) => themes.map((b) => dot(a, b)));
    for (let round = 0; round < 100; round++) improveMix(mine, me, themes, overlap);
    const myShares = shares(mine);
    const theirShares = mixes.map(shares);
    for (let k = 0; k < THEMES; k++) {
      if (myShares[k] < 0.01) continue; // too small to matter
      const patterns = findPatterns(people, theirShares.map((share) => share[k]), filmCount, everyone, 8);
      addTo(scores, scoreWith(patterns, me, filmCount), THEME_WEIGHT * myShares[k]);
    }
  }
  return scores;
}

// How well each film matches the films this user liked more than expected
function gapScores(films, me) {
  const gaps = me.films.map((f, i) => me.ratings[i] - filmAverage(films[f]));
  const strictness = gaps.reduce((sum, gap) => sum + gap, 0) / (gaps.length + 2);
  const size = films.find((film) => film.vector?.length)?.vector.length || 0;
  const mine = new Float64Array(size);
  me.films.forEach((f, i) => {
    if (films[f].vector?.length === size) addTo(mine, films[f].vector, gaps[i] - strictness);
  });
  const length = Math.sqrt(dot(mine, mine));
  return films.map(({ vector }) => {
    if (!length || vector?.length !== size) return 0;
    return dot(mine, vector) / (length * Math.sqrt(dot(vector, vector)));
  });
}

// Puts scores on the same scale: 0 is the average candidate, 1 is one standard deviation above it
function sameScale(scores, candidates) {
  const mean = candidates.reduce((sum, f) => sum + scores[f], 0) / candidates.length;
  const spread = Math.sqrt(candidates.reduce((sum, f) => sum + (scores[f] - mean) ** 2, 0) / candidates.length);
  return Array.from(scores, (score) => (spread > 1e-12 ? (score - mean) / spread : 0));
}

// films: [{ vector, imdbRating }], me: what this user rated, others: everyone else.
// Returns the numbers of the best films this user hasn't rated, best first.
module.exports = function recommend(films, me, others, limit) {
  const people = others.filter((person) => person.films.length).slice(-MOST_USERS);
  const rated = new Set(me.films);
  const candidates = films.map((_, f) => f).filter((f) => !rated.has(f));
  if (!candidates.length) return [];

  // Film averages leave out this user's own ratings, as on the film pages
  const withRatings = films.map((film) => ({ ...film, sum: 0, count: 0 }));
  let total = 0;
  for (const person of people) {
    person.films.forEach((f, i) => { withRatings[f].sum += person.ratings[i]; withRatings[f].count += 1; });
    total += person.films.length;
  }

  const expect = learnTaste(me.films.map((f, i) => ({ film: withRatings[f], rating: me.ratings[i] })).slice(-MOST_RATINGS));
  const expected = sameScale(withRatings.map((film, f) => (rated.has(f) ? 0 : expect(film))), candidates);
  let scores = expected;
  if (people.length) {
    const mix = sameScale(tasteMix(people, me, films.length), candidates);
    const gap = sameScale(gapScores(withRatings, me), candidates);
    const both = sameScale(mix.map((value, f) => value + GAP_WEIGHT * gap[f]), candidates);
    const trust = total / (total + RATINGS_FOR_HALF);
    scores = both.map((value, f) => trust * value + (1 - trust) * expected[f]);
  }
  return candidates.sort((a, b) => scores[b] - scores[a]).slice(0, limit);
};
