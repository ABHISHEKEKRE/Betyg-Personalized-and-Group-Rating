const axios = require('axios');
require('dotenv').config();
const KEY = (process.env.TMDB_API_KEY || '').trim();
// TMDB gives out a short "API Key" and a long "API Read Access Token". Either one works here.
const isShortKey = /^[0-9a-f]{32}$/i.test(KEY);
const api = axios.create({
  baseURL: process.env.TMDB_URL || 'https://api.themoviedb.org/3',
  timeout: 5000, 
  headers: {
    Accept: 'application/json',
    ...(isShortKey ? {} : { Authorization: `Bearer ${KEY}` }),
  },
  params: isShortKey ? { api_key: KEY } : {},
});

function explain(error) {
  if (!KEY) return 'TMDB_API_KEY is empty in backend/.env';
  if (error.response?.status === 401) return 'TMDB refused the key in backend/.env';
  return 'Could not get movies from TMDB';
}

exports.getMovies = async (req, res) => {
  const { category } = req.params;
  try {
    const response = await api.get(`/movie/${category}`);
    res.json({ data: response.data.results });
  } catch (error) {
    console.error('TMDB request error:', error.code, error.message);
    res.status(502).json({ error: explain(error) });
  }
}

// Random films from the 500 with the most votes on TMDB
exports.getRandomMovies = async (req, res) => {
  try {
    const page = 1 + Math.floor(Math.random() * 25); // 20 films on each page
    const { data } = await api.get('/discover/movie', { params: { sort_by: 'vote_count.desc', page } });
    res.json({ data: data.results.sort(() => Math.random() - 0.5) });
  } catch (error) {
    console.error('TMDB request error:', error.code, error.message);
    res.status(502).json({ error: explain(error) });
  }
};
exports.searchMovies = async (req, res) => {
    const query = req.params.movieName;
    console.log(query);
    try{
      const response = await api.get('/search/movie', {
        params: { query, primary_release_year: req.query.year || undefined }
      });
      console.log("searchMovies: "+response.data.results);
      return res.json(response.data);
    }catch(err){
      console.error("TMDB request error:", err.code, err.message);
      if (err.code === 'ECONNRESET') {
        return res.status(503).json({ error: "TMDB connection was reset. Please retry shortly." });
      }
  
      return res.status(500).json({ error: explain(err), details: err.message });
    }
  
};

exports.getMovieDetails = async (req, res) => {
  try{
    const movieId = req.params.movieId;
    const response = await api.get(`/movie/${movieId}`, {
      params: {
        append_to_response: 'videos'
      }
    });
    return res.json(response.data);
  }catch(err){
    console.error('TMDB request error:', err.code, err.message);
    return res.status(502).json({ error: 'TMDB request failed' });
  }
  
};

exports.getTopRatedMovies = async () => {
    const response = await api.get('/api/movie/top_rated');
    console.log("getTopRatedMovies: "+response);
    return response.data.results;
  };

// The rest is for finding the right film when only its name and year are known.
// All of these throw when TMDB can't be used.

// "Amélie" and "amelie", or "Fast & Furious" and "Fast and Furious", count as the same title
const plain = (title) => String(title || '').normalize('NFKD').toLowerCase()
  .replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
exports.sameTitle = (a, b) => plain(a) !== '' && plain(a) === plain(b);

exports.isSetUp = () => Boolean(KEY);

// TMDB's id for a film, or null if it has no film with this title and year
exports.findTmdbId = async (title, year) => {
  const { data } = await api.get('/search/movie', { params: { query: title, primary_release_year: year } });
  const matches = (data.results || []).filter((film) =>
    parseInt(film.release_date) === year &&
    (exports.sameTitle(film.title, title) || exports.sameTitle(film.original_title, title)));
  matches.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
  return matches[0]?.id || null;
};

// The IMDb id (tt...) of a TMDB film, or null if TMDB doesn't know it
exports.imdbIdOf = async (tmdbId) => {
  const { data } = await api.get(`/movie/${tmdbId}/external_ids`);
  return data.imdb_id || null;
};
