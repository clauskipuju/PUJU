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

function toIso(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000).toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

const expected = {
  JUioNPALd5GvOq9RLMax: {
    title: "numba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T17:32:53.883Z",
    fieldsPresent: ["images", "price", "rooms", "bathrooms", "description"],
  },
  Q1xKztI5DqmTbtavLjuG: {
    title: "nyumba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-18T16:55:01.838Z",
    fieldsPresent: ["images", "price", "rooms", "bathrooms", "description"],
  },
};

for (const id of Object.keys(expected)) {
  const snap = await getDoc(doc(db, "houses", id));
  const data = snap.exists() ? snap.data() : {};
  const audit = expected[id];
  const currentTitle = data.title ?? null;
  console.log(JSON.stringify({
    id,
    exists: snap.exists(),
    previousStage11FTitle: audit.title,
    currentTitle,
    titleTrimmedEqualsAudit: String(currentTitle || "").trim() === audit.title,
    titleExactEqualsAudit: currentTitle === audit.title,
    trailingWhitespace: typeof currentTitle === "string" && currentTitle !== currentTitle.trimEnd(),
    moderationStatus: data.moderationStatus ?? null,
    ownerId: data.ownerId ?? null,
    ownerIdMatchesAudit: data.ownerId === audit.ownerId,
    createdAt: toIso(data.createdAt),
    createdAtMatchesAudit: toIso(data.createdAt) === audit.createdAt,
    imagesPresent: Array.isArray(data.images),
    imageCount: Array.isArray(data.images) ? data.images.length : 0,
    price: data.price ?? null,
    rooms: data.rooms ?? null,
    bathrooms: data.bathrooms ?? null,
    descriptionPresent: Object.prototype.hasOwnProperty.call(data, "description"),
    descriptionLength: String(data.description || "").length,
  }));
}
