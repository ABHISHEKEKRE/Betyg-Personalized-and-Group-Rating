const User = require("./../../models/userModel");
const Movie = require("./../../models/movieModel");
const Cluster = require("./../../models/clusterModel");
require('dotenv').config();

// Load the text model once and reuse it. Loading it for every film uses more memory each time.
let embedderPromise;
function getEmbedder() {
    if (!embedderPromise) {
        embedderPromise = import("@xenova/transformers")
            .then(({ pipeline }) => pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2"))
            .catch((error) => {
                embedderPromise = undefined; // allow a retry after a failed download
                throw error;
            });
    }
    return embedderPromise;
}

async function getMovieEmbedding(text) {
    const embedder = await getEmbedder();
    const result = await embedder(text, { pooling: "mean", normalize: true });

    if (!result || !result.data) {
        console.error("❌ Embedding creation failed: result is null or undefined");
        return null;
    }

    console.log("✅ Embedding created successfully:", result.data.length);
    return result.data; 
}

async function createMovieEmbedding(movieData) {
    const safeValue = (value) => (value && value !== 'N/A' ? String(value) : '');
    const genreString = Array.isArray(movieData.genre) ? movieData.genre.join(" ") : '';
    const textFeatures = `${safeValue(movieData.title)} ${genreString} ${safeValue(movieData.director)} ${safeValue(movieData.actors)} ${safeValue(movieData.plot)}`;
  
    let textVector;
    try {
      textVector = await getMovieEmbedding(textFeatures);
      if (!textVector || textVector.length !== 384) {
        throw new Error(`Embedding vector size mismatch: expected 384, got ${textVector ? textVector.length : 'null'}`);
      }
    } catch (error) {
      console.error("Error generating text embedding:", error);
      return null;
    }
  
    const yearBaseline = 1900;
    const yearNormalized = Number.isFinite(movieData.year) ? (movieData.year - yearBaseline) / (2025 - yearBaseline) : 0;
  
    let runtimeMinutes = 0;
    if (movieData.runtime && typeof movieData.runtime === 'string' && movieData.runtime !== 'N/A') {
      const match = movieData.runtime.match(/\d+/);
      runtimeMinutes = match ? parseInt(match[0]) : 0;
    }
    const runtimeNormalized = runtimeMinutes / 180;
  
    const metascoreNormalized = movieData.metascore && movieData.metascore !== 'N/A'
      ? parseFloat(movieData.metascore) / 100
      : 0;
  
    const imdbRatingNormalized = movieData.imdbRating && movieData.imdbRating !== 'N/A'
      ? parseFloat(movieData.imdbRating) / 10
      : 0.5;
  
    return [...textVector, yearNormalized, runtimeNormalized, metascoreNormalized, imdbRatingNormalized];
  }


  async function updateUserPreferenceVector(user) {
    // One query for all films. Looking them up one by one takes minutes for someone with 1,000 ratings.
    // Read the ratings again, because an import can have added some since this user was loaded.
    const { ratings } = await User.findById(user._id).select('ratings').lean();
    const movies = await Movie.find({ _id: { $in: ratings.map((r) => r.movie_id) } }).select('vector').lean();
    const vectors = new Map(movies.map((movie) => [movie._id.toString(), movie.vector]));

    let preferenceVector = null;
    let totalWeight = 0;
    for (const { movie_id, rating } of ratings) {
      const vector = vectors.get(movie_id?.toString());
      if (!vector?.length) continue;
      preferenceVector ??= new Array(vector.length).fill(0);
      vector.forEach((value, i) => { preferenceVector[i] += value * rating; });
      totalWeight += rating;
    }
    if (!preferenceVector) return;
    preferenceVector = preferenceVector.map((value) => value / totalWeight);
  
    // Written directly, because user.save() fails if something else saved this user in the meantime
    await User.updateOne({ _id: user._id }, { $set: { vector: preferenceVector } });
    user.vector = preferenceVector;
    user.unmarkModified('vector');
    console.log(`Updated preference vector for user: ${user.username}`);
  }

  async function assignClusterToUser(user) {
    if (user.ratings.length <= 2 || user.cluster_name) {
      console.log(`Skipping clustering for user ${user._id}`);
      return;
  }
    // The live site can't reach the Python server. New users get a cluster at the next clustering run.
    if (!process.env.SIMILARITYSERVER) return;
    try {
        // First, ensure all vectors are added
        const vectorsAdded = await sendAllUserVectors();
         
         if (!vectorsAdded) {
             console.log("Skipping cluster assignment due to vector addition failure");
             return;
         }
         console.log("Waiting for Pinecone to index vectors...");
         await new Promise(resolve => setTimeout(resolve, 3000));
  
        // Find similar users for the given user
           // similarity server elastic ip goes below 
        const response = await fetch(`http://${process.env.SIMILARITYSERVER}:8000/find_similar_users`, {
            method: "POST",
            headers: { "Content-Type": "application/json",
              "Accept": "application/json"  // Add this
            },
            body: JSON.stringify({
                user_id: user._id.toString(),
                user_vector: user.vector
            })
        });
  
        if (!response.ok) throw new Error("Failed to fetch FAISS results");
  
        // The Python server answers with the nearest users directly
        const taskResult = await response.json();
        if (!taskResult || !taskResult.nearest_users || taskResult.nearest_users.length === 0) {
            console.log("No similar users found");
            return;
        }

        console.log("Pinecone similar neighbors:", taskResult);

  
  
        // Fetch all users to get cluster names
        const users = await User.find({ vector: { $exists: true, $ne: [] } }).select('cluster_name').lean();
        const usersMap = Object.fromEntries(users.map(user => [user._id.toString(), user.cluster_name]));
  
        // The 3 nearest users who have a cluster. The list also holds this user, and Pinecone
        // can still hold users who are no longer in the database.
        const clusters = taskResult.nearest_users
             .map(id => usersMap[id])
             .filter(Boolean)
             .slice(0, 3);
  
         if (clusters.length > 0) {
          console.log("Clusters Before Sorting:", clusters);
             const mostCommonCluster = clusters.sort((a, b) => 
                 clusters.filter(v => v === a).length - 
                 clusters.filter(v => v === b).length
             ).pop();
             console.log("Most Common Cluster:", mostCommonCluster);
             if (mostCommonCluster) {
                 user.cluster_name = mostCommonCluster;
                 await user.save();
                 console.log(`✅ Assigned User ${user._id} to Cluster ${mostCommonCluster}`);
             }
         }
    } catch (error) {
        console.error("Error details: pinecone similarity search", {
          name: error.name,
          message: error.message,
          stack: error.stack
      });
    }
  }
  
  async function sendAllUserVectors() {
    try {
        const users = await User.find({ vector: { $exists: true, $ne: [] } }).select('vector').lean();
       
        console.log("Users found:", users.length);
        if (users.length === 0) {
          console.log("No users with vectors found");
          return false;  // Explicitly return false if no users
      }
  
        const user_ids = users.map(user => user._id.toString());
        const user_vectors = users.map(user => 
          // Convert to array of floats, ensuring precision
          user.vector.map(Number.parseFloat)
      );
        
      console.log("Payload to send:", {
        userCount: users.length,
        firstVectorLength: user_vectors[0]?.length,
        firstVectorSample: user_vectors[0]?.slice(0, 5)
    });
          // similarity server elastic ip goes below
        const response = await fetch(`http://${process.env.SIMILARITYSERVER}:8000/add_user_vectors`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user_ids, user_vectors })
        });
  
        if (!response.ok) throw new Error("Failed to add user vectors");
  
        console.log("User vectors added successfully:", await response.json());
        return true;  
      } catch (error) {
        console.error("Error in sending user vectors:", error);
        return false;
    }
  }


module.exports = { createMovieEmbedding, updateUserPreferenceVector, assignClusterToUser }