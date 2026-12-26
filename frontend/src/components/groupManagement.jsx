import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { findOnTmdb } from '../utils/findOnTmdb';
import { explain } from '../utils/explain';
import { SIDES, H2, LIGHT_BUTTON, Field, Halves, OrangeHalf, NavyHalf, PageHead, NeedsLogin } from './ui';
import { Poster, Badge } from './Poster';
import { Seat, Seats, SeatPicture } from './Seat';

const DETAILS = 'Open a group to see its best films, or to check any film you have in mind.';

const listNames = (names) => {
  if (names.length > 4) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
};

// best: undefined while we work it out, null if there is nothing to pick
const GroupCard = ({ group, best }) => (
  <li className="bg-[#1E3E62] rounded-2xl overflow-hidden flex flex-col">
    <div className="p-5 pb-4 flex gap-4 flex-1">
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <h3 className="text-2xl leading-tight font-extrabold break-words">{group.name}</h3>
        <p className="text-base text-[#dbe6f3] break-words">{listNames(group.members.map((member) => member.username))}</p>
        <p className="mt-2.5 mb-3.5">
          {best === undefined && 'Finding the best pick...'}
          {best === null && 'No picks yet'}
          {best && <>Best pick: <b>{best.title}</b></>}
        </p>
        <div className="flex mt-auto">
          {group.members.slice(0, 4).map((member, i) => (
            <div key={member._id} className={`w-[74px] ${i ? '-ml-2.5' : ''}`}><SeatPicture person={i} /></div>
          ))}
        </div>
      </div>
      {best && (
        <div className="w-[104px] shrink-0 relative mt-1.5 self-start">
          <Poster path={best.poster_path} title={best.title} width={342} />
          <Badge>{best.score.toFixed(1)}</Badge>
        </div>
      )}
    </div>
    <Link to={`/groups/${group._id}`} className="bg-white hover:bg-[#dbe6f3] text-[#0B192C] font-bold text-center p-4">Open and search films</Link>
  </li>
);

function NewGroup({ me }) {
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState([]);
  const [friends, setFriends] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const wanted = query.trim();
  useEffect(() => {
    if (!wanted) {
      setPeople([]);
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/api/user/search/user', { params: { query: wanted } });
        if (current) setPeople(data.data || []);
      } catch (err) {
        console.error('Search error:', err);
        if (current) setError(explain(err));
      }
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [wanted]);

  const isIn = (person) => friends.some((friend) => friend._id === person._id);
  const toggle = (person) => setFriends(isIn(person) ? friends.filter((friend) => friend._id !== person._id) : [...friends, person]);

  const create = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Give the group a name.');
    if (!friends.length) return setError('Add at least one friend.');
    setSaving(true);
    try {
      const { data } = await api.post('/api/group', { name: name.trim(), memberIds: [me._id, ...friends.map((friend) => friend._id)] });
      return navigate(`/groups/${data.data._id}`);
    } catch (err) {
      console.error('Create group error:', err);
      setSaving(false);
      return setError(explain(err));
    }
  };

  const seated = [{ ...me, username: 'You' }, ...friends];
  const empty = Math.max(0, 4 - seated.length);
  return (
    <form onSubmit={create}>
      <Halves>
        <OrangeHalf>
          <h2 className={H2}>Start a new group</h2>
          <Field id="group-name" label="Group name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Friday films" maxLength={60} autoComplete="off" />
          <Field
            id="friend"
            label="Add friends by username"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} // it searches while you type
            placeholder="Their username, or part of it"
            autoComplete="off"
          />
          <ul className="grid gap-2 min-h-[132px] content-start">
            {people.filter((person) => person._id !== me._id).map((person) => (
              <li key={person._id} className="bg-white rounded-xl py-2 pl-[18px] pr-2 flex items-center gap-3">
                <b className="flex-1 min-w-0 truncate font-semibold">{person.username}</b>
                <button type="button" onClick={() => toggle(person)} aria-label={`${isIn(person) ? 'Remove' : 'Add'} ${person.username}`} className="rounded-[9px] bg-[#0B192C] hover:bg-[#1E3E62] text-white font-semibold px-5 py-2.5 cursor-pointer">
                  {isIn(person) ? 'Remove' : 'Add'}
                </button>
              </li>
            ))}
          </ul>
        </OrangeHalf>
        <NavyHalf>
          <h2 className={H2}>Who's in</h2>
          <Seats many={seated.length > 8} className="my-auto">
            {seated.map((person, i) => <li key={person._id} className="min-w-0"><Seat name={person.username} person={i} /></li>)}
            {Array.from({ length: empty }, (_, i) => <li key={i} className="min-w-0"><Seat name="Empty" colour="empty" /></li>)}
          </Seats>
          <p className="text-[#dbe6f3]">Friends need at least one rating to count in the picks. Everyone in a group can see each other's ratings there.</p>
          {error && <p role="alert" className="font-semibold">{error}</p>}
          <button type="submit" disabled={saving} className={`${LIGHT_BUTTON} text-xl`}>{saving ? 'Creating...' : 'Create group'}</button>
        </NavyHalf>
      </Halves>
    </form>
  );
}

function GroupManagement() {
  const loggedIn = Boolean(localStorage.getItem('token'));
  const [me, setMe] = useState(null);
  const [groups, setGroups] = useState(null);
  const [best, setBest] = useState({}); // group id -> its first pick
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loggedIn) return undefined;
    let current = true;
    const load = async () => {
      const [mine, account] = await Promise.all([api.get('/api/myGroup'), api.get('/api/me')]);
      if (!current) return;
      setGroups(mine.data.data);
      setMe(account.data.data.me);
      // One at a time: big groups take the backend a second or more
      for (const group of mine.data.data) {
        let pick = null;
        try {
          const { data } = await api.get(`/api/group-recommendation/${group._id}`);
          if (data.picks.length) {
            const { movie, group_rating } = data.picks[0];
            pick = { ...movie, score: group_rating, ...(await findOnTmdb(movie.title, movie.year)) };
          }
        } catch (err) {
          console.error(`No picks for ${group.name}:`, err);
        }
        if (!current) return;
        setBest((before) => ({ ...before, [group._id]: pick }));
      }
    };
    load().catch((err) => {
      console.error('Fetch groups error:', err);
      if (current) setError(explain(err));
    });
    return () => { current = false; };
  }, []);

  if (!loggedIn) return <NeedsLogin title="Pick a film for the whole group">Add your friends, and see what each of them would rate any film. Log in to begin.</NeedsLogin>;
  return (
    <>
      <Helmet>
        <title>Your groups | Betyg</title>
      </Helmet>
      <PageHead title="Your groups">
        {error}
        {!error && !groups && 'Loading...'}
        {!error && groups && (groups.length ? DETAILS : 'You have no groups yet. Start one below.')}
      </PageHead>
      {groups?.length > 0 && (
        <section className={`${SIDES} pt-1.5 pb-12`}>
          <ul className="grid sm:grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-[22px]">
            {groups.map((group) => <GroupCard key={group._id} group={group} best={best[group._id]} />)}
          </ul>
        </section>
      )}
      {me && <NewGroup me={me} />}
    </>
  );
}

export default GroupManagement;
