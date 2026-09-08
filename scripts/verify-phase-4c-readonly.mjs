/**
 * READ-ONLY final verification of the already-completed Phase 4C migration.
 *
 * Does not copy, strip, repair, execute, or write any production document.
 *
 * Usage:
 *   node scripts/verify-phase-4c-readonly.mjs
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import {
  LISTING_CONTACTS_COLLECTION,
  PAYMENT_SYSTEM_DEFAULTS,
} from "../functions/lib/payments/constants.js";
import { maskContactValue } from "../src/utils/payments/listingContactMigration.js";
import {
  PHASE_4C_ALLOWED_HOUSE_IDS,
  SKIP_HOUSE_IDS,
  STRIP_LEGACY_HOUSE_FIELDS,
  approvedRowsForFrozenAllowList,
  rawHouseData,
  snapshotNonContactHouseFields,
  verifyCompletedMigratedHouse,
  verifySkippedHouseUntouched,
} from "../src/utils/payments/listingContactVerifiedMigration.js";

const AUDIT_PATH = resolve("scripts/listing-contacts-privileged-audit-report.json");
const FORBIDDEN_ID = SKIP_HOUSE_IDS[0];
const args = new Set(process.argv.slice(2));

for (const banned of ["--execute", "--confirm-phase-4c", "--apply", "--repair"]) {
  if (args.has(banned)) {
    throw new Error(`Refusing ${banned}. This script is READ-ONLY.`);
  }
}

if (PAYMENT_SYSTEM_DEFAULTS.acceptingPayments !== false) {
  throw new Error("Refusing: acceptingPayments must remain false.");
}
if (PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled !== false) {
  throw new Error("Refusing: enforcementEnabled must remain false.");
}
if (PAYMENT_SYSTEM_DEFAULTS.provider !== "none") {
  throw new Error("Refusing: provider must remain none.");
}

const env = loadDotEnv();
const projectId = env.VITE_FIREBASE_PROJECT_ID;
if (projectId !== "puju-tz") {
  throw new Error(`Refusing unexpected project: ${projectId || "missing"}`);
}

const emulatorHost =
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_FIRESTORE_EMULATOR_HOST ||
  "";
if (emulatorHost && !args.has("--allow-emulator")) {
  throw new Error(
    `Refusing production verification against an emulator (${emulatorHost}). Unset FIRESTORE_EMULATOR_HOST.`
  );
}

const audit = JSON.parse(readFileSync(AUDIT_PATH, "utf8"));
const approvedResult = approvedRowsForFrozenAllowList(audit);
if (!approvedResult.ok) {
  throw new Error(`STOP. Frozen allow-list does not match Phase 4B audit: ${approvedResult.reason}`);
}

const ownerEmailExpected = new Set(audit.housesWithOwnerEmail || []);
const require = createRequire(resolve("functions/package.json"));
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const app = initializeApp({
  credential: applicationDefault(),
  projectId,
});
const db = getFirestore(app);

console.log("PHASE 4C — READ-ONLY FINAL VERIFICATION");
console.log(`Project: ${projectId}`);
console.log("Writes: none");

const results = [];
for (const row of approvedResult.approved) {
  const houseSnap = await db.collection("houses").doc(row.houseId).get();
  const contactSnap = await db.collection(LISTING_CONTACTS_COLLECTION).doc(row.houseId).get();
  const house = rawHouseData(houseSnap);
  const listingContact = contactSnap.exists ? contactSnap.data() : null;
  const check = verifyCompletedMigratedHouse({
    approved: row,
    house,
    listingContact,
    listingContactId: contactSnap.id,
    expectOwnerEmail: ownerEmailExpected.has(row.houseId),
  });
  results.push({
    houseId: row.houseId,
    result: check.ok ? "PASS" : "FAIL",
    reason: check.reason,
    houseExists: houseSnap.exists,
    listingContactsExists: contactSnap.exists,
    contactPhone: maskContactValue(listingContact?.phone),
    contactWhatsapp: maskContactValue(listingContact?.whatsapp),
    expectedPhone: maskContactValue(row.phone),
    expectedWhatsapp: maskContactValue(row.whatsapp),
    ownerEmailPresent: Object.prototype.hasOwnProperty.call(house || {}, "ownerEmail"),
    ownerEmailExpected: ownerEmailExpected.has(row.houseId),
    ownerIdMatches: String(house?.ownerId || "") === String(row.ownerId || ""),
    legacyFieldsPresent: STRIP_LEGACY_HOUSE_FIELDS.filter((field) =>
      Object.prototype.hasOwnProperty.call(house || {}, field)
    ),
    nonContactKeyCount: Object.keys(snapshotNonContactHouseFields(house || {})).length,
  });
}

const skippedHouseSnap = await db.collection("houses").doc(FORBIDDEN_ID).get();
const skippedContactSnap = await db.collection(LISTING_CONTACTS_COLLECTION).doc(FORBIDDEN_ID).get();
const skippedCheck = verifySkippedHouseUntouched({
  houseId: FORBIDDEN_ID,
  house: rawHouseData(skippedHouseSnap),
  listingContactExists: skippedContactSnap.exists,
});

const contactsSnap = await db.collection(LISTING_CONTACTS_COLLECTION).get();
const contactIds = contactsSnap.docs.map((doc) => doc.id).sort();
const extraContactIds = contactIds.filter((id) => !PHASE_4C_ALLOWED_HOUSE_IDS.includes(id));
const missingContactIds = PHASE_4C_ALLOWED_HOUSE_IDS.filter((id) => !contactIds.includes(id));

const housesSnap = await db.collection("houses").get();
const houseIds = housesSnap.docs.map((doc) => doc.id).sort();
const expectedHouseIds = [...PHASE_4C_ALLOWED_HOUSE_IDS, FORBIDDEN_ID];
const missingExpectedHouses = expectedHouseIds.filter((id) => !houseIds.includes(id));

const settings = await db.collection("appConfig").doc("paymentSettings").get();

for (const row of results) {
  console.log(
    JSON.stringify({
      houseId: row.houseId,
      result: row.result,
      reason: row.reason,
      houseExists: row.houseExists,
      listingContactsExists: row.listingContactsExists,
      contactPhone: row.contactPhone,
      contactWhatsapp: row.contactWhatsapp,
      expectedPhone: row.expectedPhone,
      expectedWhatsapp: row.expectedWhatsapp,
      ownerEmailPresent: row.ownerEmailPresent,
      ownerEmailExpected: row.ownerEmailExpected,
      ownerIdMatches: row.ownerIdMatches,
      legacyFieldsPresent: row.legacyFieldsPresent,
      nonContactKeyCount: row.nonContactKeyCount,
    })
  );
}

console.log(
  JSON.stringify({
    skippedHouseId: FORBIDDEN_ID,
    result: skippedCheck.ok ? "PASS" : "FAIL",
    reason: skippedCheck.reason,
    houseExists: skippedHouseSnap.exists,
    listingContactsExists: skippedContactSnap.exists,
  })
);

console.log(
  JSON.stringify({
    listingContactsCount: contactIds.length,
    listingContactsExactAllowList:
      extraContactIds.length === 0 && missingContactIds.length === 0,
    extraListingContactIds: extraContactIds,
    missingListingContactIds: missingContactIds,
    houseCount: houseIds.length,
    expectedHousesStillPresent: missingExpectedHouses.length === 0,
    missingExpectedHouses,
    paymentSettingsExists: settings.exists,
    paymentSettings: settings.exists
      ? {
          provider: settings.data()?.provider ?? null,
          acceptingPayments: settings.data()?.acceptingPayments ?? null,
          enforcementEnabled: settings.data()?.enforcementEnabled ?? null,
        }
      : null,
    writes: 0,
    execute: false,
    migration: false,
  })
);

const failed = results.filter((row) => row.result !== "PASS");
const collectionOk =
  extraContactIds.length === 0 &&
  missingContactIds.length === 0 &&
  missingExpectedHouses.length === 0 &&
  skippedCheck.ok;
if (failed.length > 0 || !collectionOk) {
  process.exitCode = 1;
}
