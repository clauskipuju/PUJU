/**
 * PRIVILEGED READ-ONLY listing contact audit.
 *
 * Uses existing Firebase Admin / ADC access to read houses and
 * listingContacts, including unpublished listings.
 *
 * Does NOT write, strip, migrate, deploy, or apply.
 *
 * Usage:
 *   node scripts/audit-listing-contacts-privileged.mjs
 */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import {
  LISTING_CONTACTS_COLLECTION,
  PAYMENT_SYSTEM_DEFAULTS,
} from "../functions/lib/payments/constants.js";
import {
  buildPrivilegedContactAudit,
  maskPrivilegedAuditForDisplay,
} from "../src/utils/payments/listingContactMigration.js";

const REPORT_PATH = resolve("scripts/listing-contacts-privileged-audit-report.json");
const APPLY = process.argv.includes("--apply");

if (APPLY) {
  throw new Error(
    "Refusing --apply. This script is a privileged READ-ONLY audit."
  );
}

if (PAYMENT_SYSTEM_DEFAULTS.acceptingPayments !== false) {
  throw new Error("Refusing to run: acceptingPayments must remain false.");
}
if (PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled !== false) {
  throw new Error("Refusing to run: enforcementEnabled must remain false.");
}
if (PAYMENT_SYSTEM_DEFAULTS.provider !== "none") {
  throw new Error("Refusing to run: provider must remain none.");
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
if (emulatorHost && !process.argv.includes("--allow-emulator")) {
  throw new Error(
    `Refusing privileged production audit against an emulator (${emulatorHost}). Unset FIRESTORE_EMULATOR_HOST.`
  );
}

const require = createRequire(resolve("functions/package.json"));
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const app = initializeApp({
  credential: applicationDefault(),
  projectId,
});
const db = getFirestore(app);

const housesSnap = await db.collection("houses").get();
const contactsSnap = await db.collection(LISTING_CONTACTS_COLLECTION).get();

const houses = housesSnap.docs.map((houseDoc) => {
  const data = houseDoc.data() || {};
  return {
    id: houseDoc.id,
    ownerId: data.ownerId || "",
    moderationStatus: data.moderationStatus || "",
    phone: data.phone || "",
    whatsapp: data.whatsapp || "",
    ownerPhone: data.ownerPhone || "",
    ownerWhatsApp: data.ownerWhatsApp || "",
    housePhone: data.housePhone || "",
    houseWhatsApp: data.houseWhatsApp || "",
    ownerEmail: data.ownerEmail || "",
  };
});

const listingContactsById = {};
for (const contactDoc of contactsSnap.docs) {
  const data = contactDoc.data() || {};
  listingContactsById[contactDoc.id] = {
    phone: data.phone || "",
    whatsapp: data.whatsapp || "",
    ownerId: data.ownerId || "",
    houseOwnerId: data.houseOwnerId || "",
    listingOwnerId: data.listingOwnerId || "",
  };
}

let paymentSettings = null;
try {
  const settingsSnap = await db.collection("appConfig").doc("paymentSettings").get();
  if (settingsSnap.exists) {
    const data = settingsSnap.data() || {};
    paymentSettings = {
      provider: data.provider ?? null,
      acceptingPayments: data.acceptingPayments ?? null,
      enforcementEnabled: data.enforcementEnabled ?? null,
    };
  }
} catch {
  paymentSettings = { unread: true };
}

const audit = buildPrivilegedContactAudit({ houses, listingContactsById });
const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  statements: [
    "READ ONLY",
    "NO PRODUCTION DATA CHANGED",
    "NO MIGRATION PERFORMED",
    "NO FIELDS STRIPPED",
    "NO DEPLOYMENT",
  ],
  codePaymentDefaults: {
    provider: PAYMENT_SYSTEM_DEFAULTS.provider,
    acceptingPayments: PAYMENT_SYSTEM_DEFAULTS.acceptingPayments,
    enforcementEnabled: PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled,
  },
  productionPaymentSettings: paymentSettings,
  clickpesaContacted: false,
  credentialsAdded: false,
  ...audit,
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

const display = maskPrivilegedAuditForDisplay(report);
console.log("PRIVILEGED READ-ONLY CONTACT AUDIT");
console.log(display.statements.join(" | "));
console.log(`Project: ${projectId}`);
console.log(`Houses scanned: ${display.totalHousesScanned}`);
console.log(`Houses with legacy contact fields: ${display.totalHousesWithLegacyContactFields}`);
console.log(`listingContacts documents: ${display.totalListingContactsFound}`);
console.log(`Visibility: ${JSON.stringify(display.visibility)}`);
console.log(`Category counts: ${JSON.stringify(display.counts)}`);
console.log(`Payment code defaults: ${JSON.stringify(display.codePaymentDefaults)}`);
console.log(`Production paymentSettings: ${JSON.stringify(display.productionPaymentSettings)}`);
console.log("");
console.log("A SAFE_TO_COPY", JSON.stringify(display.categories.SAFE_TO_COPY, null, 2));
console.log("B ALREADY_MATCHED", JSON.stringify(display.categories.ALREADY_MATCHED, null, 2));
console.log("C MISMATCH", JSON.stringify(display.categories.MISMATCH, null, 2));
console.log("D MISSING_SOURCE", JSON.stringify(display.categories.MISSING_SOURCE, null, 2));
console.log("E INVALID/SUSPICIOUS", JSON.stringify(display.categories.INVALID_SUSPICIOUS, null, 2));
console.log("F NO_CONTACT", JSON.stringify(display.categories.NO_CONTACT, null, 2));
console.log("G OWNERSHIP_MISMATCH", JSON.stringify(display.categories.OWNERSHIP_MISMATCH, null, 2));
console.log("Orphaned listingContacts", JSON.stringify(display.orphanedListingContacts, null, 2));
console.log("Duplicate phones (review only)", JSON.stringify(display.duplicatePhone, null, 2));
console.log("Duplicate WhatsApp (review only)", JSON.stringify(display.duplicateWhatsapp, null, 2));
console.log("ownerEmail listings", JSON.stringify(display.housesWithOwnerEmail, null, 2));
console.log("Other legacy fields", JSON.stringify(display.housesWithOtherLegacyFields, null, 2));
console.log("");
console.log(`Protected local report: ${REPORT_PATH}`);
console.log("No production data was written, stripped, or migrated.");
