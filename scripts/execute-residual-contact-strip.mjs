/**
 * PHASE 6H — Execute approved residual contact strip.
 *
 * Frozen allow-list from the approved Phase 6H dry-run.
 * Re-runs planning against live docs and ABORTS on any drift.
 *
 * Usage:
 *   node scripts/execute-residual-contact-strip.mjs --execute --confirm-phase-6h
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
  buildResidualContactStripDryRun,
  buildResidualContactStripPatch,
  planHouseResidualContactStrip,
  planRequestResponseResidualContactStrip,
  RESIDUAL_CONTACT_STRIP_FIELDS,
} from "../src/utils/payments/residualContactStrip.js";

const REPORT_PATH = resolve("scripts/residual-contact-strip-execute-report.json");

/** Frozen from the approved Phase 6H dry-run. Do not expand without re-approval. */
const APPROVED_HOUSE_STRIPS = Object.freeze([
  {
    docId: "4ggLy54kNFxxQojCMMmT",
    fieldsToRemove: Object.freeze(["ownerEmail"]),
  },
  {
    docId: "TfUbk4Ae2S50uG7cU1Ku",
    fieldsToRemove: Object.freeze(["phone", "whatsapp"]),
  },
  {
    docId: "Uh83EMFxRAWLVYszqYfQ",
    fieldsToRemove: Object.freeze(["ownerEmail"]),
  },
]);

const APPROVED_RESPONSE_STRIPS = Object.freeze([
  {
    docId: "VOiLSrZ0OLScrpDp1ufR_jEFiiijZh9fYg8ajaMMmTURv9pF3",
    fieldsToRemove: Object.freeze([
      "ownerPhone",
      "ownerWhatsApp",
      "housePhone",
      "houseWhatsApp",
      "ownerEmail",
    ]),
  },
]);

const args = new Set(process.argv.slice(2));
const EXECUTE = args.has("--execute") && args.has("--confirm-phase-6h");

if (!EXECUTE) {
  throw new Error(
    "Refusing to write. Pass both --execute and --confirm-phase-6h after reviewing the dry-run."
  );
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
if (emulatorHost) {
  throw new Error(
    `Refusing production execute against an emulator (${emulatorHost}). Unset FIRESTORE_EMULATOR_HOST.`
  );
}

function sameFieldSet(a = [], b = []) {
  const left = [...a].sort();
  const right = [...b].sort();
  return (
    left.length === right.length && left.every((field, index) => field === right[index])
  );
}

function pickResidualFields(data = {}) {
  const out = {};
  for (const field of RESIDUAL_CONTACT_STRIP_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      out[field] = data[field];
    }
  }
  return out;
}

function assertApprovedOnly(fields) {
  for (const field of fields) {
    if (!RESIDUAL_CONTACT_STRIP_FIELDS.includes(field)) {
      throw new Error(`Abort: field not in residual allow-list: ${field}`);
    }
  }
}

const require = createRequire(resolve("functions/package.json"));
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");

const app = initializeApp({
  credential: applicationDefault(),
  projectId,
});
const db = getFirestore(app);

console.log("PHASE 6H — EXECUTE APPROVED RESIDUAL CONTACT STRIP");
console.log(`Project: ${projectId}`);
console.log("Re-running dry-run before any writes...");

let productionReads = 0;
let productionWrites = 0;

const housesSnap = await db.collection("houses").get();
productionReads += 1;
const contactsSnap = await db.collection(LISTING_CONTACTS_COLLECTION).get();
productionReads += 1;
const responsesSnap = await db.collection("requestResponses").get();
productionReads += 1;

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

const preDryRun = buildResidualContactStripDryRun({
  houses,
  listingContactsById,
  requestResponses,
});

const liveHouseWouldStrip = preDryRun.houses.wouldStrip
  .map((plan) => ({
    docId: plan.docId,
    fieldsToRemove: [...plan.fieldsToRemove].sort(),
  }))
  .sort((a, b) => a.docId.localeCompare(b.docId));

const approvedHouses = APPROVED_HOUSE_STRIPS.map((row) => ({
  docId: row.docId,
  fieldsToRemove: [...row.fieldsToRemove].sort(),
}))
  .sort((a, b) => a.docId.localeCompare(b.docId));

