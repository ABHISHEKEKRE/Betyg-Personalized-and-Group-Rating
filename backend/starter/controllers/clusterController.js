const mongoose = require("mongoose");
const User = require("./../../models/userModel");
const Movie = require("./../../models/movieModel");
const Cluster = require("./../../models/clusterModel");
const axios = require('axios');
const popularMovies = require('./../utils/popularMovies');

exports.clusterMovie = async (req, res) => {
  try {
    const userId = req.user.id; // From authentication middleware
    if (!userId) {
      return res.status(400).json({ error: 'User or cluster name not found' });
    }
    const user = await User.findById(userId).select('cluster_name');
    // Find the cluster where the user belongs
    const cluster = await Cluster.findOne({ cluster_name: user.cluster_name }).select('avg_ratings');
    if (!cluster) {
      // Not clustered yet: show popular films until the next clustering run
      const popular = await popularMovies(15);
      return res.status(200).json({ movies: popular.map(({ title, year }) => ({ title, year })) });
    }
    // Best rated first; on a tie, the film with more ratings
    const bestRated = [...cluster.avg_ratings].sort(
      (a, b) => b.avg_rating - a.avg_rating || b.rating_count - a.rating_count
    );
    const movies = await Promise.all(
      bestRated.slice(0, 15).map(async (rating) => {
        const movieDetail = await Movie.findById(rating.movie_id);
        return {
          title: movieDetail?.title || 'Unknown Title', // Fallback if movie not found
          year: movieDetail?.year || null, // Fallback if year not found
        };
      })
    );

    res.status(200).json({ movies });
  } catch (error) {
    console.error('Error fetching cluster movies:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// Function to compute cosine similarity
function cosineSimilarity(vecA, vecB) {
  const dotProduct = vecA.reduce((sum, val, i) => sum + val * vecB[i], 0);
  const magnitudeA = Math.sqrt(vecA.reduce((sum, val) => sum + val * val, 0));
  const magnitudeB = Math.sqrt(vecB.reduce((sum, val) => sum + val * val, 0));

  return dotProduct / (magnitudeA * magnitudeB);
}
function cosineDistance(vecA, vecB) {
  return 1 - cosineSimilarity(vecA, vecB);
}

// Convert similarity to distance
function customDistance(a, b) {
  if (!a || !b) {
      console.error("Invalid data points in distance function:", a, b);
      return Infinity;
  }
  return Math.sqrt(a.reduce((sum, val, i) => sum + (val - b[i]) ** 2, 0));
}

async function updateUserEmbeddings() {
  // Load every film's vector once. Looking films up one rating at a time takes far too long with many users.
  const movies = await Movie.find({ 'vector.0': { $exists: true } }).select('vector').lean();
  const vectors = new Map(movies.map((movie) => [movie._id.toString(), movie.vector]));
  const users = await User.find({ 'ratings.0': { $exists: true } }).select('ratings').lean();

  const updates = [];
  for (const user of users) {
    const rated = user.ratings.filter((r) => r.movie_id && vectors.has(r.movie_id.toString()));
    if (!rated.length) continue;
    const totalWeight = rated.reduce((sum, r) => sum + r.rating, 0);
    const vector = new Array(vectors.get(rated[0].movie_id.toString()).length).fill(0);
    for (const r of rated) {
      vectors.get(r.movie_id.toString()).forEach((value, i) => { vector[i] += value * r.rating; });
    }
    updates.push({
      updateOne: { filter: { _id: user._id }, update: { $set: { vector: vector.map((value) => value / totalWeight) } } }
    });
  }
  await inBatches(User, updates);
  console.log(`📌 User embeddings updated: ${updates.length}`);
}

async function inBatches(Model, updates) {
  for (let start = 0; start < updates.length; start += 100) {
    await Model.bulkWrite(updates.slice(start, start + 100));
  }
}

async function updateClusterRatings() {
  try {
    const users = await User.find({ cluster_name: { $exists: true, $nin: ['Noise', null] } })
      .select('username cluster_name ratings').lean();
    const movies = await Movie.find().select('title').lean();
    const titles = new Map(movies.map((movie) => [movie._id.toString(), movie.title]));

    const byCluster = new Map();
    for (const user of users) {
      if (!byCluster.has(user.cluster_name)) byCluster.set(user.cluster_name, []);
      byCluster.get(user.cluster_name).push(user);
    }

    const movieClusterRatings = new Map(); // movie id -> its average in each cluster
    for (const [clusterName, clusterUsers] of byCluster) {
      const movieRatings = new Map();
      for (const user of clusterUsers) {
        for (const rating of user.ratings) {
          const id = rating.movie_id?.toString();
          if (!titles.has(id)) continue;
          if (!movieRatings.has(id)) movieRatings.set(id, { sum: 0, count: 0 });
          movieRatings.get(id).sum += rating.rating;
          movieRatings.get(id).count += 1;
        }
      }

      const cluster = await Cluster.findOneAndUpdate(
        { cluster_name: clusterName },
        {
          $set: {
            users: clusterUsers.map((user) => ({ user_id: user._id, username: user.username || 'Unknown' })),
            avg_ratings: [...movieRatings].map(([id, { sum, count }]) => ({
              movie_id: new mongoose.Types.ObjectId(id),
              movie_name: titles.get(id),
              sum_ratings: sum,
              rating_count: count,
              avg_rating: sum / count
            }))
          }
        },
        { upsert: true, new: true }
      );
      for (const [id, { sum, count }] of movieRatings) {
        if (!movieClusterRatings.has(id)) movieClusterRatings.set(id, []);
        movieClusterRatings.get(id).push({ cluster_id: cluster._id, avg_crating: sum / count });
      }
      console.log(`✅ Updated ratings for ${clusterName}: ${clusterUsers.length} users, ${movieRatings.size} films`);
    }

    await inBatches(Movie, [...movieClusterRatings].map(([id, ratings]) => ({
      updateOne: { filter: { _id: id }, update: { $set: { cluster_ratings: ratings } } }
    })));
  } catch (error) {
    console.error("❌ Error in updateClusterRatings:", error);
    throw error;
  }
}

async function checkAndRemoveIndexes() {
  console.log("📌 Checking indexes on Cluster collection...");
  try {
    const indexes = await Cluster.collection.getIndexes();
    console.log("Current indexes:", JSON.stringify(indexes, null, 2));
  
    if (indexes["users.user_id_1"]) {
      console.log("📌 Removing users.user_id_1 index...");
      await Cluster.collection.dropIndex("users.user_id_1");
      console.log("✅ Index users.user_id_1 removed");
    } else {
      console.log("✅ No users.user_id_1 index found");
    }
  } catch (error) {
    console.error("❌ Error checking/removing indexes:", error);
  }
}

async function performHDBSCAN() {
  try {
    console.log("🔄 Starting HDBSCAN clustering process...");
    await checkAndRemoveIndexes();
    
    // Step 1: Update embeddings
    console.log("📌 Updating user embeddings...");
    await updateUserEmbeddings();
    
    // Step 2: Fetch users with embeddings
    console.log("📌 Fetching users with vector data...");
    const users = await User.find({ vector: { $exists: true, $ne: [] } }).select('vector').lean();
    console.log(`📊 Found ${users.length} users with valid vectors.`);
    
    if (users.length < 3) {
      console.log("⚠️ Not enough users with vectors for meaningful clustering.");
      return { error: "Not enough users for meaningful clustering" };
    }
    
    const userVectors = users.map(user => user.vector);
    console.log(`✅ Extracted ${userVectors.length} user vectors for clustering.`);
    let bestClusters = [], bestNoise = [];
    let bestEpsilon = null, minPts = null, bestClusterCount = 0, oneGroup = false; // Initialize missing variables
   
    
    try {
      // The Python server answers with the labels directly. Training can take minutes,
      // and fetch gives up after 5, so use axios with its own limit.
      const response = await axios.post(
        `http://${process.env.CLUSTERSERVER}:8000/cluster`,
        { vectors: userVectors },
        { timeout: 20 * 60 * 1000, maxBodyLength: Infinity, maxContentLength: Infinity }
      );
      const taskResult = response.data;
      if (taskResult.error) throw new Error(taskResult.error);

            // Ensure returned values are valid
            if (!taskResult.labels || !Array.isArray(taskResult.labels) || taskResult.labels.length !== users.length) {
                throw new Error(`❌ Invalid cluster labels received: Expected ${users.length}, got ${taskResult.labels?.length || 0}`);
            }
       
            bestClusters = Array.isArray(taskResult.labels) ? taskResult.labels : [];
            bestNoise = bestClusters.filter(c => c === -1);
            bestEpsilon = taskResult.epsilon || "N/A";
            minPts = taskResult.minPts || "N/A";
            oneGroup = Boolean(taskResult.one_group);
            bestClusterCount = new Set(bestClusters.filter(c => c !== -1)).size;
  } catch (error) {
      // Stop here, so that a failed run doesn't look like a successful one
      console.error("Error fetching clusters:", error);
      return { error: `Clustering failed: ${error.message}` };
  } 
  const bulkUserOps = [];
  console.log(`📌 Users count: ${users.length}, Cluster labels count: ${bestClusters.length}`);

  for (const [index, user] of users.entries()) {
      if (!user || !user._id) {
          console.error("⚠️ Skipping invalid user at index:", index, user);
          continue;
      }
      
      const clusterIndex = bestClusters[index];
      if (clusterIndex === undefined) {
          console.error("⚠️ Skipping user with undefined cluster index:", user._id);
          continue;
      }
      
      if (clusterIndex === -1) {
          // Noise point handling
          bulkUserOps.push({
              updateOne: {
                  filter: { _id: user._id },
                  update: {
                      $set: {
                          cluster_name: "Noise",
                          cluster_id: -1
                      }
                  }
              }
          });
          continue;
      }

      // Create unique cluster name
      const clusterName = `Cluster_${clusterIndex}`;

      // Update user with cluster information
      bulkUserOps.push({
          updateOne: {
              filter: { _id: user._id },
              update: {
                  $set: {
                      cluster_name: clusterName,
                      // cluster_id: clusterIndex // remove it as the user schema doesbt have cluster_id
                  }
              }
          }
      });
  }

  // Execute bulk writes
  try {
      if (bulkUserOps.length > 0) {
          await User.bulkWrite(bulkUserOps);
      }
      console.log("✅ Bulk user updates completed");
  } catch (error) {
      console.error("❌ Bulk update error:", error);
      return { error: "Bulk update failed" };
  }

  // Step 4: Update cluster ratings
  console.log("📌 Updating cluster ratings...");
  await updateClusterRatings();

  console.log("✅ Clustering process completed successfully!");
  return {
      clusters: bestClusterCount,
      noisePoints: bestNoise.length,
      totalUsers: users.length,
      ...(oneGroup && { note: 'HDBSCAN found no separate taste groups, so everyone is in one group' })
  };

} catch (error) {
  console.error("❌ HDBSCAN clustering error:", error);
  return { error: error.message || "Unknown error occurred" };
}
}

// const CLUSTER_INTERVAL = 30 * 60 * 1000; // 30 minutes in milliseconds

// // Function to run HDBSCAN clustering every 30 minutes
// const startClusteringScheduler = () => {
//   console.log("⏳ Clustering scheduler started. Running every 30 minutes...");

//   setInterval(async () => {
//     console.log("🔄 Running DBSCAN clustering...");
//     await performHDBSCAN();
//     console.log("✅ Clustering complete at", new Date().toLocaleTimeString());
//   }, CLUSTER_INTERVAL);
// };

// // Use polling instead of change streams
// const setupPollingWatcher = () => {
//   console.log("👀 Setting up polling watcher for User collection...");
//   let lastKnownState = {};
  
//   // Store initial state
//   User.find({}).lean().then(users => {
//     users.forEach(user => {
//       lastKnownState[user._id] = user.updatedAt || new Date();
//     });
//   });
  
//   // Check for changes every minute
//   setInterval(async () => {
//     try {
//       const users = await User.find({}).lean();
//       let changes = false;
      
//       users.forEach(user => {
//         const lastUpdate = lastKnownState[user._id];
//         if (!lastUpdate || (user.updatedAt && user.updatedAt > lastUpdate)) {
//           changes = true;
//           lastKnownState[user._id] = user.updatedAt || new Date();
//         }
//       });
      
//       if (changes) {
//         console.log("📢 User data changed. Clustering will update in the next scheduled run.");
//       }
//     } catch (err) {
//       console.error("❌ Error in polling watcher:", err);
//     }
//   }, 60000); // Check every minute
// };

// // Start the clustering scheduler only when the database is connected
// if (mongoose.connection.readyState === 1) {
//   startClusteringScheduler();
//   setupPollingWatcher(); // Use polling watcher instead
// } else {
//   mongoose.connection.once("connected", () => {
//     startClusteringScheduler();
//     setupPollingWatcher(); // Use polling watcher instead
//   });
// }

exports.runHDB = async (req, res) => {
  try {
    console.log("🔄 Running clustering manually...");
    const result = await performHDBSCAN();
    if (result.error) return res.status(500).json(result);
    res.json({ message: "Clustering executed", result });
  } catch (error) {
    console.error("❌ Clustering error:", error);
     res.status(500).json({ error: "Clustering failed" });
  }
}

// module.exports = { performHDBSCAN };