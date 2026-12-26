import React from 'react';
import { Link } from 'react-router-dom';

// path: from TMDB. Without one, the title stands in for the poster.
export const Poster = ({ path, title, className = 'w-full', width = 500, alt = '' }) => {
  const shape = `block aspect-[2/3] object-cover rounded-md ${className}`;
  if (path) return <img src={`https://image.tmdb.org/t/p/w${width}${path}`} alt={alt} className={shape} />;
  return (
    <span className={`${shape} !grid place-items-center overflow-hidden bg-[#37506e] text-white text-center text-[13px] font-medium leading-tight p-1`}>
      {width > 200 ? title : ''}
    </span>
  );
};

// Orange is a rating we expect. White is a rating someone really gave.
export const Badge = ({ given, children }) => (
  <span className={`absolute -right-1.5 -top-3 rounded-xl px-2 py-1 sm:px-[11px] sm:py-1.5 font-extrabold text-lg sm:text-2xl leading-none text-[#0B192C] ${given ? 'bg-white' : 'bg-[#FF6500]'}`}>
    {children}
  </span>
);

// One film in a grid. film: { title, year, poster_path, movieId }, where movieId is TMDB's.
export const FilmTile = ({ film, badge, given, showTitle, children }) => {
  const card = (
    <>
      <span className="relative block">
        <Poster path={film.poster_path} title={film.title} alt={showTitle ? '' : film.title} />
        {badge && <Badge given={given}>{badge}</Badge>}
      </span>
      {showTitle && <b className="block mt-2.5 font-semibold leading-tight">{film.title}</b>}
      {children}
    </>
  );
  return (
    <li className="min-w-0">
      {film.movieId ? <Link to={`/movie-detail/${film.movieId}`} className="block hover:opacity-85">{card}</Link> : card}
    </li>
  );
};
