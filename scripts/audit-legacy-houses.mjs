/**
 * READ-ONLY production audit of houses missing moderationStatus.
 * Does not write, delete, or migrate.
 *
 * Usage:
 *   node scripts/audit-legacy-houses.mjs
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp } from "firebase/app";
import { collection, getDocs, getFirestore } from "firebase/firestore";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import {
  isLegacyUnmoderatedListing,
  migrationCandidatesFromLegacy,
  summarizeHouseModeration,
  toLegacyAuditRecord,
} from "../src/utils/moderation/legacyHouses.js";

const REPORT_PATH = resolve("scripts/legacy-houses-audit-report.json");

const env = loadDotEnv();
const projectId = env.VITE_FIREBASE_PROJECT_ID;

if (projectId !== "puju-tz") {
  throw new Error(`Refusing to audit unexpected project: ${projectId || "missing"}`);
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

const summary = summarizeHouseModeration(houses);
const legacy = houses.filter(isLegacyUnmoderatedListing).map(toLegacyAuditRecord);
const candidates = migrationCandidatesFromLegacy(legacy);

const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  readOnly: true,
  migrationExecuted: false,
  summary,
  classification: {
    legitimate: legacy.filter((row) => row.classification === "A").length,
    needsReview: legacy.filter((row) => row.classification === "B").length,
    incomplete: legacy.filter((row) => row.classification === "C").length,
  },
  legacy,
  migrationCandidates: candidates.map((row) => row.id),
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

console.log("READ-ONLY legacy house audit");
console.log(`Project: ${projectId}`);
console.log(`Total houses: ${summary.total}`);
console.log(`With moderationStatus: ${summary.withModerationStatus}`);
console.log(`Without moderationStatus: ${summary.withoutModerationStatus}`);
console.log(`Approved: ${summary.approved}`);
console.log(`Pending: ${summary.pending}`);
console.log(`Flagged: ${summary.flagged}`);
console.log(`Rejected: ${summary.rejected}`);
console.log(`Classification A/B/C: ${report.classification.legitimate}/${report.classification.needsReview}/${report.classification.incomplete}`);
console.log(`Migration candidates (A only): ${candidates.length}`);
console.log(`Local report (gitignored): ${REPORT_PATH}`);
console.log("Migration executed: NO");
