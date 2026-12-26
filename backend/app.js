const express = require('express');
const path = require('path');
require('dotenv').config();
const bodyparser = require('body-parser');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const omdbApi = require('./starter/utils/omdb');
const authController = require('./starter/controllers/authController');
const googleController = require('./starter/controllers/googleController');
const ratingsController = require('./starter/controllers/ratingsController');
const clusterController = require('./starter/controllers/clusterController');
const recommendController = require('./starter/controllers/recommendController');
const tmdbApi = require('./starter/utils/tmdb');
const groupController = require('./starter/controllers/groupController');
const importController = require('./starter/controllers/importController');

const app = express();

// app.use(
//     session({
//         secret:process.env.SESSIONSECRET ,
//         resave: false,
//         saveUninitialized: true
//     })
// );
app.use(express.json());
app.use(cookieParser()); 
app.use(bodyparser.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'starter', 'public')));

app.use(cors());

// Render calls this to check that the server is up
app.get('/healthz', (req, res) => res.send('ok'));

// Only exists where CLUSTERSERVER is set, i.e. on the computer that runs the Python server.
// Leave CLUSTERSERVER unset on the live site.
if (process.env.CLUSTERSERVER) {
    app.get("/run-clustering", clusterController.runHDB);
}


app.post('/api/login', authController.login);
app.post('/api/signup', authController.signup);
app.get('/api/auth/google', googleController.settings);
app.post('/api/auth/google', googleController.login);
app.post('/api/auth/google/signup', googleController.signup);
app.post('/api/auth/google/link', authController.protect, googleController.link);
app.post('/api/logout', authController.logout);
app.get('/api/me', authController.protect, authController.me);
app.get('/api/user/search', omdbApi.checkSearchedMovie);
app.get('/api/user/ratings/count', authController.protect, ratingsController.countRating);
app.get('/api/user/cluster-movies', authController.protect, clusterController.clusterMovie);
app.get('/api/userRatings', authController.protect, ratingsController.getUserRatings);
app.post('/api/rating/user/:movieID', authController.protect, ratingsController.ratings);
app.post('/api/rating/predict', authController.protect, ratingsController.getPredictedRating);
app.get('/api/collab-recommendation', authController.protect, recommendController.collab);
app.get('/api/content-recommendation', authController.protect, recommendController.content);

app.get('/api/import/letterboxd', authController.protect, importController.status);
app.post('/api/import/letterboxd', authController.protect, express.raw({ type: () => true, limit: '20mb' }),
    importController.upload, importController.tooBig);
app.post('/api/import/letterboxd/retry', authController.protect, importController.retry);

app.get('/api/user/search/user', groupController.searchUsers);
app.post('/api/group', authController.protect, groupController.createOrUpdateGroup);
app.get('/api/myGroup', authController.protect, groupController.getUserGroups);

app.get('/api/tmdb/search/:movieName', tmdbApi.searchMovies);
app.get('/api/tmdb/detail/:movieId', tmdbApi.getMovieDetails);

app.get('/api/tmdb/random', tmdbApi.getRandomMovies);
app.get('/api/tmdb/category/:category', tmdbApi.getMovies);

app.post('/ext-get-rating', ratingsController.getExtensionRating);
//my change
app.get('/api/group-recommendation/:groupId', authController.protect, recommendController.getGroupRecommendation);
app.post('/api/group/:groupId/films', authController.protect, recommendController.getGroupFilms);

module.exports = app;
