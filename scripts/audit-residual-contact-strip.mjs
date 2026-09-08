/**
 * PHASE 6H — Residual public contact strip DRY-RUN (privileged, read-only).
 *
 * Scans houses + requestResponses for leftover contact keys after Phase 6G.
 * Never writes, strips, deletes listingContacts, deploys, or contacts ClickPesa.
 *
 * Usage:
 *   node scripts/audit-residual-contact-strip.mjs
 */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import {
  LISTING_CONTACTS_COLLECTION,
  PAYMENT_SYSTEM_DEFAULTS,
} from "../functions/lib/payments/constants.js";
import { RESIDUAL_CONTACT_STRIP_FIELDS } from "../src/utils/payments/residualContactStrip.js";
import { buildResidualContactStripDryRun } from "../src/utils/payments/residualContactStrip.js";
import { maskContactValue } from "../src/utils/payments/listingContactMigration.js";

const REPORT_PATH = resolve("scripts/residual-contact-strip-dry-run-report.json");
const args = new Set(process.argv.slice(2));

for (const banned of ["--execute", "--apply", "--strip", "--confirm"]) {
  if (args.has(banned)) {
    throw new Error(`Refusing ${banned}. Phase 6H is DRY-RUN / AUDIT ONLY.`);
  }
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
if (emulatorHost && !args.has("--allow-emulator")) {
  throw new Error(
    `Refusing production dry-run against an emulator (${emulatorHost}). Unset FIRESTORE_EMULATOR_HOST.`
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

function pickResidualFields(data = {}) {
  const out = {};
  for (const field of RESIDUAL_CONTACT_STRIP_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      out[field] = data[field];
    }
  }
  return out;
}

console.log("PHASE 6H — RESIDUAL CONTACT STRIP DRY-RUN");
console.log("READ ONLY | NO PRODUCTION WRITES | NO CLICKPESA | NO DEPLOY");
console.log(`Project: ${projectId}`);

const housesSnap = await db.collection("houses").get();
const contactsSnap = await db.collection(LISTING_CONTACTS_COLLECTION).get();
const responsesSnap = await db.collection("requestResponses").get();

let productionReads = 3;

const houses = housesSnap.docs.map((houseDoc) => {
  const data = houseDoc.data() || {};
  return {
    id: houseDoc.id,
    ownerId: data.ownerId || "",
    moderationStatus: data.moderationStatus || "",
    title: data.title || "",
    ...pickResidualFields(data),
  };
});

const listingContactsById = {};
for (const contactDoc of contactsSnap.docs) {
  const data = contactDoc.data() || {};
  listingContactsById[contactDoc.id] = {
    phone: data.phone || "",
    whatsapp: data.whatsapp || "",
  };
}

const requestResponses = responsesSnap.docs.map((responseDoc) => {
  const data = responseDoc.data() || {};
  return {
    id: responseDoc.id,
    tenantId: data.tenantId || "",
    ownerId: data.ownerId || "",
    houseId: data.houseId || "",
    tenantEmail: data.tenantEmail || "",
    tenantPhone: data.tenantPhone || "",
    message: data.message || "",
    ...pickResidualFields(data),
  };
});

let paymentSettings = null;
try {
  const settingsSnap = await db.collection("appConfig").doc("paymentSettings").get();
  productionReads += 1;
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

const dryRun = buildResidualContactStripDryRun({
  houses,
  listingContactsById,
  requestResponses,
});

function maskPlan(plan) {
  const masked = { ...plan };
  if (Array.isArray(plan.fieldsToRemove)) {
    masked.fieldSamples = {};
    for (const field of plan.fieldsToRemove) {
      const source =
        plan.collection === "houses"
          ? houses.find((row) => row.id === plan.docId)
          : requestResponses.find((row) => row.id === plan.docId);
      masked.fieldSamples[field] = maskContactValue(source?.[field]);
    }
  }
  return masked;
}

const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  phase: "6H",
  statements: [
    "READ ONLY",
    "NO PRODUCTION DATA CHANGED",
    "NO STRIP EXECUTED",
    "NO LISTINGCONTACTS DELETED",
    "NO DEPLOYMENT",
    "NO CLICKPESA CONTACT",
    "NO CREDENTIALS ADDED",
  ],
  codePaymentDefaults: {
    provider: PAYMENT_SYSTEM_DEFAULTS.provider,
    acceptingPayments: PAYMENT_SYSTEM_DEFAULTS.acceptingPayments,
    enforcementEnabled: PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled,
  },
  productionPaymentSettings: paymentSettings,
  productionReads,
  productionWrites: 0,
  clickpesaApiCalls: 0,
  credentialsAdded: 0,
  deployments: 0,
  listingContactsScanned: contactsSnap.size,
  ...dryRun,
  houses: {
    ...dryRun.houses,
    wouldStrip: dryRun.houses.wouldStrip.map(maskPlan),
    blocked: dryRun.houses.blocked.map(maskPlan),
  },
  requestResponses: {
    ...dryRun.requestResponses,
    wouldStrip: dryRun.requestResponses.wouldStrip.map(maskPlan),
  },
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

console.log(`Houses scanned: ${report.houses.scanned}`);
console.log(`Houses would strip: ${report.houses.wouldStripCount}`);
console.log(`Houses blocked: ${report.houses.blockedCount}`);
console.log(`Houses already clean: ${report.houses.cleanCount}`);
console.log(`requestResponses scanned: ${report.requestResponses.scanned}`);
console.log(`requestResponses would strip: ${report.requestResponses.wouldStripCount}`);
console.log(`listingContacts scanned: ${report.listingContactsScanned}`);
console.log(`Production reads: ${report.productionReads}`);
console.log(`Production writes: ${report.productionWrites}`);
console.log(`ClickPesa API calls: ${report.clickpesaApiCalls}`);
console.log(`Fields that would be removed: ${JSON.stringify(report.fieldsThatWouldBeRemovedCounts)}`);
console.log("");
console.log("House would-strip plans:");
console.log(JSON.stringify(report.houses.wouldStrip, null, 2));
console.log("House blocked plans:");
console.log(JSON.stringify(report.houses.blocked, null, 2));
console.log("requestResponse would-strip plans:");
console.log(JSON.stringify(report.requestResponses.wouldStrip, null, 2));
console.log("");
console.log("Migration plan:");
for (const step of report.migrationPlan) {
  console.log(`- ${step}`);
}
console.log("");
console.log(`Local report: ${REPORT_PATH}`);
console.log("STOP. No production strip was executed.");
