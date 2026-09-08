import { initializeApp } from "firebase/app";
import { doc, getDoc, getFirestore } from "firebase/firestore";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";

const env = loadDotEnv();
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: "puju-tz",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
const db = getFirestore(app);
const ids = ["JUioNPALd5GvOq9RLMax", "Q1xKztI5DqmTbtavLjuG"];
const expected = {
  JUioNPALd5GvOq9RLMax: "numba nzima",
  Q1xKztI5DqmTbtavLjuG: "nyumba nzima",
};

for (const id of ids) {
  const snap = await getDoc(doc(db, "houses", id));
  const data = snap.exists() ? snap.data() : null;
  console.log(JSON.stringify({
    id,
    exists: snap.exists(),
    expectedTitle: expected[id],
    actualTitle: data?.title ?? null,
    moderationStatus: data?.moderationStatus ?? null,
    ownerId: data?.ownerId ?? null,
  }));
}
