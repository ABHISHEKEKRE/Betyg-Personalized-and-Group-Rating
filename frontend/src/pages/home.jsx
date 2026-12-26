import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { findOnTmdb, withPosters } from '../utils/findOnTmdb';
import { keepFile } from '../utils/pendingImport';
import { SIDES, H1, H2, FILM_GRID, LIGHT_BUTTON, DARK_BUTTON, Halves, OrangeHalf, NavyHalf } from '../components/ui';
import { Poster, FilmTile } from '../components/Poster';
import { Seat, Seats } from '../components/Seat';
import Ticket from '../components/Ticket';

const RATINGS_NEEDED = 3;

// The page says that these people and ratings are examples
const EXAMPLE_IMPORT = [
  { title: 'The Matrix', year: 1999, stars: 4, tilt: '-rotate-5' },
  { title: 'Finding Nemo', year: 2003, stars: 5, tilt: 'rotate-1 z-10' },
  { title: 'Titanic', year: 1997, stars: 2, tilt: 'rotate-5' }
];
const FRIENDS = ['Maya', 'Dev', 'Ana'];
const EXAMPLE_GROUP = [
  { title: 'Interstellar', year: 2014, ratings: [8.9, 8.4, 6.1] },
  { title: 'Up', year: 2009, ratings: [7.4, 7.1, 8.8] },
  { title: 'The Shining', year: 1980, ratings: [5.2, 8.8, 4.6] },
  { title: 'La La Land', year: 2016, ratings: [8.6, 4.9, 9.1] },
  { title: 'Arrival', year: 2016, ratings: [8.7, 7.9, 7.0] }
];
const EXAMPLE_FILMS = [
  { title: 'Arrival', year: 2016, predicted_rating: 8.7 },
  { title: 'Interstellar', year: 2014, predicted_rating: 8.9 },
  { title: 'La La Land', year: 2016, predicted_rating: 8.6 },
  { title: 'Up', year: 2009, predicted_rating: 7.4 },
  { title: 'Get Out', year: 2017, predicted_rating: 6.9 },
  { title: 'The Shining', year: 1980, predicted_rating: 5.2 }
];

const useExamplePosters = (films) => {
  const [paths, setPaths] = useState({});
  useEffect(() => {
    let current = true;
    withPosters(films).then((found) => {
      if (current) setPaths(Object.fromEntries(found.map((film) => [film.title, film.poster_path])));
    });
    return () => { current = false; };
  }, [films]);
  return paths;
};

