import api from './api';

// Our own database has no posters, so look a movie up on TMDB (through the backend) by title and year
export const findOnTmdb = async (title, year) => {
  try {
    const response = await api.get(`/api/tmdb/search/${encodeURIComponent(title)}`, { params: { year } });
    const match = response.data.results?.[0];
    return { poster_path: match?.poster_path || null, movieId: match?.id || null, overview: match?.overview || '' };
  } catch (err) {
    console.error(`Error looking up ${title}:`, err);
    return { poster_path: null, movieId: null, overview: '' };
  }
};

export const withPosters = (movies) =>
  Promise.all(movies.map(async (movie) => ({ ...movie, ...(await findOnTmdb(movie.title, movie.year)) })));

// What the visitor typed, as [{ movieId, title, year, poster_path, overview }]
export const searchTmdb = async (query) => {
  const { data } = await api.get(`/api/tmdb/search/${encodeURIComponent(query)}`);
  return (data.results || []).map(fromTmdb);
};

export const fromTmdb = (film) => ({
  movieId: film.id,
  title: film.title,
  year: film.release_date ? Number(film.release_date.slice(0, 4)) : null,
  poster_path: film.poster_path,
  overview: film.overview
});
