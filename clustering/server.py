from fastapi import FastAPI
from pydantic import BaseModel
from typing import List
import numpy as np
import hdbscan
import uvicorn
from sklearn.metrics import silhouette_score
from sklearn.model_selection import train_test_split
from keras_tuner.tuners import Hyperband
import tensorflow as tf
import os
import sys

# Some Windows consoles can't print emoji and would crash the server
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

DIMENSION = 388  # Movie preference vector size
NEIGHBOURS = 100
ONE_GROUP_MIN_USERS = 50  # below this, a failed clustering stays an error

# start.js passes PINECONE_API_KEY on from backend/.env.
# Without it (as in demo mode), user vectors are kept in memory and Pinecone is not touched.
user_index = None
if os.environ.get("PINECONE_API_KEY"):
    from pinecone import Pinecone, ServerlessSpec

    pc = Pinecone(api_key=os.environ["PINECONE_API_KEY"])
    if "movie-users-index" not in pc.list_indexes().names():
        pc.create_index(
            name="movie-users-index",
            dimension=DIMENSION,
            metric="cosine",
            spec=ServerlessSpec(cloud="aws", region="us-east-1"),
        )
    user_index = pc.Index("movie-users-index")

# user_id -> vector, used when there is no Pinecone. The backend re-sends every user before each search.
local_vectors = {}

app = FastAPI()


class ClusterRequest(BaseModel):
    vectors: List[List[float]]


class AddUserVectorRequest(BaseModel):
    user_ids: List[str]  # MongoDB ObjectId as string
    user_vectors: List[List[float]]


class FindSimilarUsersRequest(BaseModel):
    user_id: str
    user_vector: List[float]


@app.get("/healthz")
def healthz():
    return {"status": "ok"}


@app.post("/add_user_vectors")
def add_user_vectors(data: AddUserVectorRequest):
    vectors_np = np.array(data.user_vectors, dtype=np.float32)
    print(f"Received {len(data.user_vectors)} vectors")

    if user_index is not None:
        # Pinecone takes at most 1,000 vectors or 2 MB at a time
        rows = list(zip(data.user_ids, vectors_np.tolist()))
        for start in range(0, len(rows), 100):
            user_index.upsert(vectors=rows[start:start + 100])
    else:
        local_vectors.update(zip(data.user_ids, vectors_np))

    return {"message": f"{len(data.user_vectors)} user vectors added successfully"}


@app.post("/find_similar_users")
def find_similar_users(data: FindSimilarUsersRequest):
    user_vector = np.array(data.user_vector, dtype=np.float32)

    # The most similar users by cosine similarity. The backend picks the first 3 it can use.
    if user_index is not None:
        result = user_index.query(vector=user_vector.tolist(), top_k=NEIGHBOURS, include_values=False)
        nearest_user_ids = [match["id"] for match in result["matches"]]
        distances = [match["score"] for match in result["matches"]]
    elif local_vectors:
        ids = list(local_vectors)
        matrix = np.stack([local_vectors[i] for i in ids])
        norms = np.linalg.norm(matrix, axis=1) * np.linalg.norm(user_vector)
        scores = matrix @ user_vector / np.maximum(norms, 1e-12)
        top = np.argsort(-scores)[:NEIGHBOURS]
        nearest_user_ids = [ids[i] for i in top]
        distances = [float(scores[i]) for i in top]
    else:
        nearest_user_ids, distances = [], []

    print("nearest user ids: ", nearest_user_ids[:3])
    return {"nearest_users": nearest_user_ids, "distances": distances}


