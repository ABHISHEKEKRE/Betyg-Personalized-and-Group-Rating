const mongoose = require('mongoose');


const clusterSchema = new mongoose.Schema({
  cluster_name: { type: String, required: true, unique: true },
  users: [{
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    username:{type:String, required:true} //username added later
  }],
  
  avg_ratings: [{
    movie_id: { type: mongoose.Schema.Types.ObjectId, ref: "Movie", index: true },
    movie_name:{type:String, required:true}, //movie name added
    sum_ratings: { type: Number, default: 0 },  // Track sum of all ratings
    rating_count: { type: Number, default: 0 }, // Track count of ratings
    avg_rating: { 
      type: Number, 
      default: 0, 
      min: 0, 
      max: 10 
    } // Computed as sum_ratings / rating_count
  }]
});

module.exports = mongoose.model("Cluster", clusterSchema);