const Stars = ({ count }) => (
  <span role="img" aria-label={`${count} of 5 stars`} className="flex justify-center gap-0.5">
    {[1, 2, 3, 4, 5].map((n) => (
      <svg key={n} className="w-3 sm:w-[15px]" viewBox="0 0 24 24" aria-hidden="true" fill={n <= count ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8">
        <path d="M12 2l3 7 7.500.6-5.700 5 1.700 7.400L12 18l-6.500 4 1.700-7.400-5.700-5L9 9z" />
      </svg>
    ))}
  </span>
);

function LetterboxdPanel({ loggedIn }) {
  const navigate = useNavigate();
  const paths = useExamplePosters(EXAMPLE_IMPORT);
  // The import page sends the file. Without an account there is nowhere to save the ratings, so sign up first.
  const go = (file) => {
    keepFile(file);
    navigate(loggedIn ? '/import' : '/signup');
  };

  return (
    <OrangeHalf>
      <h2 className={H2}>Bring your Letterboxd ratings</h2>
      <p className="font-medium max-w-[46ch]">Years of ratings, moved over in one file. Betyg learns your taste from every one of them.</p>
      <ul className="flex justify-center gap-2 sm:gap-5 my-auto pt-3.5 pb-4">
        {EXAMPLE_IMPORT.map(({ title, stars, tilt }) => (
          <li key={title} className={`relative min-w-0 grow-0 basis-[136px] bg-white rounded-[10px] p-2 pb-2.5 shadow-[0_8px_18px_#7a2e0055] ${tilt}`}>
            <Poster path={paths[title]} title={title} alt={title} />
            <span className="block mt-2"><Stars count={stars} /></span>
            <b className="block text-center text-[19px] leading-tight mt-0.5">{stars * 2}/10</b>
          </li>
        ))}
      </ul>
      <div>
        <Ticket note="or click to choose the zip or ratings.csv" onFile={go} />
        <p className="mt-3 text-[15px] font-medium">
          No file yet? <Link to="/import" className="underline">See how to get it from Letterboxd</Link>
        </p>
      </div>
    </OrangeHalf>
  );
}

// Tap the seats: the film changes with who is there
function GroupPanel({ loggedIn }) {
  const [here, setHere] = useState([true, true, true]);
  const paths = useExamplePosters(EXAMPLE_GROUP);
  const tap = (k) => setHere((before) => before.map((value, i) => (i === k ? !value : value)));

  const present = FRIENDS.map((_, k) => k).filter((k) => here[k]);
  const scoreOf = (film) => present.reduce((sum, k) => sum + film.ratings[k], 0) / present.length;
  const best = present.length ? [...EXAMPLE_GROUP].sort((a, b) => scoreOf(b) - scoreOf(a))[0] : null;
  const names = present.map((k) => FRIENDS[k]);
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];

  return (
    <NavyHalf>
      <h2 className={H2}>Pick a film for the whole group</h2>
      <div aria-live="polite" className="bg-[#f7fbff] text-[#0B192C] rounded-[10px] shadow-[0_0_60px_#9fd0ff66] p-4 flex items-center gap-[18px] min-h-[208px]">
        {best ? (
          <>
            <Poster path={paths[best.title]} title={best.title} className="w-[116px] shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-base">Tonight, for {who}</p>
              <p className="text-[26px] lg:text-[34px] leading-[1.1] font-extrabold">{best.title}</p>
              <p className="mt-2">Group score <b className="text-[26px]">{scoreOf(best).toFixed(1)}</b></p>
              <p>{present.filter((k) => best.ratings[k] >= 7).length} of {present.length} will probably like it</p>
            </div>
          </>
        ) : <p className="m-auto text-[22px] font-bold text-center">Nobody is here yet. Tap a seat.</p>}
      </div>
      <Seats className="mt-auto">
        {FRIENDS.map((name, k) => (
          <li key={name} className="min-w-0">
            <button type="button" aria-pressed={here[k]} onClick={() => tap(k)} className="block w-full cursor-pointer">
              <Seat name={name} note={here[k] && best ? `gives ${best.ratings[k].toFixed(1)}` : 'not here'} person={here[k] ? k : null} />
            </button>
          </li>
        ))}
        <li className="min-w-0">
          <Link to={loggedIn ? '/groups' : '/signup'} className="block"><Seat name="You" note="join in" colour="orange" mark="?" /></Link>
        </li>
      </Seats>
      <p className="text-sm text-[#dbe6f3] text-center">Example friends and ratings. Tap a seat to send someone home.</p>
      <Link to={loggedIn ? '/groups' : '/signup'} className={`${LIGHT_BUTTON} text-xl`}>
        {loggedIn ? 'Open your groups' : 'Start your own group'}
      </Link>
    </NavyHalf>
  );
}

// Six films, each with the rating we expect this user to give it
function YourNumbers({ films, example }) {
  return (
    <section className={`${SIDES} py-12 lg:py-[60px] grid gap-[34px]`}>
      <div className="flex flex-wrap items-end gap-x-10 gap-y-2">
        <h2 className={`${H2} grow basis-[420px]`}>{example ? 'Every film shows your number' : "What you'd rate these"}</h2>
        <p className="text-[#c6d2e2] grow basis-[320px]">
          {example
            ? "What Betyg thinks you'd give it, not the crowd's average. All people and ratings here are examples."
            : "Picked for you. The number is what Betyg thinks you'd give it, not the crowd's average."}
        </p>
      </div>
      <ul className={FILM_GRID}>
        {films.map((film) => <FilmTile key={`${film.title} ${film.year}`} film={film} badge={film.predicted_rating.toFixed(1)} />)}
      </ul>
      {!example && <Link to="/recommendations" className="text-[#FF6500] font-semibold hover:underline">See all your recommendations</Link>}
    </section>
  );
}