@app.post("/cluster")
def cluster_users(data: ClusterRequest):
    if not data.vectors:
        print("❌ No vectors provided")
        return {"error": "No vectors provided"}
    user_vectors = np.array(data.vectors, dtype=np.float32)
    print(f"Number of user vectors: {len(user_vectors)}")

    # Estimate min_cluster_size from the number of users
    min_cluster_size = max(2, int(0.05 * len(user_vectors)))  # 5% of users, min 2
    min_samples = max(1, min_cluster_size // 2)  # Half of min_cluster_size
    print(f"🔄 Auto-Tuning HDBSCAN: min_cluster_size={min_cluster_size}, min_samples={min_samples}")

    best_model = None
    best_score = -np.inf
    best_labels = None

    for min_size in range(min_cluster_size, min_cluster_size + 5):
        if len(user_vectors) < min_size:
            print(f"⚠ Skipping min_size={min_size}, not enough samples.")
            continue

        clusterer = hdbscan.HDBSCAN(
            min_cluster_size=min_size,
            min_samples=min_samples,
            cluster_selection_method="eom",
        ).fit(user_vectors)
        labels = clusterer.labels_

        noise_ratio = np.sum(labels == -1) / len(labels)
        print(f"🟠 Noise ratio for min_size={min_size}: {noise_ratio:.2%}")
        if noise_ratio > 0.5:
            print("⚠ Too many noise points (>50%), skipping this configuration.")
            continue

        # The silhouette score needs at least two clusters, not counting noise.
        # A result with no noise at all is a good one, so it is scored too.
        valid = labels != -1
        cluster_count = len(set(labels[valid]))
        if cluster_count < 2 or cluster_count >= valid.sum():
            print(f"⚠ Only {cluster_count} usable cluster(s), skipping this configuration.")
            continue

        score = silhouette_score(user_vectors[valid], labels[valid])
        print(f"✅ Silhouette score for min_size={min_size}: {score:.3f}")
        if score > best_score:
            best_score = score
            best_model = clusterer
            best_labels = labels.copy()

    if best_model is None:
        if len(user_vectors) < ONE_GROUP_MIN_USERS:
            print("❌ No valid clustering found!")
            return {"error": "Failed to find a good clustering."}
        # Everyone's tastes blend into each other. One shared group still gives personal recommendations,
        # because the backend compares ratings inside the group. In a test on MovieLens users it beat
        # forcing people into 3 or 5 groups.
        print("⚠ HDBSCAN found no separate groups, so everyone goes into one.")
        return {
            "labels": [0] * len(user_vectors),
            "probabilities": [1.0] * len(user_vectors),
            "outliers": [0.0] * len(user_vectors),
            "noise": [],
            "one_group": True,
        }
    print(f"✅ Best Model: min_cluster_size={best_model.min_cluster_size}, Score={best_score:.3f}")

    noise = best_labels == -1
    cluster_count = len(set(best_labels[~noise]))
    print(f"✅ Valid Clusters Count: {cluster_count}, Noise Points: {noise.sum()}")

    # Use the neural network to put the noise users into a cluster
    if noise.any() and (~noise).sum() >= 10:
        best_labels[noise] = predict_clusters(
            user_vectors[~noise], best_labels[~noise], user_vectors[noise], cluster_count
        )

    noise_points = np.flatnonzero(best_labels == -1).tolist()
    print(f"📢 Final Clustering Complete: Noise Points={len(noise_points)}")
    return {
        "labels": best_labels.tolist(),
        "probabilities": best_model.probabilities_.tolist(),
        "outliers": best_model.outlier_scores_.tolist(),
        "noise": noise_points,
    }


def predict_clusters(X, Y, X_noise, cluster_count):
    # Trained again on every run. HDBSCAN can number its clusters differently each time,
    # so a saved model from an earlier run would put users into the wrong ones.
    X_train, X_test, Y_train, Y_test = train_test_split(X, Y, test_size=0.2, random_state=12, shuffle=True)
    X_train, X_val, Y_train, Y_val = train_test_split(X_train, Y_train, test_size=0.111, random_state=12, shuffle=True)
    print(f"📊 Train={len(X_train)}, Validation={len(X_val)}, Test={len(X_test)}")

    def build_model(hp):
        model = tf.keras.Sequential([
            tf.keras.Input(shape=(X.shape[1],)),
            tf.keras.layers.Dense(hp.Int("units_1", 256, 512, step=64), activation="relu"),
            tf.keras.layers.BatchNormalization(),
            tf.keras.layers.Dense(hp.Int("units_2", 128, 256, step=64), activation="relu"),
            tf.keras.layers.BatchNormalization(),
            tf.keras.layers.Dense(hp.Int("units_3", 64, 128, step=32), activation="relu"),
            tf.keras.layers.Dropout(hp.Float("dropout", 0.1, 0.5, step=0.1)),
            tf.keras.layers.Dense(cluster_count, activation="softmax"),
        ])
        model.compile(
            optimizer=tf.keras.optimizers.AdamW(learning_rate=hp.Choice("learning_rate", [1e-2, 1e-3, 1e-4])),
            loss="sparse_categorical_crossentropy",
            metrics=["accuracy"],
        )
        return model

    tuner = Hyperband(
        build_model,
        objective="val_accuracy",
        max_epochs=20,
        factor=3,
        directory="hyperband_tuning",
        project_name="hdbscan_nn",
        overwrite=True,  # don't reuse results from an earlier run
    )
    print("🔎 Searching for best hyperparameters...")
    tuner.search(X_train, Y_train, validation_data=(X_val, Y_val), epochs=20, batch_size=32, verbose=0)

    model = build_model(tuner.get_best_hyperparameters(num_trials=1)[0])
    early_stopping = tf.keras.callbacks.EarlyStopping(monitor="val_accuracy", patience=5, restore_best_weights=True)
    model.fit(
        X_train, Y_train,
        validation_data=(X_val, Y_val),
        epochs=50,
        batch_size=32,
        callbacks=[early_stopping],
        verbose=0,
    )
    accuracy = model.evaluate(X_test, Y_test, verbose=0)[1]
    print(f"✅ Neural network accuracy on held-back users: {accuracy:.0%}")
    return np.argmax(model.predict(X_noise, verbose=0), axis=1)


if __name__ == "__main__":
    # 127.0.0.1 means that only this computer can reach the server
    uvicorn.run(app, host="127.0.0.1", port=8000)
