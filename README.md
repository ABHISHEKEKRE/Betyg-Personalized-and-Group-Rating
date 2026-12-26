# Movie site on your own PC, with your real Atlas and Pinecone

All the code runs on your computer: the frontend, the backend and the clustering server.
The data is your real data. Signups, ratings and clusters are saved to Atlas, and user vectors to Pinecone.

## 1. Install these first

- **Node 22**: https://nodejs.org/en/download
- **Python 3.12, 64-bit**: https://www.python.org/downloads/

## 2. Set it up (once)

1. Unzip to a short path such as `C:\movie-site-local`. Long paths can break the TensorFlow install on Windows.
2. Open a terminal in that folder: type `cmd` in the File Explorer address bar and press Enter.
3. Run:

       node setup.js

   This downloads a lot, because TensorFlow is large. Wait for "Setup finished".
4. Open `backend/.env` in Notepad and fill in:
   - `MONGO_URI`: copy it from your old backend `.env`, including the database name.
   - `PINECONE_API_KEY`: from https://app.pinecone.io
   - `TMDB_API_KEY`: your TMDB key or read access token. The home page and search need it.
   - `OMDBAPI`: your OMDb key, or a free one from https://www.omdbapi.com/apikey.aspx. You need it to rate a movie that
     isn't in your database yet.
