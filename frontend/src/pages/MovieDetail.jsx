import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { explain } from '../utils/explain';
import { SIDES, H1, H2, DARK_BUTTON, LIGHT_BUTTON, Halves, OrangeHalf, NavyHalf, PageHead, SimilarityBar } from '../components/ui';
import { Poster } from '../components/Poster';
import { Seat, Seats, MemberSeats } from '../components/Seat';

const BIG = 'block text-[100px] lg:text-[150px] leading-[.85] font-extrabold tracking-[-.06em]';

// What we expect this user to rate the film, or what they gave it, and the box to rate it themselves
function YourRating({ film, onRated }) {
  const loggedIn = Boolean(localStorage.getItem('token'));
  const [result, setResult] = useState(null); // the answer of /api/rating/predict
  const [problem, setProblem] = useState('');
  const [value, setValue] = useState(7);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!loggedIn) return undefined;
    let current = true;
    api.post('/api/rating/predict', { movieId: film.id, movieTitle: film.title, year: film.year })
      .then(({ data }) => {
        if (!current) return;
        setResult(data);
        if (data.your_rating !== null) setValue(data.your_rating);
      })
      .catch((err) => {
        console.error('Personalized rating error:', err);
        if (current) setProblem(explain(err));
      });
    return () => { current = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await api.post(`/api/rating/user/${film.id}`, { rating: value, movieTitle: film.title, year: film.year, movieId: film.id });
      setResult((before) => ({ ...before, your_rating: value }));
      setProblem('');
      onRated();
    } catch (err) {
      console.error('Rating submit error:', err);
      setSaveError(explain(err));
    }
    setSaving(false);
  };

  if (!loggedIn) {
    return (
      <div className="my-auto grid gap-[18px] justify-items-start">
        <h2 className={H2}>What would you rate it?</h2>
        <p className="font-medium text-[19px] max-w-[36ch]">Betyg works out a number for each person. Log in to see yours, and to rate this film.</p>
        <div className="flex flex-wrap gap-3">
          <Link to="/login" className={DARK_BUTTON}>Log in</Link>
          <Link to="/signup" className={LIGHT_BUTTON}>Sign up</Link>
        </div>
      </div>
    );
  }

  const given = typeof result?.your_rating === 'number';
  const predicted = result?.predicted_rating;
  const needed = result?.ratings_needed;
  return (
    <>
      <div aria-live="polite" className="grid gap-[18px]">
        {given && <><p className="font-semibold text-xl">You rated it</p><b className={BIG}>{result.your_rating.toFixed(1)}</b></>}
        {!given && typeof predicted === 'number' && (
          <><p className="font-semibold text-xl">We think you'd rate it</p><b className={BIG}>{predicted.toFixed(1)}</b></>
        )}
        {!given && needed > 0 && (
          <p className="font-semibold text-xl">Rate {needed} more {needed === 1 ? 'film' : 'films'} and we'll show what you'd rate this one.</p>
        )}
        {!result && !problem && <p className="font-semibold text-xl">Working out your rating...</p>}
        {problem && <p className="font-semibold text-xl">No number for you yet. {problem}</p>}
      </div>
      {typeof result?.similarity_score === 'number' && (
        <SimilarityBar onOrange label="Similarity to films you like" value={result.similarity_score} />
      )}
      <div className="bg-white rounded-[14px] px-5 py-[18px] grid gap-2.5 mt-auto">
        <label htmlFor="rating" className="flex justify-between items-baseline font-semibold">
          {given ? 'Your rating' : 'Seen it? Your rating'} <b className="text-3xl leading-none">{value.toFixed(1)}</b>
        </label>
        <input
          id="rating"
          type="range"
          min="1"
          max="10"
          step="0.1"
          value={value}
          onChange={(e) => setValue(parseFloat(e.target.value))}
          className="w-full h-8 accent-[#FF6500] cursor-pointer"
        />
        <button type="button" disabled={saving} onClick={save} className={DARK_BUTTON}>
          {saving && 'Saving...'}
          {!saving && (given ? 'Change my rating' : 'Save my rating')}
        </button>
        {saveError && <p role="alert" className="text-[#b3261e] font-semibold">{saveError}</p>}
      </div>
    </>
  );
}

