import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { hasFile, takeFile } from '../utils/pendingImport';
import { findOnTmdb } from '../utils/findOnTmdb';
import { explain } from '../utils/explain';
import { H1, H2, LIGHT_BUTTON, DARK_BUTTON, Halves, OrangeHalf, NavyHalf } from '../components/ui';
import { Poster, Badge } from '../components/Poster';
import Ticket from '../components/Ticket';

const WAITING = {
  limit: "today's lookups for new movies are used up. It continues by itself once there are lookups again, usually tomorrow.",
  key: 'the site has no working OMDb key, which it needs to add new movies. Add OMDBAPI to backend/.env and restart the site.',
  offline: 'the movie database could not be reached. It tries again in a few minutes.'
};

const count = (n) => n.toLocaleString('en');

const Count = ({ label, value }) => (
  <li className="grow basis-[110px]"><b className="block text-[44px] leading-[1.05] tracking-tight">{count(value)}</b>{label}</li>
);

const FilmList = ({ title, note, films, total, open }) => films.length > 0 && (
  <details open={open} className="bg-[#0B192C] rounded-xl p-4">
    <summary className="cursor-pointer font-semibold">{title} ({count(total)})</summary>
    {note && <p className="text-[15px] text-[#c6d2e2] mt-2">{note}</p>}
    <ul className="mt-2 text-[15px] max-h-72 overflow-y-auto">
      {films.map((film, i) => (
        <li key={i} className="py-1">
          {film.name}{film.year ? ` (${film.year})` : ''}
          {film.was ? <span className="text-[#c6d2e2]">: {film.was} to {film.rating}</span> : null}
        </li>
      ))}
      {total > films.length && <li className="py-1 text-[#c6d2e2]">and {count(total - films.length)} more</li>}
    </ul>
  </details>
);

function Progress({ result, onRetry }) {
  const { status, total, left, added, updated, same, missing, unrated } = result;
  const done = total - left;
  return (
    <div aria-live="polite" className="contents">
      <h2 className={H2}>
        {status === 'done' && 'Your ratings are in'}
        {status === 'running' && 'Importing your ratings'}
        {status === 'waiting' && 'Paused'}
      </h2>
      <div className="h-3.5 bg-[#0B192C] rounded-full overflow-hidden">
        <div className="h-3.5 bg-[#FF6500]" style={{ width: `${total ? (100 * done) / total : 100}%` }} />
      </div>
      <p>
        {count(done)} of {count(total)} {total === 1 ? 'film' : 'films'} done.
        {status === 'running' && ' You can leave this page. The import carries on.'}
      </p>
      {status === 'waiting' && (
        <p>
          {count(left)} {left === 1 ? 'film is' : 'films are'} left, but {WAITING[result.waiting_for]}{' '}
          Everything so far is saved.{' '}
          <button type="button" onClick={onRetry} className="underline font-semibold cursor-pointer">Try again now</button>
        </p>
      )}
      <ul className="flex flex-wrap gap-[18px] my-auto">
        <Count label={added === 1 ? 'new rating' : 'new ratings'} value={added} />
        <Count label="changed" value={updated} />
        <Count label="already here" value={same} />
        <Count label="not found" value={missing} />
      </ul>
      {unrated > 0 && (
        <p className="text-[15px] text-[#dbe6f3]">
          {count(unrated)} {unrated === 1 ? 'line' : 'lines'} without a rating left out.
        </p>
      )}
      <FilmList title="Changed ratings" films={result.updated_films} total={updated} open />
      <FilmList
        title="Not found"
        note="These are often TV series or films that aren't out yet. You can try to find them with Search."
        films={result.missing_films}
        total={missing}
      />
      {status === 'done' && (
        <>
          <Link to="/recommendations" className={`${LIGHT_BUTTON} text-xl`}>See your recommendations</Link>
          <Link to="/top-rated" className="underline text-center">See all your ratings</Link>
        </>
      )}
    </div>
  );
}

const EXAMPLES = [['Arrival', 2016, '8.7'], ['Interstellar', 2014, '8.9'], ['Up', 2009, '7.4']];

