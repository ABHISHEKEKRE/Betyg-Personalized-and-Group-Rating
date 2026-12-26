// Picks films for a group of any size:
//
//   1. Predict what every member would rate every film, the same way as on the film pages.
//   2. Take the average. That is the group score people see.
//   3. Move a film down if it's likely that some members would dislike it.
//   4. Move it up a little if it's similar to what the group likes.
//
// A film is left out once half the group has rated it. Leaving out everything that anyone has rated would
// cost a big group nearly all the good films. Members who did rate it count with their own rating.
//
// The settings were picked with groups of 2, 5, 10 and 30 MovieLens users who are not in the import.
const { learnTaste } = require('./predictRating');
const averageFilm = require('./averageFilm.json');

const DISLIKE_WEIGHT = 4; // a film that a quarter of the group would dislike loses 1 point
const SIMILARITY_WEIGHT = 0.15; // the predicted ratings count as 1
const LIKES_FROM = 7; // a member "will probably like" a film with at least this predicted rating
const DISLIKES_UP_TO = 5;
const MOST_RATINGS = 300; // per member, same as on the film pages
const RATINGS_IN_TOTAL = 1500; // members of big groups count with fewer ratings each, or the page would be slow
const FEWEST_RATINGS = 30;

// Predictions are off by 1.7 points or so. So someone with a predicted 5.5 has a 50% chance to give 5 or less,
// and someone with a predicted 8 has 8%.
const chanceOfDislike = (predicted) => 1 / (1 + Math.exp(predicted - DISLIKES_UP_TO - 0.5));

// How much each film is like the ones this group rates highly, from 0 to 1. A film that is no more like them than
// the average film gets 0.5. Without taking the average film away, every film scores about 0.9.
function similarities(films, members) {
  const size = averageFilm.vector.length;
  const usable = (film) => film.vector?.length === size;
  const group = new Float64Array(size);
  for (const member of members) {
    const known = member.films.map((f, i) => [films[f], member.ratings[i]]).filter(([film]) => usable(film));
    const total = known.reduce((sum, [, rating]) => sum + rating, 0);
    for (const [film, rating] of known) {
      for (let i = 0; i < size; i++) group[i] += ((film.vector[i] - averageFilm.vector[i]) * rating) / total;
    }
  }
  const groupLength = Math.hypot(...group);
  return films.map((film) => {
    if (!groupLength || !usable(film)) return 0.5;
    let product = 0;
    let length = 0;
    for (let i = 0; i < size; i++) {
      const value = film.vector[i] - averageFilm.vector[i];
      product += value * group[i];
      length += value * value;
    }
    return length ? 0.5 + product / (2 * groupLength * Math.sqrt(length)) : 0.5;
  });
}

// What one member would give each candidate, or did give it
function ratingsOf(member, films, totals, candidates, most) {
  const own = new Map(member.films.map((f, i) => [f, member.ratings[i]]));
  // A film's average leaves out this member's own rating, as on the film pages
  const seenBy = (f) => ({
    vector: films[f].vector,
    imdbRating: films[f].imdbRating,
    sum: totals[f].sum - (own.get(f) || 0),
    count: totals[f].count - (own.has(f) ? 1 : 0)
  });
  const expect = learnTaste(member.films.map((f, i) => ({ film: seenBy(f), rating: member.ratings[i] })).slice(-most));
  return candidates.map((f) => (own.has(f) ? { rating: own.get(f), rated: true } : { rating: expect(seenBy(f)), rated: false }));
}

// Puts scores on the same scale: 0 is the average candidate, 1 is one standard deviation above it
function sameScale(scores) {
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const spread = Math.sqrt(scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length);
  return scores.map((score) => (spread > 1e-12 ? (score - mean) / spread : 0));
}

// The numbers this group gets for some films: [{ film, groupRating, dislikes, likes, similarity, members: [{ rating, rated }] }],
// with the members in the order they came in. "among" holds film numbers.
//
// films: [{ vector, imdbRating }]. members and others: [{ films: [film number], ratings: [1 to 10] }], where others are
// the people outside the group. Members without ratings must be left out.
function groupNumbers(films, members, others, among) {
  if (!members.length || !among.length) return [];
  const totals = films.map(() => ({ sum: 0, count: 0 }));
  for (const person of [...others, ...members]) {
    person.films.forEach((f, i) => { totals[f].sum += person.ratings[i]; totals[f].count += 1; });
  }
  const most = Math.min(MOST_RATINGS, Math.max(FEWEST_RATINGS, Math.floor(RATINGS_IN_TOTAL / members.length)));
  const byMember = members.map((member) => ratingsOf(member, films, totals, among, most));
  const similar = similarities(films, members);

  return among.map((f, c) => {
    const ratings = byMember.map((list) => list[c]);
    const average = (value) => ratings.reduce((sum, r) => sum + value(r), 0) / ratings.length;
    return {
      film: f,
      groupRating: average((r) => r.rating),
      dislikes: average((r) => (r.rated ? Number(r.rating <= DISLIKES_UP_TO) : chanceOfDislike(r.rating))),
      likes: ratings.filter((r) => r.rating >= LIKES_FROM).length,
      similarity: similar[f],
      members: ratings
    };
  });
}

// Returns the best films, highest group rating first, in the form of groupNumbers().
// fits: says whether a film may be picked, such as only horror films
function groupPicks(films, members, others, limit, fits = () => true) {
  const ratedBy = new Array(films.length).fill(0);
  for (const member of members) for (const f of member.films) ratedBy[f] += 1;
  const candidates = films.map((_, f) => f).filter((f) => ratedBy[f] < members.length / 2 && fits(films[f]));

  const picks = groupNumbers(films, members, others, candidates);
  const rating = sameScale(picks.map((pick) => pick.groupRating - DISLIKE_WEIGHT * pick.dislikes));
  const likeness = sameScale(picks.map((pick) => pick.similarity));
  return picks
    .map((pick, i) => ({ ...pick, score: rating[i] + SIMILARITY_WEIGHT * likeness[i] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .sort((a, b) => b.groupRating - a.groupRating); // or the page would look unsorted
}

module.exports = { groupPicks, groupNumbers, similarities };
