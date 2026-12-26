# Putting the backend on Render

The site runs on Render. Clustering runs on your computer. Both use the same Atlas database.

## 1. Atlas
1. Sign in at https://cloud.mongodb.com. If the cluster is paused, resume it.
2. Copy the connection string (Connect > Drivers). This is `MONGO_URI`.
3. Note the cluster's region.

## 2. GitHub
Put these files in your backend repository and push. Check that `.env` is not in it.

## 3. Render
1. In `render.yaml`, set `region` to the one nearest your Atlas region
   (oregon, ohio, virginia, frankfurt or singapore). It can't be changed later.
2. In the Render dashboard choose New > Blueprint and pick the repository.
3. Paste `MONGO_URI`, `OMDBAPI` and `TMDB_API_KEY` when it asks. Render makes `JWTSECRET` itself.
4. Open the service, then Connect > Outbound, and copy the IP ranges.
   In Atlas, add them under Network Access. Until then the service can't reach the database.
   Then redeploy.
5. Open `https://YOUR-SERVICE.onrender.com/healthz`. It should say `ok`.
6. Point the frontend at that address instead of localhost.

For Google login, add the address of the frontend under **Authorized JavaScript origins** of your client ID, at
https://console.cloud.google.com/auth/clients.

Do not set `CLUSTERSERVER` or `SIMILARITYSERVER` on Render.

## 4. Clustering, on your computer
1. Copy `.env.example` to `.env` and fill it in, with the same `MONGO_URI`.
2. Delete `best_model.h5` if it is next to the Python server. An old one gives wrong clusters.
3. Start the Python server, then run `npm install` and `npm start` here.
4. Open http://localhost:7001/run-clustering and wait for the result.

Run it daily, or after a batch of new ratings. Until then new users see popular films.