function WhatYouGet() {
  const [paths, setPaths] = useState([]);
  useEffect(() => {
    let current = true;
    Promise.all(EXAMPLES.map(([title, year]) => findOnTmdb(title, year)))
      .then((found) => current && setPaths(found.map((film) => film.poster_path)));
    return () => { current = false; };
  }, []);
  return (
    <>
      <h2 className={H2}>What you get</h2>
      <p className="text-xl max-w-[34ch]">Betyg learns from every film in the file. After that, each film shows the rating you'd give it.</p>
      <ul className="grid grid-cols-3 gap-5 my-auto pt-3.5">
        {EXAMPLES.map(([title, , rating], i) => (
          <li key={title} className="relative"><Poster path={paths[i]} title={title} alt={title} /><Badge>{rating}</Badge></li>
        ))}
      </ul>
      <p className="text-sm text-[#dbe6f3]">Example ratings.</p>
    </>
  );
}

function ImportRatings() {
  const loggedIn = Boolean(localStorage.getItem('token'));
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  // Load the last import, and keep looking while there is something to wait for
  const status = result?.status;
  useEffect(() => {
    if (!loggedIn || status === 'done') return undefined;
    let current = true; // false once a new file is sent, so a late answer can't replace its result
    const load = async () => {
      try {
        const { data } = await api.get('/api/import/letterboxd');
        if (current) setResult(data.import);
      } catch (err) {
        console.error('Import status error:', err);
        if (current && err.response?.status === 401) setError(explain(err));
      }
    };
    if (!status) {
      load();
      return () => { current = false; };
    }
    const timer = setInterval(load, status === 'running' ? 2000 : 30000);
    return () => { current = false; clearInterval(timer); };
  }, [loggedIn, status]);

  const send = async (file) => {
    if (sending) return;
    setError('');
    setSending(true);
    try {
      const { data } = await api.post('/api/import/letterboxd', file, {
        headers: { 'Content-Type': 'application/octet-stream' }
      });
      setResult(data.import);
    } catch (err) {
      console.error('Import error:', err);
      setError(explain(err));
    }
    setSending(false);
  };

  // A file that was dropped on the home page
  useEffect(() => {
    if (loggedIn && hasFile()) send(takeFile());
  }, []);

  const retry = async () => {
    try {
      const { data } = await api.post('/api/import/letterboxd/retry');
      setResult(data.import);
    } catch (err) {
      setError(explain(err));
    }
  };

  return (
    <>
      <Helmet>
        <title>Import from Letterboxd | Betyg</title>
      </Helmet>
      <Halves>
        <OrangeHalf>
          <h1 className={H1}>Bring your Letterboxd ratings</h1>
          <ol className="list-decimal pl-[22px] grid gap-2 font-medium">
            <li>
              Open{' '}
              <a href="https://letterboxd.com/settings/data/" target="_blank" rel="noopener noreferrer" className="underline font-bold">
                your Letterboxd data settings
              </a>{' '}
              and choose Export your data.
            </li>
            <li>Drop the zip here. The ratings.csv inside it works too.</li>
          </ol>
          {loggedIn ? (
            <div className="my-3.5">
              <Ticket tall title={sending ? 'Sending your file...' : undefined} note="or click to choose it" disabled={sending} onFile={send} />
              {error && <p className="mt-3 font-semibold" role="alert">{error}</p>}
            </div>
          ) : (
            <div className="my-3.5 bg-white rounded-[14px] p-5 grid gap-3.5">
              <p className="font-semibold">You need an account first, so that your ratings have a place to go.</p>
              <div className="flex flex-wrap gap-3">
                <Link to="/signup" className={DARK_BUTTON}>Sign up</Link>
                <Link to="/login" className="underline font-bold py-4 px-2">Log in</Link>
              </div>
            </div>
          )}
          <p className="font-medium">
            3.5 stars becomes 7 out of 10. You can come back with a newer file at any time: only new and changed ratings are
            saved, and nothing is removed. If you rated a film on both sites, the file wins.
          </p>
        </OrangeHalf>
        <NavyHalf>{result ? <Progress result={result} onRetry={retry} /> : <WhatYouGet />}</NavyHalf>
      </Halves>
    </>
  );
}

export default ImportRatings;
