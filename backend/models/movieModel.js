const mongoose = require('mongoose');

const movieSchema = new mongoose.Schema({
  title: { type: String, required: true },
  year: { type: Number, required: true },
  rated: { type: String },
  runtime: { type: String },
  genre: [{ type: String }],
  director: { type: String },
  plot: { type: String },
  actors: { type: String },
  imdbRating: { type: Number, min: 0, max: 10,default:null },
  metascore: { type: Number },
  vector: { type: [Number], required: true },

  // These tell films with the same title apart. Films added before 2026-12-26 don't have them yet.
  imdbId: { type: String },
  tmdbId: { type: Number, index: true },
  aliases: { type: [String], default: undefined, index: true }, // Letterboxd's own links to this film

  personal_ratings: [{
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    prating: { type: Number, required: true, min: 0, max: 10 }
  }],

  cluster_ratings: [{
    cluster_id: { type: mongoose.Schema.Types.ObjectId, ref: "Cluster", index: true },
    avg_crating: { type: Number, required: true, min: 0, max: 10 }
  }]
});

// Two films can share a title, such as Dune (1984) and Dune (2021), and now and then a year too
movieSchema.index({ title: 1, year: 1, imdbId: 1 }, { unique: true });

module.exports = mongoose.model("Movie", movieSchema);