// What the first of this user's groups would think of the film, and links to all of them
function WithFriends({ film, rated }) {
  const [groups, setGroups] = useState([]);
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!localStorage.getItem('token')) return undefined;
    let current = true;
    const load = async () => {
      const mine = (await api.get('/api/myGroup')).data.data || [];
      if (!current) return;
      setGroups(mine);
      if (!mine.length) return;
      const { data } = await api.post(`/api/group/${mine[0]._id}/films`, {
        films: [{ title: film.title, year: film.year, movieId: film.id }], lookup: true
      });
      if (current) setAnswer(data.films[0]);
    };
    load().catch((err) => console.error('Group numbers error:', err)); // the page is fine without them
    return () => { current = false; };
  }, [rated]);

  const [first, ...rest] = groups;
  return (
    <section className={`${SIDES} py-11 flex flex-wrap items-center gap-x-12 gap-y-6`}>
      <div className="grow basis-[340px]">
        <h2 className={H2}>Watching with friends?</h2>
        <p className="text-[#c6d2e2] mt-1.5">
          {first
            ? `See what each person in a group would rate ${film.title}.`
            : 'Make a group and see what each person would rate a film.'}
        </p>
      </div>
      {first && answer ? (
        <MemberSeats group={{ members: first.members.slice(0, 4) }} members={answer.members} className="grow basis-[360px] max-w-[460px]" />
      ) : (
        <Seats className="grow basis-[360px] max-w-[460px]">
          {[0, 1, 2, 3].map((k) => <li key={k} className="min-w-0"><Seat name={first?.members[k]?.username || '\u00a0'} person={k} /></li>)}
        </Seats>
      )}
      <div className="grid gap-3">
        {first && <Link to={`/groups/${first._id}?film=${film.id}`} className={LIGHT_BUTTON}>Check with {first.name}</Link>}
        {rest.slice(0, 3).map((group) => (
          <Link key={group._id} to={`/groups/${group._id}?film=${film.id}`} className="underline text-center">or with {group.name}</Link>
        ))}
        {!first && <Link to="/groups" className={LIGHT_BUTTON}>Start a group</Link>}
      </div>
    </section>
  );
}

function Film({ movieId }) {
  const [film, setFilm] = useState(null);
  const [error, setError] = useState('');
  const [rated, setRated] = useState(0); // goes up after each rating, so that the group's numbers load again

  useEffect(() => {
    let current = true;
    api.get(`/api/tmdb/detail/${movieId}`)
      .then(({ data }) => current && setFilm({ ...data, year: data.release_date?.slice(0, 4) || '' }))
      .catch((err) => {
        console.error('Error fetching movie details:', err);
        if (current) setError(err.response?.status === 502 ? 'This film could not be loaded from TMDB. Try again in a minute.' : explain(err));
      });
    return () => { current = false; };
  }, []);

  if (!film) return <PageHead title={error ? 'Film not found' : 'Loading...'}>{error}</PageHead>;
  const trailers = film.videos?.results?.slice(0, 3) || [];
  return (
    <>
      <Helmet>
        <title>{`${film.title} | Betyg`}</title>
      </Helmet>
      <Halves>
        <NavyHalf className="!flex-row flex-wrap items-start !gap-7">
          <Poster path={film.poster_path} title={film.title} className="w-[45%] min-w-[150px] max-w-[230px] shadow-[0_0_70px_#9fd0ff66]" />
          <div className="grow basis-[230px] min-w-0 grid gap-3">
            <h1 className={H1}>{film.title}</h1>
            <p className="text-[#dbe6f3]">{film.year}</p>
            <p>{film.overview}</p>
            {trailers.length > 0 && (
              <div>
                <b>Videos</b>
                <ul className="mt-1 grid gap-0.5">
                  {trailers.map((video) => (
                    <li key={video.id}>
                      <a href={`https://www.youtube.com/watch?v=${video.key}`} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 underline">{video.name}</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </NavyHalf>
        <OrangeHalf><YourRating film={film} onRated={() => setRated((n) => n + 1)} /></OrangeHalf>
      </Halves>
      <WithFriends film={film} rated={rated} />
    </>
  );
}

// A new film starts with an empty page, so a slow answer can't end up under the wrong film
function MovieDetail() {
  const { movieId } = useParams();
  return <Film key={movieId} movieId={movieId} />;
}

export default MovieDetail;
