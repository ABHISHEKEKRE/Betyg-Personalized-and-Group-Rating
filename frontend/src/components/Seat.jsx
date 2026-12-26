import React from 'react';

// shirt, skin, hair
const LOOKS = [['#ffcf4a', '#c98d62', '#2a1a16'], ['#3fa7e8', '#8a5a3c', '#15110f'], ['#f48bb4', '#e8b48e', '#7a3b1c'], ['#8f7bea', '#d9a06f', '#33231a']];
const SHAPES = {
  back: 'M18 150V128Q18 100 48 100H152Q182 100 182 128V150Z',
  edge: 'M18 134V128Q18 100 48 100H152Q182 100 182 128V134Q182 110 152 110H48Q18 110 18 134Z'
};
const COLOURS = {
  red: { back: '#d8342b', edge: '#ff7466', label: 'bg-[#d8342b]' },
  empty: { back: '#7d2a2b', edge: '#7d2a2b', label: 'bg-[#7d2a2b]' },
  navy: { back: '#0B192C', edge: '#38557a', label: 'bg-[#0B192C]' },
  orange: { back: '#FF6500', edge: '#ffa66b', label: 'bg-[#FF6500] text-[#0B192C]' }
};

// Someone in the cinema, seen from behind. person: a number that picks how they look, or null for an empty seat.
export const SeatPicture = ({ person = null, colour = 'red', mark }) => {
  const [shirt, skin, hair] = LOOKS[(person ?? 0) % LOOKS.length];
  return (
    <svg viewBox="0 0 200 150" aria-hidden="true" className="block w-full h-auto">
      {person !== null && (
        <>
          <path d="M40 130Q44 84 100 84T160 130Z" fill={shirt} />
          <rect x="86" y="70" width="28" height="26" fill={skin} />
          <circle cx="100" cy="46" r="35" fill={hair} />
          <path d="M72 26A35 35 0 0 1 128 26" stroke="#d9ecff" strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      )}
      {mark && (
        <>
          <circle cx="100" cy="46" r="33" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="9 8" />
          <text x="100" y="63" textAnchor="middle" fill="#fff" fontSize="48" fontWeight="700">{mark}</text>
        </>
      )}
      <path d={SHAPES.back} fill={COLOURS[colour].back} />
      <path d={SHAPES.edge} fill={COLOURS[colour].edge} />
    </svg>
  );
};

export const Seat = ({ name, note, colour = 'red', ...picture }) => (
  <>
    <SeatPicture colour={colour} {...picture} />
    <span className={`block mx-[9%] -mt-px px-1 pb-2.5 text-center leading-tight ${COLOURS[colour].label}`}>
      <b className="block text-[15px] sm:text-[17px] truncate" title={name}>{name}</b>
      {note && <span className="block text-[13px] sm:text-[15px]">{note}</span>}
    </span>
  </>
);

export const Seats = ({ children, many = false, className = '' }) => (
  <ul className={`grid gap-1 lg:gap-3 ${many ? 'grid-cols-4 lg:grid-cols-6' : 'grid-cols-4'} ${className}`}>{children}</ul>
);

// members: from the group answers, { _id, username, rated, rating }
export const MemberSeats = ({ group, members, className }) => {
  const numbers = new Map((members || []).map((member) => [member._id, member]));
  return (
    <Seats many={group.members.length > 8} className={className}>
      {group.members.map(({ _id, username, counted }, i) => {
        const number = numbers.get(_id);
        const missing = counted === false || (members && !number && counted === undefined); // hasn't rated anything
        let note = '';
        if (number) note = `${number.rated ? 'gave' : 'gives'} ${number.rating.toFixed(1)}`;
        else if (missing) note = 'no ratings yet';
        return (
          <li key={_id} className="min-w-0">
            <Seat name={username} note={note} person={i} colour={missing ? 'empty' : 'red'} />
          </li>
        );
      })}
    </Seats>
  );
};
