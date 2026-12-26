import React from 'react';

function Footer() {
  return (
    <footer className="bg-[#0B192C] text-[#c6d2e2] text-[15px] px-4 sm:px-[5vw] py-9 border-t border-[#1E3E62] flex flex-wrap gap-x-10 gap-y-3">
      <span>© {new Date().getFullYear()} Betyg, made in Bangalore</span>
      <span>Powered by THE SYNDICATE</span>
      <a href="mailto:betygmovies@gmail.com" className="underline hover:text-white">betygmovies@gmail.com</a>
      <span className="lg:ml-auto">Not affiliated with Letterboxd</span>
    </footer>
  );
}

export default Footer;
