import { useState, useEffect } from 'react';
import { searchTmdb } from './findOnTmdb';
import { explain } from './explain';

const WAIT = 350; // ms after the last key, so that typing a title is one request instead of ten

// Searches while someone types. "films" is null until there is an answer for what they typed.
export const useFilmSearch = (query) => {
  const [result, setResult] = useState({ query: '', films: null, error: '' });
  const wanted = query.trim();
  useEffect(() => {
    if (!wanted) return undefined;
    let current = true; // false once something else is typed, so a slow answer can't replace a newer one
    const timer = setTimeout(async () => {
      try {
        const films = await searchTmdb(wanted);
        if (current) setResult({ query: wanted, films, error: '' });
      } catch (err) {
        console.error('Search error:', err);
        if (current) setResult({ query: wanted, films: null, error: explain(err) });
      }
    }, WAIT);
    return () => { current = false; clearTimeout(timer); };
  }, [wanted]);
  const ready = wanted !== '' && result.query === wanted;
  return { films: ready ? result.films : null, error: ready ? result.error : '', searching: wanted !== '' && !ready };
};
