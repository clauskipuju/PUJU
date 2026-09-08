/**
 * NOT EXECUTED
 * PRODUCTION MIGRATION — MANUAL OPERATION ONLY
 *
 * Additive update only:
 *   { moderationStatus: "approved" }
 *
 * Does not delete documents.
 * Does not rewrite listings.
 * Does not change createdAt, ownerId, images, title, or other fields.
 *
 * This file is not used by the PUJU web app.
 *
 * Default behavior: refuse to run.
 *
 * Required to execute later, after explicit operator approval:
 *   PUJU_LEGACY_MIGRATE=YES node scripts/migrate-legacy-houses.mjs --execute --confirm-legacy-migration
 *
 * Dry run (still no writes):
 *   node scripts/migrate-legacy-houses.mjs --dry-run
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp } from "firebase/app";
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  updateDoc,
} from "firebase/firestore";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import {
  isLegacyUnmoderatedListing,
  migrationCandidatesFromLegacy,
  toLegacyAuditRecord,
} from "../src/utils/moderation/legacyHouses.js";

const REPORT_PATH = resolve("scripts/legacy-houses-audit-report.json");
const BATCH_SIZE = 10;
const args = new Set(process.argv.slice(2));

console.log("NOT EXECUTED unless every safety gate is passed.");
console.log("PRODUCTION MIGRATION — MANUAL OPERATION ONLY");

if (!args.has("--execute") && !args.has("--dry-run")) {
  console.error("Refusing to run automatically.");
  console.error("Use --dry-run to print candidate IDs, or pass both --execute and --confirm-legacy-migration with PUJU_LEGACY_MIGRATE=YES.");
  process.exit(2);
}

if (args.has("--execute")) {
  if (!args.has("--confirm-legacy-migration") || process.env.PUJU_LEGACY_MIGRATE !== "YES") {
    console.error("Execute refused. Missing --confirm-legacy-migration and/or PUJU_LEGACY_MIGRATE=YES.");
    process.exit(2);
  }
}

const env = loadDotEnv();
const projectId = env.VITE_FIREBASE_PROJECT_ID;

if (projectId !== "puju-tz") {
  throw new Error(`Refusing unexpected project: ${projectId || "missing"}`);
}

function candidateIdsFromAuditReport() {
  if (!existsSync(REPORT_PATH)) {
    return null;
  }

  const report = JSON.parse(readFileSync(REPORT_PATH, "utf8"));
  if (!Array.isArray(report.migrationCandidates)) {
    return null;
  }

  return report.migrationCandidates.filter(Boolean);
}

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});

const db = getFirestore(app);
const snapshot = await getDocs(collection(db, "houses"));
const houses = snapshot.docs.map((houseDoc) => ({
  id: houseDoc.id,
  ...houseDoc.data(),
}));

const liveCandidates = migrationCandidatesFromLegacy(
  houses.filter(isLegacyUnmoderatedListing).map(toLegacyAuditRecord)
);
const auditIds = candidateIdsFromAuditReport();
const ids = (auditIds || liveCandidates.map((row) => row.id)).filter((id, index, list) =>
  list.indexOf(id) === index
);

console.log(`Project: ${projectId}`);
console.log(`Records that would be changed: ${ids.length}`);
console.log("IDs:");
for (const id of ids) {
  console.log(`- ${id}`);
}

if (args.has("--dry-run") || !args.has("--execute")) {
  console.log("Dry run only. No documents were modified.");
  process.exit(0);
}

if (ids.length === 0) {
  console.log("Nothing to update.");
  process.exit(0);
}

for (let index = 0; index < ids.length; index += BATCH_SIZE) {
  const batch = ids.slice(index, index + BATCH_SIZE);
  for (const id of batch) {
    const house = houses.find((row) => row.id === id);
    if (!house || !isLegacyUnmoderatedListing(house)) {
      throw new Error(`Unexpected target ${id}; refusing to continue.`);
    }

    await updateDoc(doc(db, "houses", id), {
      moderationStatus: "approved",
    });
  }
}

console.log(`Updated moderationStatus only on ${ids.length} documents.`);
