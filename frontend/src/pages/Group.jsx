import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { withPosters, fromTmdb } from '../utils/findOnTmdb';
import { useFilmSearch } from '../utils/useFilmSearch';
import { explain } from '../utils/explain';
import { SIDES, H1, H2, FILM_GRID, Field, Halves, OrangeHalf, NavyHalf, PageHead, Chips, SimilarityBar, NeedsLogin } from '../components/ui';
import { Poster, Badge } from '../components/Poster';
import { MemberSeats } from '../components/Seat';

const RESULTS = 5; // films shown while searching
const LIKES_FROM = 7; // same as in the backend's groupPicks.js
const DISLIKES_UP_TO = 5;

const together = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
const short = (list) => (list.length > 3 ? `${list.length} people` : together(list.map((member) => member.username)));

// One sentence on who might not enjoy the film
function verdict(members) {
  const unhappy = members.filter((member) => member.rating <= DISLIKES_UP_TO);
  const didNot = unhappy.filter((member) => member.rated);
  const wouldNot = unhappy.filter((member) => !member.rated);
  const parts = [];
  if (didNot.length) parts.push(`${short(didNot)} didn't like it.`);
  if (wouldNot.length) parts.push(`${short(wouldNot)} probably won't.`);
  if (parts.length) return parts.join(' ');
  return members.every((member) => member.rating >= LIKES_FROM) ? 'A safe choice for everyone.' : 'Nobody should dislike it.';
}

// The film on the screen. film: { title, year, poster_path }. numbers: from the backend, or null.
function Screen({ film, numbers, message }) {
  if (!film) {
    return <div className="bg-[#f7fbff] text-[#0B192C] rounded-[10px] shadow-[0_0_60px_#9fd0ff66] p-[18px] min-h-[280px] grid place-items-center text-center font-semibold text-xl">{message}</div>;
  }
  const facts = [film.year, numbers?.movie.genre.join(', ').toLowerCase()].filter(Boolean).join(', ');
  return (
    <div className="bg-[#f7fbff] text-[#0B192C] rounded-[10px] shadow-[0_0_60px_#9fd0ff66] p-[18px] flex flex-wrap gap-[18px] min-h-[280px]">
      <Poster path={film.poster_path} title={film.title} className="w-24 lg:w-[140px] shrink-0 self-start" />
      <div className="grow basis-[170px] min-w-0">
        <h2 className="text-[25px] lg:text-[32px] leading-[1.1] font-extrabold break-words">{film.title}</h2>
        <p>{facts}</p>
        {numbers ? (
          <>
            <p className="flex items-center gap-3 mt-2">
              <b className="text-[54px] leading-none tracking-tight">{numbers.group_rating.toFixed(1)}</b>
              <span className="leading-tight">Group<br />score</span>
            </p>
            <p className="mt-2.5 font-semibold">{numbers.likes} of {numbers.members.length} will probably like it</p>
            <p>{verdict(numbers.members)}</p>
          </>
        ) : <p className="mt-2 font-semibold">{message}</p>}
      </div>
      {numbers && (
        <div className="grow-0 shrink-0 basis-full"><SimilarityBar label="Similarity to what you all like" value={numbers.similarity} /></div>
      )}
    </div>
  );
}

