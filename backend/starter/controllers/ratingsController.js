const User = require('./../../models/userModel');
const Movie = require('./../../models/movieModel'); 
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const express = require('express');
const { updateUserPreferenceVector, assignClusterToUser } = require('./vectorController');
const { newFilm, findMovie, findSameFilm, saveFilm } = require('./../utils/newFilm');
const { predictRating } = require('./../utils/predictRating');
const { similarities } = require('./../utils/groupPicks');
require('dotenv').config();

const app = express();
app.use(express.json());

// TMDB's id for a film, if the page sent one
const tmdbIdFrom = (value) => (/^\d+$/.test(value) ? Number(value) : undefined);

exports.countRating = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('ratings');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ count: user.ratings.length });
  } catch (err) {
    console.error('Error counting ratings:', err);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}

exports.ratings = async (req, res) => {

    const { rating, movieTitle, year } = req.body;
    const movieId = tmdbIdFrom(req.body.movieId ?? req.params.movieID);
    console.log('Rating for:', movieTitle, 'with ID:', movieId);
  
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).send('No valid token provided');
    }
    const token = authHeader.split(' ')[1];
  
    const score = Number(rating);
    if (!(score >= 1 && score <= 10)) return res.status(400).send('Rating must be between 1 and 10');

    try {
      const decoded = jwt.verify(token, process.env.JWTSECRET);
      let user = await User.findById(decoded.id); // not by username: two old accounts can share one
      if (!user) return res.status(404).send('User not found');
  
      let found = await findMovie({ title: movieTitle, year, tmdbId: movieId });
      if (!found) {
        console.log(`Fetching movie: ${movieTitle} or ID: ${movieId}`);
        found = await saveFilm(await newFilm({ title: movieTitle, year, tmdbId: movieId }));
      }
      const movie = found;
  
      // Each line below checks and saves in one step. So rating a film twice at the same moment, or during
      // an import, never adds it twice. The film goes first: if this stops halfway, rating again repairs it.
      const mine = { _id: movie._id, 'personal_ratings.user_id': user._id };
      const others = { _id: movie._id, 'personal_ratings.user_id': { $ne: user._id } };
      await Movie.updateOne(others, { $push: { personal_ratings: { user_id: user._id, prating: score } } });
      await Movie.updateOne(mine, { $set: { 'personal_ratings.$.prating': score } });
      await User.updateOne(
        { _id: user._id, 'ratings.movie_id': { $ne: movie._id } },
        { $push: { ratings: { movie_id: movie._id, movie_title: movie.title, rating: score } } }
      );
      await User.updateOne(
        { _id: user._id, 'ratings.movie_id': movie._id },
        { $set: { 'ratings.$.rating': score, 'ratings.$.movie_title': movie.title } }
      );
      console.log(`Rating saved for "${movie.title}": ${score}`);
      user = await User.findById(user._id);

    await updateUserPreferenceVector(user);
    await assignClusterToUser(user);

      res.send('Rating saved successfully');
    } catch (err) {
      if (err.status) return res.status(err.status).send(err.message); // something the visitor can act on
      console.error('Error:', err);
      res.status(500).send('Internal Server Error');
    }
};


const RATINGS_NEEDED = 3;
const MOST_RATINGS = 300; // the newest ones. More would make the page slow and hardly change the result.

