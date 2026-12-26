import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { withPosters } from '../utils/findOnTmdb';
import { explain } from '../utils/explain';
import { SIDES, H1, H2, FILM_GRID, DARK_BUTTON, LIGHT_BUTTON, ORANGE_BUTTON, Halves, OrangeHalf, NavyHalf, PageHead, NeedsLogin } from '../components/ui';
import { Poster, FilmTile } from '../components/Poster';

const isNumber = (value) => typeof value === 'number';

const Shelf = ({ films }) => (
  <ul className={FILM_GRID}>
    {films.map((film) => (
      <FilmTile key={film._id} film={film} badge={isNumber(film.predicted_rating) && film.predicted_rating.toFixed(1)} />
    ))}
  </ul>
);

function BestMatch({ film }) {
  return (
    <Halves>
      <OrangeHalf className="justify-center">
        <p className="font-semibold">Your best match</p>
        <h1 className={H1}>{film.title}</h1>
        <p className="flex items-center gap-4">
          <b className="text-[80px] lg:text-[120px] leading-[.95] font-extrabold tracking-[-.05em]">{film.predicted_rating.toFixed(1)}</b>
          <span className="text-xl font-semibold leading-tight">is what we think<br />you'd rate it</span>
        </p>
        <p className="max-w-[42ch] font-medium">{film.overview}</p>
        {film.movieId && <Link to={`/movie-detail/${film.movieId}`} className={`${DARK_BUTTON} self-start`}>See the film</Link>}
      </OrangeHalf>
      <NavyHalf className="items-center justify-center">
        <Poster path={film.poster_path} title={film.title} alt={film.title} width={780} className="w-[70%] max-w-[300px] shadow-[0_0_70px_#9fd0ff66]" />
      </NavyHalf>
    </Halves>
  );
}

function Recommendations() {
  const loggedIn = Boolean(localStorage.getItem('token'));
  const [picks, setPicks] = useState(null);
  const [similar, setSimilar] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loggedIn) return undefined;
    let current = true;
    const load = async (path, filmsIn, show) => {
      try {
        const films = filmsIn((await api.get(path)).data);
        const found = await withPosters(films);
        if (current) show(found);
      } catch (err) {
        console.error('Recommendation error:', err);
        if (current) setError(explain(err));
      }
    };
    load('/api/collab-recommendation', (data) => data.recommended, setPicks);
    load('/api/content-recommendation', (data) => data, setSimilar);
    return () => { current = false; };
  }, []);

  if (!loggedIn) return <NeedsLogin title="Your recommendations">Log in to see the films picked for you, each with the rating you'd give it.</NeedsLogin>;

  const personal = picks?.length > 0 && isNumber(picks[0].predicted_rating); // from three ratings on
  const [best, ...others] = personal ? picks : [null, ...(picks || [])];
  return (
    <>
      <Helmet>
        <title>Recommendations | Betyg</title>
      </Helmet>
      {best && <BestMatch film={best} />}
      {!best && (
        <PageHead title="Your recommendations">
          {error}
          {!error && !picks && 'Finding films for you...'}
          {!error && picks?.length === 0 && 'Nothing to pick from yet. We recommend films that other people here have rated, and you have rated all of them.'}
          {!error && picks?.length > 0 && 'These are films most people like. Rate three films, and your own picks and numbers appear here.'}
        </PageHead>
      )}
      {picks && !personal && (
        <div className={`${SIDES} pb-4 flex flex-wrap gap-3`}>
          <Link to="/search-2" className={ORANGE_BUTTON}>Rate three films</Link>
          <Link to="/import" className={LIGHT_BUTTON}>Import from Letterboxd</Link>
        </div>
      )}
      {others.length > 0 && (
        <section className={`${SIDES} py-14 grid gap-[34px]`}>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-2">
            <h2 className={`${H2} grow basis-[420px]`}>{personal ? 'Picked for you' : 'Popular here'}</h2>
            {personal && <p className="grow basis-[320px] text-[#c6d2e2]">The orange number is the rating we think you'd give.</p>}
          </div>
          <Shelf films={others} />
        </section>
      )}
      {personal && similar?.length > 0 && (
        <section className={`${SIDES} pb-14 grid gap-[34px]`}>
          <h2 className={H2}>Similar to films you liked</h2>
          <Shelf films={similar} />
        </section>
      )}
    </>
  );
}

export default Recommendations;