function GroupPage({ groupId }) {
  const [params] = useSearchParams();
  const [group, setGroup] = useState(null);
  const [genres, setGenres] = useState(['All']);
  const [genre, setGenre] = useState('All');
  const [picks, setPicks] = useState({}); // genre -> its best films
  const [error, setError] = useState('');
  const [picksError, setPicksError] = useState('');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState({}); // TMDB id -> the group's numbers for a film that was searched for
  const [now, setNow] = useState(null); // the film on the screen: { film, numbers, message }
  const latest = useRef(0); // the last film chosen, so that a slow answer can't replace a newer choice
  const screen = useRef(null);
  const { films, error: searchError, searching } = useFilmSearch(query);
  const results = films?.slice(0, RESULTS) || [];

  // The best films, once for each genre
  useEffect(() => {
    if (picks[genre]) return undefined;
    let current = true;
    setPicksError('');
    const load = async () => {
      const { data } = await api.get(`/api/group-recommendation/${groupId}`, { params: { genre } });
      if (!current) return;
      setGroup(data.group);
      setGenres(data.genres);
      const posters = await withPosters(data.picks.map((pick) => pick.movie));
      const list = data.picks.map((pick, i) => ({ film: posters[i], numbers: pick }));
      if (!current) return;
      setPicks((before) => ({ ...before, [genre]: list }));
      if (genre === 'All' && list.length && !params.get('film')) setNow((before) => before || list[0]);
    };
    load().catch((err) => {
      console.error('Group error:', err);
      if (!current) return;
      if (group) setPicksError(explain(err));
      else setError(explain(err));
    });
    return () => { current = false; };
  }, [genre]);

  const show = async (film, numbers) => {
    latest.current += 1;
    const turn = latest.current;
    screen.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); // on a phone it can be out of view
    if (numbers) return setNow({ film, numbers });
    setNow({ film, numbers: null, message: 'Working out what each of you would rate it...' });
    try {
      const { data } = await api.post(`/api/group/${groupId}/films`, { films: [film], lookup: true });
      const answer = data.films[0];
      if (answer) setFound((before) => ({ ...before, [film.movieId]: answer }));
      if (turn === latest.current) setNow({ film, numbers: answer, message: 'No numbers yet, because nobody in this group has rated a film.' });
    } catch (err) {
      console.error('Group film error:', err);
      if (turn === latest.current) setNow({ film, numbers: null, message: explain(err) });
    }
    return undefined;
  };

  // Opened from a film's own page
  useEffect(() => {
    const id = params.get('film');
    if (!id) return;
    api.get(`/api/tmdb/detail/${encodeURIComponent(id)}`)
      .then(({ data }) => show(fromTmdb(data)))
      .catch((err) => console.error('Film error:', err));
  }, []);

  // Scores next to the films found, for the ones in our database. Others are looked up when someone picks them.
  useEffect(() => {
    if (!results.length) return undefined;
    let current = true;
    api.post(`/api/group/${groupId}/films`, { films: results })
      .then(({ data }) => {
        if (!current) return;
        const known = results.map((film, i) => [film.movieId, data.films[i]]).filter(([, numbers]) => numbers);
        setFound((before) => ({ ...before, ...Object.fromEntries(known) }));
      })
      .catch((err) => console.error('Group scores error:', err)); // the list works without them
    return () => { current = false; };
  }, [films]);

  if (error) return <PageHead title="Groups">{error} <Link to="/groups" className="underline">All groups</Link></PageHead>;
  if (!group) return <PageHead title="Loading...">Working out what each of you would rate.</PageHead>;

  const list = picks[genre];
  const counted = group.members.some((member) => member.counted);
  const missing = group.members.filter((member) => !member.counted);
  return (
    <>
      <Helmet>
        <title>{`${group.name} | Betyg`}</title>
      </Helmet>
      <header className={`${SIDES} pt-6 pb-8 flex flex-wrap items-end gap-x-10 gap-y-3`}>
        <div className="grow basis-[460px] min-w-0">
          <Link to="/groups" className="text-base text-[#c6d2e2] underline">All groups</Link>
          <h1 className={`${H1} mt-1 break-words`}>{group.name}</h1>
        </div>
        <p className="text-[#c6d2e2]">
          {together(group.members.map((member) => member.username))}
          {counted && missing.length > 0 && <span className="block">Not counted, no ratings yet: {together(missing.map((member) => member.username))}</span>}
        </p>
      </header>
      <Halves>
        <OrangeHalf>
          <h2 className={H2}>Check any film with this group</h2>
          <Field id="film-search" label="Search for a film" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Film title" autoComplete="off" />
          <ul aria-label="Films found" className="grid gap-2 md:min-h-[368px] content-start">
            {results.map((film) => {
              const on = now?.film.movieId === film.movieId;
              const numbers = found[film.movieId];
              return (
                <li key={film.movieId}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => show(film, numbers)}
                    className={`w-full rounded-xl py-2 pl-2 pr-3.5 flex items-center gap-3.5 text-left cursor-pointer ${on ? 'bg-[#0B192C] text-white' : 'bg-white hover:bg-[#fff3ea]'}`}
                  >
                    <Poster path={film.poster_path} title={film.title} width={92} className="w-[46px] shrink-0" />
                    <span className="flex-1 min-w-0"><b className="block text-lg leading-tight">{film.title}</b>{film.year}</span>
                    {numbers ? <b className="text-2xl">{numbers.group_rating.toFixed(1)}</b> : <span className="text-[15px] font-semibold">Check</span>}
                  </button>
                </li>
              );
            })}
            {searching && <li className="font-semibold py-3">Searching...</li>}
            {films?.length === 0 && <li className="font-semibold py-3">No film found. Check the spelling, or try fewer words.</li>}
            {searchError && <li role="alert" className="font-semibold py-3">{searchError}</li>}
            {!query.trim() && <li className="font-medium py-3">Type any title. You'll see the group score, and what each of you would rate it.</li>}
          </ul>
        </OrangeHalf>
        <NavyHalf>
          <div ref={screen} aria-live="polite" className="scroll-mt-4">
            <Screen
              film={now?.film}
              numbers={now?.numbers}
              message={now ? now.message : (counted ? 'Search for a film, or pick one below.' : 'Nobody in this group has rated a film yet. Rate one first, and the numbers appear here.')}
            />
          </div>
          <MemberSeats group={group} members={now?.numbers?.members} className="mt-auto" />
        </NavyHalf>
      </Halves>
      {counted && (
        <section className={`${SIDES} py-14 grid gap-6`}>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-2">
            <h2 className={`${H2} grow basis-[420px]`}>Best {genre === 'All' ? '' : `${genre.toLowerCase()} `}picks for {group.name}</h2>
            <p className="grow basis-[320px] text-[#c6d2e2]">Tap a film to see it on the screen above. The badge is the group score.</p>
          </div>
          <Chips label="Genre" names={genres} chosen={genre} onChoose={setGenre} />
          <div aria-live="polite" className="min-h-[240px]">
            {picksError && <p className="font-semibold">{picksError}</p>}
            {!list && !picksError && <p>Finding films...</p>}
            {list?.length === 0 && (
              <p>
                {genre === 'All'
                  ? 'No picks yet. There have to be films on the site that most of the group hasn\'t rated.'
                  : `No ${genre.toLowerCase()} films left to pick from. The site only knows films that someone has rated, so this grows with more ratings.`}
              </p>
            )}
            <ul className={`${FILM_GRID} pt-3`}>
              {list?.map(({ film, numbers }) => (
                <li key={film._id} className="min-w-0">
                  <button type="button" onClick={() => show(film, numbers)} className="block w-full text-left cursor-pointer hover:opacity-85">
                    <span className="relative block">
                      <Poster path={film.poster_path} title={film.title} alt={film.title} />
                      <Badge>{numbers.group_rating.toFixed(1)}</Badge>
                    </span>
                    <span className="block mt-2.5 text-[15px] leading-[1.35]">{numbers.likes} of {numbers.members.length} will probably like it</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}

function Group() {
  const { groupId } = useParams();
  if (!localStorage.getItem('token')) return <NeedsLogin title="This group is private">Log in to see it.</NeedsLogin>;
  return <GroupPage key={groupId} groupId={groupId} />;
}

export default Group;
