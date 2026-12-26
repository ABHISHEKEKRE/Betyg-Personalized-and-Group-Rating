import React from 'react'
import { Helmet } from 'react-helmet';

function Genres() {
    return (
      <div className="text-center p-10">
        <Helmet>
        <title>Movie Genres | Betyg</title>
      </Helmet>
        <h2 className="text-3xl font-bold">Genres</h2>
        <p className="text-gray-400 mt-2">Browse movies by genre</p>
      </div>
    );
  }
  
  export default Genres;
  