5. In Atlas (https://cloud.mongodb.com), resume the cluster if it is paused, and add your IP under Network Access.

### Updating from an earlier zip

Stop the site, unzip over your existing folder and choose to replace the files. Your `backend/.env` stays. Then run
`node setup.js` again, unless your folder already has the Betyg frontend: this version needs no new packages.
Start the site again, and reload the page in your browser with Ctrl+F5.

### Google login (once)

Google only shows its login on addresses you listed:

1. Open https://console.cloud.google.com/auth/clients and click your client ID.
2. Under **Authorized JavaScript origins**, add `http://localhost` and `http://localhost:5173`. When the site is online, add
   its address too, such as `https://betyg.example.com`.
3. Save. Google can take a few minutes, sometimes longer, to use the change.

Open the site as http://localhost:5173, not http://127.0.0.1:5173. If Google says that access is blocked, open **Audience** in the
same place. Add your address under Test users, or publish the app.

The client ID is already in the code and isn't a secret. The site doesn't need the client secret, so don't put it anywhere.
For another client ID, add `GOOGLE_CLIENT_ID=...` to `backend/.env`.

## 3. Check the connections

    node backend/check.js

This only reads, and changes nothing. If your Atlas database is empty, it also looks for your data under other database
names on the same cluster. Fix any PROBLEM line before you go on.

## 4. Start it

    node start.js

Wait for "The site is ready". If `movie-users-index` is missing from Pinecone, this creates it.
Keep the window open while you use the site. Press Ctrl+C to stop everything.

## 5. Test it

| # | Do this | You should see | What changes |
|---|---|---|---|
| 1 | Open http://localhost:5173 | Rows of Popular, Upcoming and Top Rated movies | Nothing |
| 2 | Click Log in, then Sign up, and make a test account. You're logged in right away. | A page asking you to rate three films | A new user in Atlas |
| 3 | Choose a rating for three films | They fill the three places on the right. Then "See what you'd like" opens your recommendations | Movies, ratings and vectors in Atlas. After the third, all user vectors in Pinecone. |
| 4 | Open http://localhost:7001/run-clustering and wait. It can take a few minutes. | `"message":"Clustering executed"` with the number of clusters and users | Every user's cluster and vector, the clusters, and the movies' cluster ratings in Atlas |
| 5 | In Atlas, click Browse Collections and open `users`. Find your test account. | Your ratings, a `vector` and a `cluster_name` | Nothing |
| 6 | In Pinecone, open `movie-users-index` | A record count of at least your number of users with ratings | Nothing |

- With an empty database, "Picked for You" stays almost empty and step 4 says "Not enough users". Both need more people's ratings.
- Step 4 replaces the clusters that are there now. It doesn't touch accounts or the ratings people gave.
- With fewer than 50 users, step 4 can answer "Failed to find a good clustering" or "Not enough users". Your existing clusters are
  then left as they are.
- With 50 or more users and no separate groups to find, everyone goes into one group and the answer has a `note` that says so.
- Pinecone is only updated when a user without a cluster rates their third or a later movie. Clustering doesn't use Pinecone.

## How your personalized rating works

    your rating = film average + how strict you are + your taste

- For each film you rated, the site takes the gap between your rating and that film's average. A new film gets a share of
  each gap, and more from films that are similar to it. Your film vectors decide which films are similar.
- The film average starts from the IMDb rating, which counts as 16 ratings, and moves towards your users' ratings as they
  come in. So this works from the first user, and doesn't need clustering or the MovieLens import.
- A small adjustment on top looks at whether you prefer films with a high or a low IMDb rating.
- It appears once someone has rated 3 films. For a film they already rated, the page shows their own rating instead.
- Opening the page of a film that isn't in the database uses one or two OMDb lookups, but doesn't add the film.
- Films with the same title but another year, such as the 1984 and 2021 Dune, are separate films with separate ratings.

The code is in `backend/starter/utils/predictRating.js`, with the settings at the top.

## How "Picked for You" works

Every film you haven't rated gets four scores, which are added up. The highest ten are shown.

- **Taste mix**: films liked by people who like what you like. This counts the most.
- **Popular boost**: films that most people like. It is strong while you have few ratings and gone at 30.
- **Gap vector**: films similar to the ones you liked more than expected.
- **Expected rating**: your personalized rating from above. It leads while the site has few ratings, because the taste mix
  needs other people to learn from. At 1,000 ratings by others the two count equally, and after that the taste mix takes over.

It only picks from films that are in the database, so with one user who rated everything there is nothing to pick. New ratings
by other people can take a minute to show up; your own count right away. The code is in `backend/starter/utils/recommend.js`.

Clustering is no longer needed for ratings or picks. Only the "Your Cluster" row on the home page still uses it.

**Similar to films you liked** was called "Content-Based Recommendations". It shows the films closest to the ones you rate
highly. It now takes the average film away before it compares, as the group page does. Before, nearly every film scored about
90%, and the order said little. The film page uses the same number: 50% is an average film.

## How group recommendations work

- For every film, the site predicts each member's rating. The **group score** is the average.
- A film moves down if some members would probably dislike it, and up a little if it's similar to what the group likes.
- **Similarity** compares a film with the films the group rates highly. An average film gets 50%. The old number left out
  that comparison, so nearly every film got about 90%.
- "Will probably like it" counts the members with a predicted rating of 7 or more.
- A film is left out once half the group has rated it. Until then, the members who rated it count with their own rating.
- **Everyone in a group sees each other's real ratings there.** A seat says "gave 9.0" for a real rating and "gives 8.5" for a
  predicted one.
- **Film search**: any film shows the same numbers for your group, also one that isn't in the database yet. Choosing such a
  film uses one or two OMDb lookups, and doesn't add it.
- **Genres**: the best ten are picked within the genre you choose. Romcom means tagged both Romance and Comedy. The tags come
  from OMDb, which gives a film at most three.
- Members who haven't rated anything don't count, and the page names them.
- Only the people in a group, and whoever made it, can open its recommendations.

The code is in `backend/starter/utils/groupPicks.js`, with the settings at the top.

## How Google login works

- The first time, someone chooses a username, because friends find each other by it. After that, one click logs them in.
- Someone who already has an account can choose "Connect it to Google" there, or click Log out in the menu, where the same button
  is. Both ways of logging in then open the same account.
- Usernames and passwords keep working. An account made with Google has no password.
- Google sends a signed token. The backend checks the signature, the expiry time and that it was made for your site
  (`backend/starter/utils/googleToken.js`). It saves Google's number for the person, and their email address.
- Accounts are never matched by email, because old accounts have none on record and an address can change hands.

## Importing from Letterboxd

Log in and open **Import** in the menu, or http://localhost:5173/import. Drop the zip from Letterboxd (Settings > Data >
Export your data) or the `ratings.csv` inside it.

| Film in the file | What happens |
|---|---|
| New | Added, with its vector. Stars are doubled to fit 1 to 10. |
| Same rating as before | Skipped |
| Changed rating | Updated. If you changed it on the site too, the file wins. |
| Missing from the file | Your rating stays |

- After the changes are saved, the user's vector is rebuilt once from all their ratings.
- Films already in the database are instant. Each new one takes at least one OMDb lookup, and a free key has 1,000 a day for the
  whole site. Imports stop at 900, so that visitors can still rate new films. They continue by themselves the next day, as
  long as the site is running, and pick up where they were after a restart.
