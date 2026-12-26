import React, { useState, useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import api from './../utils/api';

const PAGES = [
  ['/import', 'Import'],
  ['/groups', 'Groups'],
  ['/recommendations', 'Recommendations'],
  ['/top-rated', 'Your ratings'],
  ['/search', 'Search']
];
const pageStyle = ({ isActive }) => `py-2 hover:text-[#FF6500] ${isActive ? 'text-[#FF6500]' : ''}`;
const BUTTON = 'bg-white text-[#0B192C] hover:bg-[#dbe6f3] font-semibold rounded-full px-5 py-2.5';

function Navbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [user, setUser] = useState(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const me = async () => {
      if (!localStorage.getItem('token')) {
        setUser(null);
        return;
      }
      try {
        const response = await api.get(`/api/me`);
        if(response.data.data.me){
          setUser(response.data.data.me.name);
        }
      } catch (error) {
        console.error('Error fetching the user:', error);
        setUser(null);
      }
    };
    me();
    setIsMenuOpen(false);
  }, [pathname]); // Check again after moving to another page, such as after logging in or out

  const account = user
    ? <Link to="/logout" className={BUTTON}>Log out</Link>
    : <Link to="/login" className={BUTTON}>Log in</Link>;

  return (
    <nav aria-label="Main" className="bg-[#0B192C] text-white font-medium px-4 sm:px-[5vw] py-4">
      <div className="flex items-center gap-6">
        <Link to="/" className="text-2xl text-[#FF6500] rubik-mono-one-regular">Betyg</Link>
        <div className="hidden lg:flex items-center gap-6 ml-auto">
          {PAGES.map(([to, name]) => <NavLink key={to} to={to} className={pageStyle}>{name}</NavLink>)}
        </div>
        <div className="ml-auto lg:ml-0">{account}</div>
        <button
          type="button"
          className="lg:hidden p-2 -mr-2 cursor-pointer"
          aria-label="Menu"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen(!isMenuOpen)}
        >
          <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={isMenuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 6h16M4 12h16M4 18h16'} />
          </svg>
        </button>
      </div>
      {isMenuOpen && (
        <div className="lg:hidden flex flex-col pt-3">
          {PAGES.map(([to, name]) => <NavLink key={to} to={to} className={pageStyle}>{name}</NavLink>)}
        </div>
      )}
    </nav>
  );
}

export default Navbar;
