const cors = require('cors');
const express = require('express');
const Movie = require('./../../models/movieModel');
require('dotenv').config();
const app = express();
app.use(cors()); // Allows requests from different origins
app.use(express.json()); // Parse JSON request body

exports.checkSearchedMovie = async (req, res) => {
    
     // ✅ ADD THIS CHECK AT THE VERY TOP
    if (!req.query.query) {
        return res.status(400).json({ error: 'query is required' });
    }

    try {
    const query = req.query.query;
    const searchedMovieOmdb = await fetch(`https://www.omdbapi.com/?i=tt3896198&apikey=${process.env.OMDBAPI}&t=${encodeURIComponent(query)}`);
    const searchedMovie = await searchedMovieOmdb.json();
    // console.log(searchedMovie.Title);

    let movie = await Movie.findOne({ title: searchedMovie.Title });

    // If movie is not found, fetch from OMDB API and save it
    if (!movie) {
      console.log("Movie Title not in DB: "+searchedMovie.Title);
      // const apiResponse = await fetch(`https://www.omdbapi.com/?apikey=...&t=${searchedMovie.Title}`);
      // const movieData = await apiResponse.json();

      // if (movieData.Response === "False") {
      //   return res.status(404).send("Movie not found in OMDB");
      // }
      // if (!movieData || !movieData.Title) {
      //   console.error(`Movie data is missing or invalid for: ${movieData}`);
      //   return;
      // }
      
      // Save movie to database
      // movie = new Movie({
      //   title: movieData.Title,
      //   year: parseInt(movieData.Year),
      //   rated: movieData.Rated,
      //   runtime: movieData.Runtime,
      //   genre: movieData.Genre.split(", "),
      //   director: movieData.Director,
      //   plot: movieData.Plot,
      //   actors: movieData.Actors,
      //   imdbRating: movieData.imdbRating !== "N/A" ? parseFloat(movieData.imdbRating) : 0,
      //   metascore: movieData.Metascore === "N/A" ? 0 : Number(movieData.Metascore), 
      //   personal_ratings: [],
      //   cluster_ratings: [],
      //   vector: []
      // });
     
      // await movie.save();
      // console.log("Movie saved:", movie);

    }else{
        console.log("Movie is in db: ", searchedMovie.Title);
    }
    res.json(searchedMovie);
    } catch (error) {
      console.error('OMDb search failed:', error.message);
      res.status(502).json({ error: 'OMDb search failed' });
    }
    
}