import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { getTopRatedMovies } from '../utils/userRating';
import { findOnTmdb } from '../utils/findOnTmdb';
import { explain } from '../utils/explain';
import { SIDES, H2, FILM_GRID, DARK_BUTTON, LIGHT_BUTTON, PageHead, Chips, NeedsLogin } from '../components/ui';
import { FilmTile } from '../components/Poster';

const PAGE = 24; // each film needs a request for its poster, and an import can bring thousands of films
const ORDERS = {
  Newest: (list) => [...list].reverse(),
  'Highest first': (list) => [...list].reverse().sort((a, b) => b.rating - a.rating),
  'Lowest first': (list) => [...list].reverse().sort((a, b) => a.rating - b.rating)
};

function TopRated() {
  const loggedIn = Boolean(localStorage.getItem('token'));
  const [movies, setMovies] = useState(null);
  const [error, setError] = useState('');
  const [order, setOrder] = useState('Newest');
  const [limit, setLimit] = useState(PAGE);
  const [found, setFound] = useState({}); // what TMDB knows about each film we showed so far

  useEffect(() => {
    if (!loggedIn) return;
    getTopRatedMovies().then(setMovies).catch((err) => {
      console.error('Error fetching your ratings:', err);
      setError(explain(err));
    });
  }, []);

  const shown = movies ? ORDERS[order](movies).slice(0, limit) : [];
  useEffect(() => {
    shown.filter((movie) => !found[movie._id]).forEach(async (movie) => {
      const film = await findOnTmdb(movie.movie_title, movie.year);
      setFound((before) => ({ ...before, [movie._id]: film }));
    });
  }, [movies, order, limit]);

  if (!loggedIn) return <NeedsLogin title="Your ratings">Log in to see the films you've rated.</NeedsLogin>;

  const total = movies?.length;
  const average = total ? movies.reduce((sum, movie) => sum + movie.rating, 0) / total : 0;
  return (
    <>
      <Helmet>
        <title>Your ratings | Betyg</title>
      </Helmet>
      <PageHead title="Your ratings">
        {error}
        {!movies && !error && 'Loading...'}
        {total === 0 && "You haven't rated any films yet."}
        {total > 0 && (
          <>
            <b className="text-white">{total.toLocaleString('en')} {total === 1 ? 'film' : 'films'}</b>, with an average
            of <b className="text-white">{average.toFixed(1)}</b>. White numbers are ratings you gave.
          </>
        )}
      </PageHead>
      {movies && (
        <section className={`${SIDES} pb-14 grid gap-[34px]`}>
          {total > 1 && <Chips label="Order" names={Object.keys(ORDERS)} chosen={order} onChoose={setOrder} />}
          <ul className={FILM_GRID}>
            {shown.map((movie) => (
              <FilmTile key={movie._id} film={{ title: movie.movie_title, ...found[movie._id] }} badge={movie.rating} given showTitle>
                <span className="text-[15px] text-[#c6d2e2]">{movie.year}</span>
              </FilmTile>
            ))}
            {total <= limit && (
              <li>
                <Link to="/search" className="aspect-[2/3] border-[3px] border-dashed border-[#8fa9c7] hover:border-white rounded-lg grid place-items-center text-center p-2.5 font-semibold">
                  {total ? 'Rate another film' : 'Rate a film'}
                </Link>
              </li>
            )}
          </ul>
          {total > limit && (
            <button type="button" onClick={() => setLimit(limit + PAGE)} className={`${LIGHT_BUTTON} justify-self-center`}>
              Show {Math.min(PAGE, total - limit)} more
            </button>
          )}
        </section>
      )}
      <section className={`on-orange bg-[#FF6500] text-[#0B192C] ${SIDES} py-10 flex flex-wrap items-center gap-x-12 gap-y-[18px]`}>
        <div className="grow basis-[420px]">
          <h2 className={H2}>More ratings, better predictions</h2>
          <p className="mt-1.5 font-medium">Bring the rest over from Letterboxd, or search for a film you've seen.</p>
        </div>
        <Link to="/import" className={DARK_BUTTON}>Import from Letterboxd</Link>
        <Link to="/search" className={LIGHT_BUTTON}>Search films</Link>
      </section>
    </>
  );
}

export default TopRated;