// The rating we expect this user to give a film. See utils/predictRating.js for how it works.
exports.getPredictedRating = async (req, res) => {
  const { movieTitle, year } = req.body;
  const tmdbId = tmdbIdFrom(req.body.movieId);
  if (!movieTitle) {
    return res.status(400).json({ success: false, message: 'Movie title is required' });
  }

  try {
    const user = await User.findById(req.user.id).select('ratings').lean();
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const ratings = user.ratings.filter((r) => r.movie_id);
    const answer = { predicted_rating: null, your_rating: null, similarity_score: null, ratings_needed: 0 };

    let movie = await findMovie({ title: movieTitle, year, tmdbId });
    let film = null;
    if (!movie) {
      if (ratings.length < RATINGS_NEEDED) {
        return res.json({ ...answer, ratings_needed: RATINGS_NEEDED - ratings.length });
      }
      film = await newFilm({ title: movieTitle, year, tmdbId }); // not saved: a film joins the site when someone rates it
      movie = await findSameFilm(film);
    }

    // This film and the ones the user rated, with what everybody else gave them. The user's own ratings
    // are left out, or else a film's average would move towards the rating we compare it with.
    const recent = ratings.slice(-MOST_RATINGS);
    const ids = recent.map((r) => r.movie_id);
    if (movie) ids.push(movie._id);
    const films = await Movie.aggregate([
      { $match: { _id: { $in: ids } } },
      {
        $project: {
          vector: 1,
          imdbRating: 1,
          others: {
            $filter: { input: { $ifNull: ['$personal_ratings', []] }, cond: { $ne: ['$$this.user_id', user._id] } }
          }
        }
      },
      { $project: { vector: 1, imdbRating: 1, sum: { $sum: '$others.prating' }, count: { $size: '$others' } } }
    ]);
    const byId = new Map(films.map((f) => [f._id.toString(), f]));
    if (movie) film = byId.get(movie._id.toString());

    // How much it's like the films this user rates highly, not counting the film itself. The average film gets 0.5.
    const liked = recent.filter((r) => byId.has(r.movie_id.toString()) && !(movie && r.movie_id.equals(movie._id)));
    if (liked.length && film.vector?.length) {
      const known = liked.map((r) => byId.get(r.movie_id.toString()));
      const me = { films: known.map((_, i) => i), ratings: liked.map((r) => r.rating) };
      answer.similarity_score = similarities([...known, film], [me])[known.length];
    }
    const own = movie && ratings.find((r) => r.movie_id.equals(movie._id));
    if (own) return res.json({ ...answer, your_rating: own.rating });

    const rated = recent
      .filter((r) => byId.has(r.movie_id.toString()))
      .map((r) => ({ film: byId.get(r.movie_id.toString()), rating: r.rating }));
    if (rated.length < RATINGS_NEEDED) {
      return res.json({ ...answer, ratings_needed: RATINGS_NEEDED - rated.length });
    }
    res.json({ ...answer, predicted_rating: predictRating(rated, film) });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    console.error('Error predicting a rating:', err);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}

exports.getUserRatings = async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'No valid token provided' });
  }
  const token = authHeader.split(' ')[1];

  try{
    // Verify token and get user
    const decoded = jwt.verify(token, process.env.JWTSECRET);
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }    
    // Extract and return the ratings array
    const films = await Movie.find({ _id: { $in: user.ratings.map((r) => r.movie_id) } }).select('year').lean();
    const years = new Map(films.map((film) => [film._id.toString(), film.year]));
    const userRatings = user.ratings.map((r) => ({ ...r.toObject(), year: years.get(String(r.movie_id)) || null }));
    return res.status(200).json({
      success: true,
      message: 'User ratings fetched successfully',
      userRatings,
    });
  }catch(err){
    console.error('Error fetching user ratings:', err);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
}
// For the browser extension, which sends { username, movie } and shows the text it gets back
exports.getExtensionRating = async (req, res) => {
  const { username, movie } = req.body || {};
  if (typeof username !== 'string' || typeof movie !== 'string') {
    return res.status(400).json({ error: 'Send a username and a movie' });
  }
  try {
    const user = await User.findOne({ username }).select('_id').lean();
    if (!user) return res.json({ rating: 'No account with this username' });

    req.user = { id: user._id };
    req.body = { movieTitle: movie };
    const reply = {
      status: () => reply,
      json: (a) => {
        let rating = a.message || 'N/A';
        if (a.your_rating) rating = `${a.your_rating} (you rated it)`;
        else if (a.predicted_rating) rating = a.predicted_rating.toFixed(1);
        else if (a.ratings_needed) rating = `Rate ${a.ratings_needed} more on the site first`;
        const s = a.similarity_score;
        return res.json({ rating, similarity: typeof s === 'number' ? `${Math.round(s * 100)}%` : 'N/A' });
      }
    };
    await exports.getPredictedRating(req, reply);
  } catch (err) {
    console.error('Extension error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};
