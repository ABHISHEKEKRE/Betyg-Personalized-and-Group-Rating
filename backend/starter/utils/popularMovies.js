const mongoose = require('mongoose');
const Movie = require('./../../models/movieModel');

const LIKED = 8; // a rating of 8+ out of 10 counts as a like

// The films most users liked, leaving out the ones in excludeIds.
// Used for anyone who has no cluster yet.
module.exports = async function popularMovies(limit, excludeIds = []) {
  const ranked = await Movie.aggregate([
    { $match: { _id: { $nin: excludeIds.map((id) => new mongoose.Types.ObjectId(String(id))) } } },
    {
      $project: {
        likes: {
          $size: {
            $filter: { input: { $ifNull: ['$personal_ratings', []] }, cond: { $gte: ['$$this.prating', LIKED] } }
          }
        },
        imdbRating: 1
      }
    },
    { $sort: { likes: -1, imdbRating: -1, _id: 1 } },
    { $limit: limit }
  ]);
  return moviesInOrder(ranked.map((movie) => movie._id));
};

// Movie.find({ $in }) ignores the order of the ids, so put the films back in ranked order
async function moviesInOrder(ids) {
  const movies = await Movie.find({ _id: { $in: ids } });
  const byId = new Map(movies.map((movie) => [movie._id.toString(), movie]));
  return ids.map((id) => byId.get(id.toString())).filter(Boolean);
}
module.exports.moviesInOrder = moviesInOrder;
