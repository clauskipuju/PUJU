/**
 * READ-ONLY production audit of houses missing region/district.
 * Does not write, delete, or migrate.
 *
 * Usage:
 *   node scripts/audit-listing-locations.mjs
 *
 * Do not run unless you explicitly want a live Firestore read of houses.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp } from "firebase/app";
import { collection, getDocs, getFirestore } from "firebase/firestore";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import { isValidLocation } from "../src/data/tanzaniaLocations.js";

const REPORT_PATH = resolve("scripts/listing-locations-audit-report.json");

function text(value) {
  return String(value || "").trim();
}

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
  region: text(houseDoc.data().region),
  district: text(houseDoc.data().district),
}));

const missingRegion = houses.filter((house) => !house.region);
const missingDistrict = houses.filter((house) => !house.district);
const missingBoth = houses.filter((house) => !house.region && !house.district);
const missingEither = houses.filter((house) => !house.region || !house.district);
const invalidCombo = houses.filter(
  (house) => house.region && house.district && !isValidLocation(house.region, house.district)
);
const valid = houses.filter((house) => isValidLocation(house.region, house.district));

const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  readOnly: true,
  migrationExecuted: false,
  total: houses.length,
  validLocation: valid.length,
  missingRegion: missingRegion.length,
  missingDistrict: missingDistrict.length,
  missingBoth: missingBoth.length,
  missingEither: missingEither.length,
  invalidCombination: invalidCombo.length,
  missingEitherIds: missingEither.map((house) => house.id),
  invalidCombinationIds: invalidCombo.map((house) => ({
    id: house.id,
    region: house.region,
    district: house.district,
  })),
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

console.log("READ-ONLY listing location audit");
console.log(`Project: ${projectId}`);
console.log(`Total houses: ${report.total}`);
console.log(`Valid region+district: ${report.validLocation}`);
console.log(`Missing region: ${report.missingRegion}`);
console.log(`Missing district: ${report.missingDistrict}`);
console.log(`Missing either: ${report.missingEither}`);
console.log(`Invalid combination: ${report.invalidCombination}`);
console.log(`Local report (gitignored): ${REPORT_PATH}`);
console.log("Migration executed: NO");