const liveResponseWouldStrip = preDryRun.requestResponses.wouldStrip
  .map((plan) => ({
    docId: plan.docId,
    fieldsToRemove: [...plan.fieldsToRemove].sort(),
  }))
  .sort((a, b) => a.docId.localeCompare(b.docId));

const approvedResponses = APPROVED_RESPONSE_STRIPS.map((row) => ({
  docId: row.docId,
  fieldsToRemove: [...row.fieldsToRemove].sort(),
}))
  .sort((a, b) => a.docId.localeCompare(b.docId));

if (JSON.stringify(liveHouseWouldStrip) !== JSON.stringify(approvedHouses)) {
  throw new Error(
    `Abort: house target set drifted from approved dry-run.\nLive: ${JSON.stringify(
      liveHouseWouldStrip
    )}\nApproved: ${JSON.stringify(approvedHouses)}`
  );
}

if (JSON.stringify(liveResponseWouldStrip) !== JSON.stringify(approvedResponses)) {
  throw new Error(
    `Abort: requestResponses target set drifted from approved dry-run.\nLive: ${JSON.stringify(
      liveResponseWouldStrip
    )}\nApproved: ${JSON.stringify(approvedResponses)}`
  );
}

if (preDryRun.houses.blockedCount !== 0) {
  throw new Error("Abort: unexpected blocked houses present.");
}

console.log("Pre-write dry-run matches approved allow-list.");
console.log(
  `Targets: ${APPROVED_HOUSE_STRIPS.length} houses, ${APPROVED_RESPONSE_STRIPS.length} requestResponses`
);

const changed = [];

for (const approved of APPROVED_HOUSE_STRIPS) {
  assertApprovedOnly(approved.fieldsToRemove);
  const snap = await db.collection("houses").doc(approved.docId).get();
  productionReads += 1;
  if (!snap.exists) {
    throw new Error(`Abort: missing approved house ${approved.docId}`);
  }
  const data = { id: snap.id, ...snap.data() };
  const plan = planHouseResidualContactStrip({
    houseId: approved.docId,
    house: data,
    listingContact: listingContactsById[approved.docId] || null,
    listingContactExists: Object.prototype.hasOwnProperty.call(
      listingContactsById,
      approved.docId
    ),
  });
  if (plan.action !== "would_strip") {
    throw new Error(
      `Abort: house ${approved.docId} plan action is ${plan.action}, expected would_strip`
    );
  }
  if (!sameFieldSet(plan.fieldsToRemove, approved.fieldsToRemove)) {
    throw new Error(
      `Abort: house ${approved.docId} fields drifted: live=${JSON.stringify(
        plan.fieldsToRemove
      )} approved=${JSON.stringify(approved.fieldsToRemove)}`
    );
  }
  if (plan.listingContactsTouched) {
    throw new Error(`Abort: house plan unexpectedly touches listingContacts`);
  }

  const patch = buildResidualContactStripPatch(approved.fieldsToRemove, () =>
    FieldValue.delete()
  );
  await db.collection("houses").doc(approved.docId).update(patch);
  productionWrites += 1;
  changed.push({
    collection: "houses",
    docId: approved.docId,
    fieldsRemoved: [...approved.fieldsToRemove],
  });
  console.log(`Updated houses/${approved.docId}: deleted ${approved.fieldsToRemove.join(", ")}`);
}

for (const approved of APPROVED_RESPONSE_STRIPS) {
  assertApprovedOnly(approved.fieldsToRemove);
  const snap = await db.collection("requestResponses").doc(approved.docId).get();
  productionReads += 1;
  if (!snap.exists) {
    throw new Error(`Abort: missing approved requestResponse ${approved.docId}`);
  }
  const data = { id: snap.id, ...snap.data() };
  const plan = planRequestResponseResidualContactStrip({
    responseId: approved.docId,
    response: data,
  });
  if (plan.action !== "would_strip") {
    throw new Error(
      `Abort: requestResponse ${approved.docId} plan action is ${plan.action}`
    );
  }
  if (!sameFieldSet(plan.fieldsToRemove, approved.fieldsToRemove)) {
    throw new Error(
      `Abort: requestResponse ${approved.docId} fields drifted: live=${JSON.stringify(
        plan.fieldsToRemove
      )} approved=${JSON.stringify(approved.fieldsToRemove)}`
    );
  }

  const patch = buildResidualContactStripPatch(approved.fieldsToRemove, () =>
    FieldValue.delete()
  );
  await db.collection("requestResponses").doc(approved.docId).update(patch);
  productionWrites += 1;
  changed.push({
    collection: "requestResponses",
    docId: approved.docId,
    fieldsRemoved: [...approved.fieldsToRemove],
  });
  console.log(
    `Updated requestResponses/${approved.docId}: deleted ${approved.fieldsToRemove.join(", ")}`
  );
}

