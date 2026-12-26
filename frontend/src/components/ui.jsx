import React from 'react';
import { Link } from 'react-router-dom';

// The shapes and colours that the pages share
export const SIDES = 'px-4 sm:px-[5vw]';
export const DARK_BUTTON = 'inline-block bg-[#0B192C] hover:bg-[#1E3E62] text-white font-bold rounded-xl px-6 py-4 text-center cursor-pointer disabled:opacity-60 disabled:cursor-default';
export const LIGHT_BUTTON = 'inline-block bg-white hover:bg-[#dbe6f3] text-[#0B192C] font-bold rounded-xl px-6 py-4 text-center cursor-pointer disabled:opacity-60 disabled:cursor-default';
export const ORANGE_BUTTON = 'inline-block bg-[#FF6500] hover:bg-[#ff8433] text-[#0B192C] font-bold rounded-xl px-6 py-4 text-center cursor-pointer disabled:opacity-60 disabled:cursor-default';
export const FIELD = 'block w-full bg-white text-[#0B192C] placeholder:text-[#5b6b7e] text-[19px] rounded-xl px-[18px] py-4';
export const H1 = 'text-[32px] sm:text-[40px] lg:text-[50px] leading-[1.05] font-extrabold tracking-tight text-balance';
export const H2 = 'text-[26px] sm:text-[30px] lg:text-[36px] leading-[1.1] font-extrabold';
export const FILM_GRID = 'grid grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-7 lg:gap-x-[22px]';

const HALF = 'min-w-0 px-4 sm:px-[5vw] md:px-[4vw] lg:px-[5vw] py-8 lg:py-11 flex flex-col gap-[18px]';

export const Halves = ({ children }) => <div className="grid md:grid-cols-2">{children}</div>;
export const OrangeHalf = ({ children, className = '' }) => (
  <section className={`on-orange bg-[#FF6500] text-[#0B192C] ${HALF} ${className}`}>{children}</section>
);
export const NavyHalf = ({ children, className = '' }) => (
  <section className={`bg-[linear-gradient(#12294a,#1E3E62_70%)] text-white ${HALF} ${className}`}>{children}</section>
);

export const PageHead = ({ title, children }) => (
  <header className={`${SIDES} pt-6 pb-8 flex flex-wrap items-end gap-x-14 gap-y-3.5`}>
    <h1 className={`${H1} grow-[2] basis-[460px]`}>{title}</h1>
    <div className="grow basis-[300px] text-[#c6d2e2]">{children}</div>
  </header>
);

export const Field = ({ id, label, ...rest }) => (
  <div className="grid gap-1.5">
    <label htmlFor={id} className="font-semibold">{label}</label>
    <input id={id} className={FIELD} {...rest} />
  </div>
);

export const Chips = ({ label, names, chosen, onChoose }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2.5">
    {names.map((name) => (
      <button
        key={name}
        type="button"
        aria-pressed={name === chosen}
        onClick={() => onChoose(name)}
        className={`border-2 border-[#FF6500] rounded-full px-5 py-2.5 font-semibold cursor-pointer ${
          name === chosen ? 'bg-[#FF6500] text-[#0B192C]' : 'hover:bg-[#1E3E62]'}`}
      >
        {name}
      </button>
    ))}
  </div>
);

// value: 0 to 1. The average film gets 0.5.
export const SimilarityBar = ({ label, value, onOrange }) => {
  const percent = Math.round(value * 100);
  return (
    <div>
      <div className={`flex justify-between gap-3 ${onOrange ? 'font-medium' : ''}`}><span>{label}</span><b>{percent}%</b></div>
      <div className={`relative h-2.5 mt-1.5 rounded-full ${onOrange ? 'bg-white' : 'bg-[#d5dfeb]'}`}>
        <div className={`h-2.5 rounded-full ${onOrange ? 'bg-[#0B192C]' : 'bg-[#FF6500]'}`} style={{ width: `${percent}%` }} />
        <span className="absolute left-1/2 -top-1 w-0.5 h-[18px] bg-[#0B192C]" />
      </div>
      <p className={`text-sm mt-1.5 ${onOrange ? 'font-medium' : ''}`}>The line marks 50%, an average film.</p>
    </div>
  );
};

export const NeedsLogin = ({ title, children }) => (
  <>
    <PageHead title={title}>{children}</PageHead>
    <div className={`${SIDES} pb-16 flex flex-wrap gap-3`}>
      <Link to="/login" className={ORANGE_BUTTON}>Log in</Link>
      <Link to="/signup" className={LIGHT_BUTTON}>Sign up</Link>
    </div>
  </>
);