- If your OMDb key allows more lookups, add for example `OMDB_DAILY_LIMIT=100000` to `backend/.env`.
- TMDB is used to find exactly the right film. Without TMDB the import still works by title and year, but finds fewer films.
- Recommendations can only suggest films that are in the database. If one person's import is all there is, that person has
  already rated nearly everything in it.

The first start of this version removes the database's old "one film per title" rule. No films or ratings are changed.
The code is in `backend/starter/utils/importRunner.js` and `letterboxdFile.js`.

## Trying it without real data

    node start.js --demo

This uses a test database on your computer with 32 demo movies and 68 demo users, such as `demo_scifi_1` with the password
`demo1234`. It doesn't touch Atlas or Pinecone. Delete `backend/local-db` to start the test database again from zero.

## Filling the database with MovieLens ratings

    node backend/movielens/import.js

This adds 599 popular films, and 400 real MovieLens users with about 28,000 ratings, to the database in `MONGO_URI`.
Then run `node start.js`.

- It needs your OMDb key and uses 600 of the 1,000 lookups a free key gets each day. If it stops at the limit, run it again
  the next day and it carries on. Running it twice never adds anything twice.
- The accounts are called `MovieLensUser...` and nobody can log in to them. They do show up when you search for people to add to a group.
- To take everything out again: `node backend/movielens/import.js --remove`. Real accounts, their ratings and the films they
  rated stay. The clusters are cleared, so run clustering again afterwards.
- **MovieLens may not be used commercially without permission from GroupLens.** Remove it before the site earns money.
  The terms are in `backend/movielens/README.txt`.

## If something goes wrong

- **"Port ... is already in use"**: another copy is running. Close it.
- **No movies on the home page or in search**: run `node backend/check.js` and look at the TMDB line. Some networks block TMDB, so try another one, such as a phone hotspot.
- **"DLL load failed" from TensorFlow**: install https://aka.ms/vs/17/release/vc_redist.x64.exe and start again.
- **Anything else**: copy the last 30 lines from the terminal and send them.

## What changed in your code

**Clustering server** (`clustering/server.py`)
- Trains the neural network again on every run, instead of reusing `best_model.h5`, which could put users in the wrong cluster.
- Scores clusterings that have no noise. Before, they were never picked.
- No longer crashes when there is only one cluster, or when there are no noise users.
- Reads the Pinecone key from `backend/.env`, and sends users to Pinecone 100 at a time to stay under its size limit.
- Leaves out the unused and commented-out code.
- Puts everyone in one group when HDBSCAN finds none and there are at least 50 users.
- Returns more similar users, so that old users still in Pinecone don't stop a new user from getting a cluster.

**Backend**: this is the version fixed for Render, plus:
- `check.js`, which tests your keys, and `local.js` and `demo/` for the `--demo` mode.
- Rating a movie again no longer fails when TMDB and OMDb spell its title differently.
- A clear message when a movie needs an OMDb key.

- Clustering loads films once and saves in batches. Before, it looked up every rating one by one.
- Movie lookups accept either kind of TMDB key, and say what is wrong when they fail.
- Group recommendations no longer fail when a member hasn't rated anything, and a new group shows its members' names.

**Backend, new in this version**: Google login, film search and genres in groups, and real ratings in groups. A user's ratings are
now found by their account number instead of their username, because two old accounts could share a username.

**Frontend**: this is your `MovieRatingWebsite-frontend`, with the new design on every page. "Remember me" and "Forgot password" are
gone, because neither did anything. Signing up also logs you in. It also has these fixes:
- The home page shows movies to people who aren't logged in. Before, one failed request emptied every row.
- Posters in the "Your Cluster" row load.
- TMDB is only called through the backend, so your token is no longer in the code that visitors can read.
- The menu changes to Logout right after logging in, and only new accounts are sent to the "rate 3 movies" page.
- A movie page that fails to load says so instead of going blank. Searching for titles with `?` or `/` works.
- The search page and rating box say why something failed.
- Google Analytics only runs on the published site, so your local testing isn't counted.
- The address of the backend comes from `VITE_API_URL`. `start.js` sets it for you.
- The personalized rating is worked out for each user, instead of being the average of their cluster.
- Recommendations no longer use clusters, and show 10 films instead of 5.
- Saving a rating loads the films you rated in one go, so it stays quick for people with many ratings.
- The similarity score only shows when there is a real one. Before, a missing score showed as 60%.
