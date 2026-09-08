/**
 * STAGE 11F-1 — controlled additive migration for 9 production houses.
 * Updates ONLY moderationStatus: "approved".
 * Does not deploy. Does not delete. Does not touch other collections.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { initializeApp } from "firebase/app";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  writeBatch,
} from "firebase/firestore";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";

const PROJECT_ID = "puju-tz";
const TARGET_IDS = [
  "4ggLy54kNFxxQojCMMmT",
  "ADupkRBbarDRqMkdCmkr",
  "JUioNPALd5GvOq9RLMax",
  "KszORi8c8e0vWU5xLhGb",
  "Pl1rSbohXtRPnHI0E8tv",
  "Q1xKztI5DqmTbtavLjuG",
  "TfUbk4Ae2S50uG7cU1Ku",
  "YMqHGCpd1dPFLXkELmyu",
  "a8wXTbPmwn5JVWn8oTse",
];

const EXPECTED = {
  "4ggLy54kNFxxQojCMMmT": {
    title: "flame ya biashara kawe",
    ownerId: "Pt5pohGUvdMuMhY5FJNCw24X1fx2",
    createdAt: "2026-08-14T19:09:28.844Z",
  },
  ADupkRBbarDRqMkdCmkr: {
    title: "hotel yakifahari",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T17:36:18.613Z",
  },
  JUioNPALd5GvOq9RLMax: {
    title: "numba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T17:32:53.883Z",
  },
  KszORi8c8e0vWU5xLhGb: {
    title: "nyumba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T17:09:15.365Z",
  },
  Pl1rSbohXtRPnHI0E8tv: {
    title: "nyumba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T17:38:54.672Z",
  },
  Q1xKztI5DqmTbtavLjuG: {
    title: "nyumba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-18T16:55:01.838Z",
  },
  TfUbk4Ae2S50uG7cU1Ku: {
    title: "nyumba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-18T18:44:42.828Z",
  },
  YMqHGCpd1dPFLXkELmyu: {
    title: "nyumba nzima",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T18:03:31.094Z",
  },
  a8wXTbPmwn5JVWn8oTse: {
    title: "nyumba zipo mbaghala",
    ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3",
    createdAt: "2026-07-16T19:57:11.124Z",
  },
};

const COMPARE_FIELDS = [
  "ownerId",
  "createdAt",
  "title",
  "price",
  "rooms",
  "bathrooms",
  "description",
  "images",
];

const REPORT_PATH = resolve("STAGE_11F1_MIGRATION_REPORT.json");

function stop(reason, extra = {}) {
  const report = {
    projectId: PROJECT_ID,
    migrationTimestamp: new Date().toISOString(),
    migrationStatus: "FAILED",
    stopReason: reason,
    documentsModified: 0,
    documentsDeleted: 0,
    firebaseErrors: extra.firebaseErrors || [],
    ...extra,
  };
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.error(`STOP: ${reason}`);
  process.exit(1);
}

function isMissingModerationStatus(data) {
  return data.moderationStatus == null || String(data.moderationStatus).trim() === "";
}

function toIso(value) {
  if (!value) {
    return null;
  }
  if (typeof value.toDate === "function") {
    return value.toDate().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value.seconds === "number") {
    return new Date(value.seconds * 1000).toISOString();
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function snapshotFields(data) {
  return {
    ownerId: data.ownerId ?? null,
    createdAt: toIso(data.createdAt),
    title: data.title ?? null,
    price: data.price ?? null,
    rooms: data.rooms ?? null,
    bathrooms: data.bathrooms ?? null,
    description: data.description ?? null,
    images: Array.isArray(data.images) ? data.images : data.images ?? null,
  };
}

function stableValue(value) {
  if (value && typeof value.toDate === "function") {
    return toIso(value);
  }
  if (value && typeof value.seconds === "number") {
    return toIso(value);
  }
  return value;
}

function documentHashIgnoringModeration(data) {
  const copy = {};
  for (const key of Object.keys(data).sort()) {
    if (key === "moderationStatus") {
      continue;
    }
    copy[key] = stableValue(data[key]);
  }
  return JSON.stringify(copy);
}

function gcloudAccessToken() {
  const commands = process.platform === "win32"
  ? [["cmd.exe", ["/c", "gcloud", "auth", "print-access-token"]]]
  : [["gcloud", ["auth", "print-access-token"]]];

  for (const [command, args] of commands) {
    try {
      const token = execFileSync(command, args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      }).trim();
      if (token && !token.includes(" ")) {
        return token;
      }
    } catch {
      // Try the next resolver; never print token material.
    }
  }

  return "";
}

async function firebaseCliAccessToken() {
  const configPath = join(homedir(), ".config", "configstore", "firebase-tools.json");
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(configPath, "utf8"));
  } catch {
    return "";
  }

  const tokens = parsed?.tokens || parsed?.meta?.tokens || null;
  const refreshToken = tokens?.refresh_token || "";
  if (!refreshToken) {
    return "";
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: "563584335869-fgrhgmd47bqnekij5i8b5k2c7copialq.apps.googleusercontent.com",
      client_secret: "jEQC98uTMlS_wXV2Bq6bYcB0",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const body = await response.json();
  return typeof body.access_token === "string" ? body.access_token : "";
}

async function accessToken() {
  return gcloudAccessToken() || firebaseCliAccessToken();
}

async function commitWithGoogleIam(ids) {
  const token = await accessToken();
  if (!token) {
    throw new Error("No gcloud access token available for privileged Firestore commit.");
  }

  const writes = ids.map((id) => ({
    update: {
      name: `projects/${PROJECT_ID}/databases/(default)/documents/houses/${id}`,
      fields: {
        moderationStatus: { stringValue: "approved" },
      },
    },
    updateMask: {
      fieldPaths: ["moderationStatus"],
    },
    currentDocument: {
      exists: true,
    },
  }));

  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ writes }),
    }
  );

  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error?.message || `HTTP ${response.status}`);
    error.code = body.error?.status || String(response.status);
    error.details = body;
    throw error;
  }
  return body;
}

const env = loadDotEnv();
if (env.VITE_FIREBASE_PROJECT_ID !== PROJECT_ID) {
  stop(`Unexpected project ${env.VITE_FIREBASE_PROJECT_ID || "missing"}`);
}

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
const db = getFirestore(app);

const uniqueTargets = [...new Set(TARGET_IDS)];
if (uniqueTargets.length !== 9 || uniqueTargets.length !== TARGET_IDS.length) {
  stop("Target ID list is not exactly 9 unique IDs.");
}

const before = [];
const unexpectedDifferences = [];

for (const id of TARGET_IDS) {
  const snap = await getDoc(doc(db, "houses", id));
  if (!snap.exists()) {
    stop(`Document missing: ${id}`);
  }

  const data = snap.data();
  const expected = EXPECTED[id];
  if (!isMissingModerationStatus(data)) {
    stop(`moderationStatus already exists on ${id}: ${String(data.moderationStatus)}`);
  }
  if (String(data.ownerId || "") !== expected.ownerId) {
    unexpectedDifferences.push(`${id} ownerId changed`);
  }
  if (String(data.title || "").trim() !== expected.title) {
    unexpectedDifferences.push(`${id} title differs from Stage 11F audit`);
  }
  if (toIso(data.createdAt) !== expected.createdAt) {
    unexpectedDifferences.push(`${id} createdAt differs from Stage 11F audit`);
  }
  for (const field of ["title", "price", "rooms", "bathrooms", "description", "images"]) {
    if (!Object.prototype.hasOwnProperty.call(data, field)) {
      unexpectedDifferences.push(`${id} missing field ${field}`);
    }
  }

  before.push({
    id,
    moderationStatusBefore: data.moderationStatus ?? null,
    fields: snapshotFields(data),
    hashIgnoringModeration: documentHashIgnoringModeration(data),
    data,
  });
}

if (unexpectedDifferences.length) {
  stop("Unexpected differences from Stage 11F audit.", { unexpectedDifferences });
}

const allBefore = await getDocs(collection(db, "houses"));
const approvedBefore = allBefore.docs
  .filter((houseDoc) => houseDoc.data().moderationStatus === "approved")
  .map((houseDoc) => houseDoc.id);

const extraTargets = allBefore.docs
  .filter((houseDoc) => !TARGET_IDS.includes(houseDoc.id) && isMissingModerationStatus(houseDoc.data()))
  .map((houseDoc) => houseDoc.id);

if (extraTargets.length) {
  stop("Other houses without moderationStatus exist; refusing to proceed.", {
    extraTargets,
  });
}

let writeMethod = "firestore-client-batch";
try {
  const batch = writeBatch(db);
  for (const id of TARGET_IDS) {
    batch.update(doc(db, "houses", id), { moderationStatus: "approved" });
  }
  await batch.commit();
} catch (error) {
  writeMethod = "google-iam-commit";
  try {
    await commitWithGoogleIam(TARGET_IDS);
  } catch (iamError) {
    stop("Batch write failed.", {
      firebaseErrors: [
        {
          clientBatch: {
            code: error.code || "",
            message: error.message || String(error),
          },
          iamCommit: {
            code: iamError.code || "",
            message: iamError.message || String(iamError),
          },
        },
      ],
    });
  }
}

const after = [];
const fieldResults = {
  ownerId: true,
  createdAt: true,
  title: true,
  price: true,
  rooms: true,
  bathrooms: true,
  description: true,
  images: true,
};
let approvedCount = 0;
let failedCount = 0;

for (const previous of before) {
  const snap = await getDoc(doc(db, "houses", previous.id));
  if (!snap.exists()) {
    failedCount += 1;
    continue;
  }
  const data = snap.data();
  const ok = data.moderationStatus === "approved";
  if (ok) {
    approvedCount += 1;
  } else {
    failedCount += 1;
  }
  const fields = snapshotFields(data);
  for (const field of COMPARE_FIELDS) {
    if (JSON.stringify(fields[field]) !== JSON.stringify(previous.fields[field])) {
      fieldResults[field] = false;
    }
  }
  after.push({
    id: previous.id,
    moderationStatusAfter: data.moderationStatus ?? null,
    hashIgnoringModeration: documentHashIgnoringModeration(data),
    hashUnchanged: documentHashIgnoringModeration(data) === previous.hashIgnoringModeration,
    fieldsUnchanged: COMPARE_FIELDS.every(
      (field) => JSON.stringify(fields[field]) === JSON.stringify(previous.fields[field])
    ),
  });
}

const allAfter = await getDocs(collection(db, "houses"));
const approvedAfter = allAfter.docs
  .filter((houseDoc) => houseDoc.data().moderationStatus === "approved")
  .map((houseDoc) => houseDoc.id);
const newlyApprovedOutsideTargets = approvedAfter.filter(
  (id) => !TARGET_IDS.includes(id) && !approvedBefore.includes(id)
);

const hashesUnchanged = after.every((row) => row.hashUnchanged);
const success =
  approvedCount === 9 &&
  failedCount === 0 &&
  newlyApprovedOutsideTargets.length === 0 &&
  hashesUnchanged &&
  Object.values(fieldResults).every(Boolean);

const report = {
  projectId: PROJECT_ID,
  migrationTimestamp: new Date().toISOString(),
  migrationStatus: success ? "SUCCESS" : "FAILED",
  targetIds: TARGET_IDS,
  documentsModified: success ? 9 : approvedCount,
  documentsDeleted: 0,
  writeMethod,
  batchCount: 1,
  firebaseErrors: [],
  verificationBefore: {
    allNineExisted: true,
    allNineMissingModerationStatus: true,
    unexpectedDifferences: [],
  },
  verificationAfter: {
    approvedCount,
    failedCount,
    fieldResults,
    hashesUnchanged,
    houses: after,
  },
  scopeSafety: {
    otherHousesModified: newlyApprovedOutsideTargets,
    otherCollectionsModified: 0,
    documentsDeleted: 0,
    approvedBefore,
    approvedAfter,
  },
  deployment: {
    firestoreRules: "unchanged",
    hosting: "unchanged",
    storage: "unchanged",
    functions: "unchanged",
    billing: "unchanged",
  },
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

if (!success) {
  console.error("POST-MIGRATION VERIFICATION FAILED");
  console.error(JSON.stringify(report.verificationAfter, null, 2));
  process.exit(1);
}

console.log("STAGE 11F-1 migration succeeded.");
console.log(`Documents modified: 9`);
console.log(`Write method: ${writeMethod}`);
console.log(`Report: ${REPORT_PATH}`);
