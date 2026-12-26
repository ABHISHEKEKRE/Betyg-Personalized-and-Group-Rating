import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { searchTmdb } from '../utils/findOnTmdb';
import { explain } from '../utils/explain';
import { SIDES, H1, FIELD, DARK_BUTTON } from '../components/ui';
import { Poster } from '../components/Poster';

function Search() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || ''; // in the address, so that going back from a film shows the results again
  const [text, setText] = useState(query);
  const [films, setFilms] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setText(query);
    setFilms(null);
    setError('');
    if (!query) return undefined;
    let current = true;
    searchTmdb(query)
      .then((found) => current && setFilms(found))
      .catch((err) => {
        console.error('Error searching movies:', err);
        if (current) setError(explain(err));
      });
    return () => { current = false; };
  }, [query]);

  const submit = (e) => {
    e.preventDefault();
    const wanted = text.trim();
    if (wanted && wanted !== query) setParams({ q: wanted });
  };

  let line = '';
  if (query && !films && !error) line = 'Searching...';
  if (films) line = films.length
    ? `${films.length} ${films.length === 1 ? 'film' : 'films'} found. Open one to see the rating you'd give it.`
    : 'No film found. Check the spelling, or try fewer words.';

  return (
    <>
      <Helmet>
        <title>Search and rate films | Betyg</title>
      </Helmet>
      <section className={`on-orange bg-[#FF6500] text-[#0B192C] ${SIDES} pt-8 pb-10 grid grid-cols-1 gap-[18px]`}>
        <h1 className={H1}>Find a film</h1>
        <form role="search" onSubmit={submit} className="flex flex-wrap gap-2.5">
          <label htmlFor="title" className="sr-only">Film title</label>
          <input
            id="title"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Film title"
            autoComplete="off"
            className={`${FIELD} !w-auto grow basis-[240px] min-w-0`}
          />
          <button type="submit" className={DARK_BUTTON}>Search</button>
        </form>
      </section>
      <section className={`${SIDES} pt-8 pb-14 grid gap-[22px] min-h-[320px] content-start`}>
        <p aria-live="polite" className="text-[#c6d2e2]">{error || line}</p>
        <ul className="grid sm:grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-[18px]">
          {films?.map((film) => (
            <li key={film.movieId} className="min-w-0">
              <Link to={`/movie-detail/${film.movieId}`} className="flex gap-[18px] h-full bg-[#1E3E62] hover:bg-[#274d78] rounded-[14px] overflow-hidden">
                <Poster path={film.poster_path} title={film.title} width={342} className="w-[118px] h-[177px] shrink-0 !rounded-none" />
                <span className="py-4 pr-[18px] min-w-0">
                  <b className="block text-[22px] leading-tight">{film.title}</b>
                  <span className="text-[#dbe6f3]">{film.year}</span>
                  <span className="mt-2 text-base leading-[1.45] line-clamp-4">{film.overview}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default Search;
