const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String  },
  username: { type: String, required: true },
  password: { type: String }, // people who signed up with Google don't have one
  googleId: { type: String, unique: true, sparse: true }, // Google's own number for this person. It never changes.
  email: { type: String }, // from Google. Only for contact: an address can change hands, so never use it to find an account.
  ratings: [{
    movie_id: { type: mongoose.Schema.Types.ObjectId, ref: "Movie" },
    movie_title: { type: String},
    rating: { type: Number, min: 1, max: 10, required: true}
  }],
  vector: { type: [Number] ,required:false},
  cluster_name: { type: String }
});

module.exports = mongoose.model("User", userSchema);