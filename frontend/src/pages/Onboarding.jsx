import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
const API_URL = import.meta.env.VITE_API_URL;
import { Helmet } from 'react-helmet';

function Onboarding() {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [ratedMovies, setRatedMovies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      setError('Please enter a movie title to search');
      return;
    }
    setLoading(true);
    try {
      const response = await axios.get(`${API_URL}/api/tmdb/search/${encodeURIComponent(searchQuery)}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      console.log(response)
      setSearchResults(response.data.results || []);
      setError('');
    } catch (err) {
      setError('Error searching movies');
      console.error('Search error:', err);
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRate = async (movieId, rating) => {
    if (rating < 1 || rating > 5) {
      setError('Rating must be between 1 and 5');
      return;
    }
    setLoading(true);
    try {
      await axios.post(
        `${API_URL}/api/ratings`,
        { movieId, rating },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      setRatedMovies([...ratedMovies, movieId]);
      setSearchResults([]);
      setSearchQuery('');
      setError('');
    } catch (err) {
      setError('Error submitting rating');
      console.error('Rating error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ratedMovies.length >= 3) {
      navigate('/');
    }
  }, [ratedMovies, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-900 text-white p-4">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h2 className="text-2xl text-[#FF6500] font-bold text-gray-800 text-center mb-6">
          Welcome! Rate 3 Movies
        </h2>
        {error && <p className="text-red-500 text-center mb-4">{error}</p>}
        {loading && <p className="text-gray-600 text-center">Loading...</p>}
        <p className="text-center mb-4">You’ve rated {ratedMovies.length} of 3 movies.</p>
        <div className="space-y-4">
          <div className="flex space-x-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for a movie..."
              className="p-2 border border-gray-300 rounded-md w-full text-black focus:ring-blue-500 focus:border-blue-500"
            />
            <button
              onClick={handleSearch}
              className="bg-blue-600 text-white p-2 rounded-md hover:bg-blue-700"
              disabled={loading}
            >
              {loading ? 'Searching...' : 'Search'}
            </button>
          </div>
          {searchResults.length > 0 && (
            <ul className="mt-4 space-y-2">
              {searchResults.map((movie) => (
                <li key={movie.id} className="bg-gray-100 p-2 rounded-md flex justify-between items-center">
                  <span className="text-gray-800">{movie.title}</span>
                  <div>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      placeholder="Rate (1-5)"
                      className="p-1 border border-gray-300 rounded-md w-16 text-black focus:ring-blue-500 focus:border-blue-500"
                      onChange={(e) => handleRate(movie.id, parseInt(e.target.value) || 0)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {ratedMovies.length >= 3 && (
          <p className="text-green-500 text-center mt-4">Redirecting to homepage...</p>
        )}
      </div>
    </div>
  );
}

export default Onboarding;