const MovieRow = ({ name, movies }) => (
  <section className="mb-10">
    <h2 className="text-2xl font-extrabold mb-4">{name}</h2>
    <div className="overflow-x-auto pb-4">
      <ul className="inline-flex gap-4">
        {movies.map((movie) => {
          const id = movie.movieId || movie.id;
          const card = (
            <>
              <Poster path={movie.poster_path} title={movie.title} />
              <p className="mt-2 text-[15px] font-medium truncate">{movie.title}</p>
            </>
          );
          return (
            <li key={movie.id || movie._id || movie.title} className="w-36 sm:w-44 shrink-0">
              {id ? <Link to={`/movie-detail/${id}`} className="block hover:text-[#FF6500]">{card}</Link> : card}
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);

function Home() {
  const [loggedIn, setLoggedIn] = useState(Boolean(localStorage.getItem('token')));
  const [ratingCount, setRatingCount] = useState(null); // null until we know
  const [films, setFilms] = useState(loggedIn ? [] : EXAMPLE_FILMS);
  const [rows, setRows] = useState({ 'Your Cluster': [], Popular: [], Upcoming: [], 'Top Rated': [] });
  const [error, setError] = useState('');

  // The six films with a rating: this user's own picks, or examples for visitors
  useEffect(() => {
    let current = true;
    const showExamples = async () => {
      setFilms(EXAMPLE_FILMS);
      const found = await withPosters(EXAMPLE_FILMS);
      if (current) setFilms(found);
    };
    const showPicks = async () => {
      const { data } = await api.get('/api/user/ratings/count');
      if (!current) return;
      setRatingCount(data.count);
      if (data.count < RATINGS_NEEDED) return;
      const picks = (await api.get('/api/collab-recommendation')).data.recommended.slice(0, 6);
      const found = await withPosters(picks.filter((film) => film.predicted_rating !== null));
      if (current) setFilms(found);
    };

    (loggedIn ? showPicks() : showExamples()).catch((err) => {
      console.error('Error loading your films:', err);
      if (current && [401, 404].includes(err.response?.status)) setLoggedIn(false); // an old login: show the page for visitors
    });
    return () => { current = false; };
  }, [loggedIn]);

  // Each row loads by itself, so one that fails doesn't empty the others
  useEffect(() => {
    let current = true;
    const showRow = (name, movies) => current && setRows((prev) => ({ ...prev, [name]: movies || [] }));

    const fetchCategory = async (name, category) => {
      try {
        const response = await api.get(`/api/tmdb/category/${category}`);
        showRow(name, response.data.data);
      } catch (err) {
        console.error(`Error fetching ${category}:`, err);
        if (current) setError(err.response?.data?.error || 'Could not load movies. Is the backend running?');
      }
    };
    fetchCategory('Popular', 'popular');
    fetchCategory('Upcoming', 'upcoming');
    fetchCategory('Top Rated', 'top_rated');
    return () => { current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    if (!loggedIn) {
      setRows((prev) => ({ ...prev, 'Your Cluster': [] }));
      return undefined;
    }
    api.get('/api/user/cluster-movies')
      .then((response) => withPosters(response.data.movies || []))
      .then((movies) => current && setRows((prev) => ({ ...prev, 'Your Cluster': movies })))
      .catch((err) => console.error('Error fetching cluster movies:', err));
    return () => { current = false; };
  }, [loggedIn]);

  const needed = loggedIn ? RATINGS_NEEDED - (ratingCount ?? RATINGS_NEEDED) : RATINGS_NEEDED;
  const shownRows = Object.entries(rows).filter(([, movies]) => movies.length > 0);

  return (
    <>
      <Helmet>
        <title>Betyg | Know what you'd rate a film before you watch it</title>
      </Helmet>

      <header className={`${SIDES} pt-5 pb-7 flex flex-wrap items-end gap-x-14 gap-y-3.5`}>
        <h1 className={`${H1} grow-[2] basis-[520px]`}>Know what you'd rate a film before you watch it</h1>
        <p className="grow basis-[300px] text-[#c6d2e2]">
          Everyone gets their own predicted rating, out of 10. Tap the seats to see how much it differs.
        </p>
      </header>

      <Halves>
        <LetterboxdPanel loggedIn={loggedIn} />
        <GroupPanel loggedIn={loggedIn} />
      </Halves>

      {films.length > 0 && <YourNumbers films={films} example={!loggedIn} />}

      {needed > 0 && (
        <section className={`on-orange bg-white text-[#0B192C] ${SIDES} py-10 lg:py-12 flex flex-wrap items-center gap-x-12 gap-y-5`}>
          <div className="grow basis-[420px]">
            <h2 className="text-3xl font-extrabold leading-tight">Not on Letterboxd?</h2>
            <p className="mt-1.5">
              {loggedIn && needed < RATINGS_NEEDED
                ? `Rate ${needed} more ${needed === 1 ? 'film' : 'films'} you've seen and Betyg starts predicting.`
                : "Rate three films you've seen and Betyg starts predicting."}
            </p>
          </div>
          <Link to={loggedIn ? '/search-2' : '/signup'} className={DARK_BUTTON}>
            {loggedIn ? 'Rate films' : 'Rate three films'}
          </Link>
        </section>
      )}

      {(error || shownRows.length > 0) && (
        <div className={`${SIDES} pt-12 pb-6`}>
          {error && <p className="text-red-400 mb-8">{error}</p>}
          {shownRows.map(([name, movies]) => <MovieRow key={name} name={name} movies={movies} />)}
        </div>
      )}
    </>
  );
}

export default Home;