console.log("Re-running dry-run after writes...");
const housesAfterSnap = await db.collection("houses").get();
productionReads += 1;
const contactsAfterSnap = await db.collection(LISTING_CONTACTS_COLLECTION).get();
productionReads += 1;
const responsesAfterSnap = await db.collection("requestResponses").get();
productionReads += 1;

const housesAfter = housesAfterSnap.docs.map((houseDoc) => {
  const data = houseDoc.data() || {};
  return {
    id: houseDoc.id,
    ownerId: data.ownerId || "",
    moderationStatus: data.moderationStatus || "",
    title: data.title || "",
    ...pickResidualFields(data),
  };
});
const listingContactsAfter = {};
for (const contactDoc of contactsAfterSnap.docs) {
  const data = contactDoc.data() || {};
  listingContactsAfter[contactDoc.id] = {
    phone: data.phone || "",
    whatsapp: data.whatsapp || "",
  };
}
const responsesAfter = responsesAfterSnap.docs.map((responseDoc) => {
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

const postDryRun = buildResidualContactStripDryRun({
  houses: housesAfter,
  listingContactsById: listingContactsAfter,
  requestResponses: responsesAfter,
});

if (postDryRun.houses.wouldStripCount !== 0) {
  throw new Error(
    `Post-strip dry-run failed: houses.wouldStripCount=${postDryRun.houses.wouldStripCount}`
  );
}
if (postDryRun.requestResponses.wouldStripCount !== 0) {
  throw new Error(
    `Post-strip dry-run failed: requestResponses.wouldStripCount=${postDryRun.requestResponses.wouldStripCount}`
  );
}

if (contactsAfterSnap.size !== contactsSnap.size) {
  throw new Error("Abort check: listingContacts count changed unexpectedly.");
}

const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  phase: "6H-execute",
  statements: [
    "APPROVED STRIP EXECUTED",
    "LISTINGCONTACTS UNCHANGED",
    "NO CLICKPESA CONTACT",
    "NO CREDENTIALS ADDED",
    "NO DEPLOYMENT",
    "PAYMENT FLAGS UNCHANGED",
  ],
  codePaymentDefaults: {
    provider: PAYMENT_SYSTEM_DEFAULTS.provider,
    acceptingPayments: PAYMENT_SYSTEM_DEFAULTS.acceptingPayments,
    enforcementEnabled: PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled,
  },
  productionReads,
  productionWrites,
  clickpesaApiCalls: 0,
  credentialsAdded: 0,
  deployments: 0,
  listingContactsBefore: contactsSnap.size,
  listingContactsAfter: contactsAfterSnap.size,
  changed,
  preDryRun: {
    housesWouldStrip: preDryRun.houses.wouldStripCount,
    responsesWouldStrip: preDryRun.requestResponses.wouldStripCount,
    blocked: preDryRun.houses.blockedCount,
  },
  postDryRun: {
    housesWouldStrip: postDryRun.houses.wouldStripCount,
    responsesWouldStrip: postDryRun.requestResponses.wouldStripCount,
    housesClean: postDryRun.houses.cleanCount,
    responsesClean: postDryRun.requestResponses.cleanCount,
  },
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

console.log("");
console.log("PHASE 6H EXECUTE COMPLETE");
console.log(`Documents changed: ${changed.length}`);
console.log(JSON.stringify(changed, null, 2));
console.log(`Production reads: ${productionReads}`);
console.log(`Production writes: ${productionWrites}`);
console.log(`listingContacts before/after: ${contactsSnap.size}/${contactsAfterSnap.size}`);
console.log(
  `Post dry-run wouldStrip houses/responses: ${postDryRun.houses.wouldStripCount}/${postDryRun.requestResponses.wouldStripCount}`
);
console.log(`Local report: ${REPORT_PATH}`);
console.log("STOP. Do not proceed to ClickPesa credentials or live activation.");
