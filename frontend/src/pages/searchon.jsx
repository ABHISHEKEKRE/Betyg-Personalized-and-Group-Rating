import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { findOnTmdb, fromTmdb } from '../utils/findOnTmdb';
import { useFilmSearch } from '../utils/useFilmSearch';
import { explain } from '../utils/explain';
import { H2, LIGHT_BUTTON, DARK_BUTTON, Field, Halves, OrangeHalf, NavyHalf, PageHead, NeedsLogin } from '../components/ui';
import { Poster, Badge } from '../components/Poster';

const NEEDED = 3;
const LEFT = ['That was the third', 'One more to go', 'Two more to go', 'Three to go'];
const DETAILS = "Pick films you've seen. After the third, Betyg starts predicting.";

// A new account's first three ratings
function Searchon() {
  const loggedIn = Boolean(localStorage.getItem('token'));
  const [rated, setRated] = useState([]); // [{ title, rating, poster_path }]
  const [suggested, setSuggested] = useState([]); // popular films, until something is typed
  const [query, setQuery] = useState('');
  const [shuffling, setShuffling] = useState(false);
  const [saving, setSaving] = useState(null); // TMDB's id of the film that is being saved
  const [problem, setProblem] = useState('');
  const { films, error, searching } = useFilmSearch(query);


  const shuffle = async () => {
  setShuffling(true);
  try {
    const { data } = await api.get('/api/tmdb/random');
    setSuggested(data.data.map(fromTmdb));
  } catch (err) {
    console.error('Suggestions error:', err);
  }
  setShuffling(false);
  };
  useEffect(() => {
    if (!loggedIn) return undefined;
    let current = true;
    api.get('/api/userRatings')
      .then(({ data }) => Promise.all(data.userRatings.slice(0, NEEDED).map(async (r) => (
        { title: r.movie_title, rating: r.rating, ...(await findOnTmdb(r.movie_title, r.year)) }))))
      .then((before) => current && setRated((now) => [...before, ...now].slice(0, NEEDED)))
      .catch((err) => { console.error('Ratings error:', err); if (current) setProblem(explain(err)); });
    shuffle();
    return () => { current = false; };
  }, []);

  if (!loggedIn) return <NeedsLogin title="Rate three films to begin">{DETAILS} Log in first, so that your ratings are saved.</NeedsLogin>;

  const rate = async (film, rating) => {
    setSaving(film.movieId);
    setProblem('');
    try {
      await api.post(`/api/rating/user/${film.movieId}`, { rating, movieTitle: film.title, year: film.year, movieId: film.movieId });
      setRated((before) => [...before, { ...film, rating }]);
      setQuery('');
    } catch (err) {
      console.error('Rating submit error:', err);
      setProblem(`${film.title} was not saved. ${explain(err)}`);
    }
    setSaving(null);
  };

  const left = NEEDED - rated.length;
  const shown = (query.trim() ? films || [] : suggested)
    .filter((film) => !rated.some((r) => r.movieId === film.movieId)).slice(0, 5);
  return (
    <>
      <Helmet>
        <title>Rate your first three films | Betyg</title>
      </Helmet>
      <PageHead title="Rate three films to begin">{DETAILS}</PageHead>
      <Halves>
        <OrangeHalf>
          <h2 className={H2} aria-live="polite">{LEFT[left]}</h2>
          {left > 0 && (
            <>
              <Field id="film" label="Search for a film" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Film title" autoComplete="off" />
              {(problem || error) && <p role="alert" className="font-semibold">{problem || error}</p>}
              <ul className="grid gap-2 min-h-[328px] content-start">
                {shown.map((film) => (
                  <li key={film.movieId} className="bg-white rounded-xl py-2 pl-2 pr-3 flex items-center gap-3.5">
                    <Poster path={film.poster_path} title={film.title} width={92} className="w-[46px] shrink-0" />
                    <span className="flex-1 min-w-0"><b className="block leading-tight">{film.title}</b>{film.year}</span>
                    {saving === film.movieId ? <span className="font-semibold px-2">Saving...</span> : (
                      <label className="flex items-center gap-2">
                        <span className="text-[15px]">Rating</span>
                        <select
                          aria-label={`Rating for ${film.title}`}
                          value=""
                          disabled={saving !== null}
                          onChange={(e) => rate(film, Number(e.target.value))}
                          className="font-bold rounded-[9px] border-2 border-[#0B192C] bg-white px-1.5 py-2 cursor-pointer"
                        >
                          <option value="" disabled>-</option>
                          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
                {searching && <li className="font-semibold py-3">Searching...</li>}
                {films?.length === 0 && <li className="font-semibold py-3">No film found. Check the spelling, or try fewer words.</li>}
              </ul>
              {!query.trim() && (
  <button type="button" onClick={shuffle} disabled={shuffling || saving !== null} className={DARK_BUTTON}>
    {shuffling ? 'Finding films...' : "Haven't seen these? Show others"}
  </button>
)}
            </>
          )}
          {left === 0 && <p className="font-medium text-[19px] max-w-[36ch]">Every film now shows the rating we think you'd give it. The more you rate, the closer it gets.</p>}
        </OrangeHalf>
        <NavyHalf>
          <h2 className={H2}>Your first three</h2>
          <ul className="grid grid-cols-3 gap-5 my-auto pt-3.5">
            {[0, 1, 2].map((k) => (
              <li key={k} className="relative">
                {rated[k] ? (
                  <><Poster path={rated[k].poster_path} title={rated[k].title} alt={rated[k].title} /><Badge given>{rated[k].rating}</Badge></>
                ) : (
                  <div className="aspect-[2/3] border-[3px] border-dashed border-[#8fa9c7] rounded-lg grid place-items-center text-[44px] font-bold text-[#c6d2e2]">{k + 1}</div>
                )}
              </li>
            ))}
          </ul>
          {left === 0 && <Link to="/recommendations" className={`${LIGHT_BUTTON} text-xl`}>See what you'd like</Link>}
          <p className="text-[#dbe6f3]">On Letterboxd? <Link to="/import" className="text-white font-semibold underline">Import your ratings</Link> instead.</p>
        </NavyHalf>
      </Halves>
    </>
  );
}

export default Searchon;
