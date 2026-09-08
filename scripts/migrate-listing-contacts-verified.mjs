/**
 * Phase 4C — verified SAFE_TO_COPY contact migration.
 *
 * Copies only the 10 Phase 4B SAFE_TO_COPY records, verifies each write,
 * then strips legacy public contact fields only after all 10 pass.
 *
 * Usage (explicit approval already given for this phase):
 *   node scripts/migrate-listing-contacts-verified.mjs --execute --confirm-phase-4c
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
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
  buildVerifiedListingContactWrite,
  rawHouseData,
  snapshotNonContactHouseFields,
  stripLegacyHouseFieldDeletes,
  verifyCopiedListingContact,
  verifyCopyPreconditions,
  verifyHouseStripped,
  verifyPreflightBatch,
  verifyReadyToStrip,
} from "../src/utils/payments/listingContactVerifiedMigration.js";

const AUDIT_PATH = resolve("scripts/listing-contacts-privileged-audit-report.json");
const REPORT_PATH = resolve("scripts/listing-contacts-verified-migration-report.json");
const args = new Set(process.argv.slice(2));
const FORBIDDEN_ID = "TfUbk4Ae2S50uG7cU1Ku";

if (!args.has("--execute") || !args.has("--confirm-phase-4c")) {
  throw new Error(
    "Refusing to run. Phase 4C requires --execute --confirm-phase-4c."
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

const emulatorHost =
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_FIRESTORE_EMULATOR_HOST ||
  "";
if (emulatorHost) {
  throw new Error(
    `Refusing verified production migration against an emulator (${emulatorHost}).`
  );
}

const env = loadDotEnv();
const projectId = env.VITE_FIREBASE_PROJECT_ID;
if (projectId !== "puju-tz") {
  throw new Error(`Refusing unexpected project: ${projectId || "missing"}`);
}

const audit = JSON.parse(readFileSync(AUDIT_PATH, "utf8"));
const locked = approvedRowsForFrozenAllowList(audit, PHASE_4C_ALLOWED_HOUSE_IDS);
if (!locked.ok) {
  throw new Error(
    `STOP. Frozen allow-list does not match Phase 4B SAFE_TO_COPY IDs: ${locked.reason}`
  );
}
const approved = locked.approved;
if (
  approved.length !== 10 ||
  approved.some(
    (row) =>
      row.houseId === FORBIDDEN_ID ||
      SKIP_HOUSE_IDS.includes(row.houseId) ||
      !PHASE_4C_ALLOWED_HOUSE_IDS.includes(row.houseId)
  )
) {
  throw new Error("STOP. Approved set is not exactly the frozen 10-ID allow-list.");
}

const require = createRequire(resolve("functions/package.json"));
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");

const app = initializeApp({
  credential: applicationDefault(),
  projectId,
});
const db = getFirestore(app);

const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  mode: "phase-4c-verified-migration",
  totalCandidates: 10,
  successfullyCopied: [],
  successfullyVerified: [],
  successfullyStripped: [],
  skipped: [{ houseId: FORBIDDEN_ID, reason: "no_contact_data" }],
  failed: [],
  unexpected: [],
  beforeAfter: [],
  stopped: false,
  stripPerformed: false,
  paymentSettingsChanged: false,
  clickpesaContacted: false,
  deployed: false,
};

function maskRow(row) {
  return {
    ...row,
    phone: row.phone != null ? maskContactValue(row.phone) : undefined,
    whatsapp: row.whatsapp != null ? maskContactValue(row.whatsapp) : undefined,
  };
}

async function readPaymentSettings() {
  const snap = await db.collection("appConfig").doc("paymentSettings").get();
  if (!snap.exists) {
    return null;
  }
  const data = snap.data() || {};
  return {
    provider: data.provider ?? null,
    acceptingPayments: data.acceptingPayments ?? null,
    enforcementEnabled: data.enforcementEnabled ?? null,
  };
}

const paymentSettingsBefore = await readPaymentSettings();

const approvedIds = approved.map((row) => row.houseId);
console.log("PHASE 4C — APPROVED HOUSE IDS (explicit operator approval already given)");
console.log(approvedIds.join("\n"));

console.log("PHASE 4C — PREFLIGHT RE-READ");
const liveRows = [];
for (const row of approved) {
  const houseSnap = await db.collection("houses").doc(row.houseId).get();
  const contactSnap = await db.collection(LISTING_CONTACTS_COLLECTION).doc(row.houseId).get();
  liveRows.push({
    approved: row,
    house: rawHouseData(houseSnap),
    listingContactExists: contactSnap.exists,
  });
}
const preflight = verifyPreflightBatch(approved, liveRows);
if (!preflight.ok) {
  report.failed.push({
    houseId: preflight.houseId || "",
    phase: "preflight",
    reason: preflight.reason,
  });
  report.stopped = true;
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  throw new Error(`STOP. Preflight failed: ${preflight.reason}`);
}

const skippedContact = await db.collection(LISTING_CONTACTS_COLLECTION).doc(FORBIDDEN_ID).get();
if (skippedContact.exists) {
  report.unexpected.push({
    houseId: FORBIDDEN_ID,
    reason: "skipped_house_unexpectedly_has_listing_contacts",
  });
  report.stopped = true;
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  throw new Error("STOP. Forbidden house already has listingContacts.");
}

console.log("PHASE 4C — COPY ONLY");
console.log(`Project: ${projectId}`);
console.log(`Candidates: ${approved.length}`);

for (const row of approved) {
  if (!PHASE_4C_ALLOWED_HOUSE_IDS.includes(row.houseId) || row.houseId === FORBIDDEN_ID) {
    report.failed.push({ houseId: row.houseId, phase: "copy", reason: "id_not_in_frozen_allow_list" });
    report.stopped = true;
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    throw new Error(`STOP. Refusing copy outside frozen allow-list: ${row.houseId}`);
  }
  const houseRef = db.collection("houses").doc(row.houseId);
  const contactRef = db.collection(LISTING_CONTACTS_COLLECTION).doc(row.houseId);
  const houseSnap = await houseRef.get();
  const contactSnap = await contactRef.get();
  const house = rawHouseData(houseSnap);
  const pre = verifyCopyPreconditions({
    approved: row,
    house,
    listingContactExists: contactSnap.exists,
  });
  if (!pre.ok) {
    report.failed.push({ houseId: row.houseId, phase: "precopy", reason: pre.reason });
    report.stopped = true;
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    throw new Error(`STOP. Precopy failed for ${row.houseId}: ${pre.reason}`);
  }

  const payload = {
    ...buildVerifiedListingContactWrite(row),
    updatedAt: FieldValue.serverTimestamp(),
  };
  await contactRef.create(payload);

  const copiedSnap = await contactRef.get();
  const copied = copiedSnap.exists ? copiedSnap.data() : null;
  const copiedCheck = verifyCopiedListingContact({
    approved: row,
    listingContact: copied,
    listingContactId: copiedSnap.id,
  });
  if (!copiedCheck.ok) {
    report.failed.push({
      houseId: row.houseId,
      phase: "copy-verify",
      reason: copiedCheck.reason,
    });
    report.stopped = true;
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    throw new Error(`STOP. Copy verify failed for ${row.houseId}: ${copiedCheck.reason}`);
  }

  report.successfullyCopied.push({
    houseId: row.houseId,
    phone: row.phone,
    whatsapp: row.whatsapp,
    ownerId: row.ownerId,
  });
  console.log(`Copied and verified ${row.houseId}`);
}

console.log("PHASE 4C — SECOND VERIFICATION PASS");
const stripSnapshots = [];
for (const row of approved) {
  const houseSnap = await db.collection("houses").doc(row.houseId).get();
  const contactSnap = await db.collection(LISTING_CONTACTS_COLLECTION).doc(row.houseId).get();
  const house = rawHouseData(houseSnap);
  const listingContact = contactSnap.exists ? contactSnap.data() : null;
  const check = verifyReadyToStrip({
    approved: row,
    house,
    listingContact,
    listingContactId: contactSnap.id,
  });
  if (!check.ok) {
    report.failed.push({
      houseId: row.houseId,
      phase: "second-verify",
      reason: check.reason,
    });
    report.stopped = true;
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    throw new Error(`STOP. Second verify failed for ${row.houseId}: ${check.reason}`);
  }
  report.successfullyVerified.push({ houseId: row.houseId });
  stripSnapshots.push({
    approved: row,
    beforeNonContact: snapshotNonContactHouseFields(house),
  });
}

if (report.successfullyVerified.length !== 10) {
  report.stopped = true;
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  throw new Error("STOP. Not all 10 records passed second verification.");
}

console.log("PHASE 4C — STRIP LEGACY PUBLIC CONTACT FIELDS");
const stripBatch = db.batch();
for (const item of stripSnapshots) {
  if (
    item.approved.houseId === FORBIDDEN_ID ||
    !PHASE_4C_ALLOWED_HOUSE_IDS.includes(item.approved.houseId)
  ) {
    report.unexpected.push({
      houseId: item.approved.houseId,
      reason: "forbidden_id_reached_strip",
    });
    report.stopped = true;
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    throw new Error("STOP. Forbidden house reached strip phase.");
  }
  stripBatch.update(
    db.collection("houses").doc(item.approved.houseId),
    stripLegacyHouseFieldDeletes(FieldValue)
  );
}
await stripBatch.commit();

console.log("PHASE 4C — FINAL VERIFICATION");
for (const item of stripSnapshots) {
  const houseSnap = await db.collection("houses").doc(item.approved.houseId).get();
  const contactSnap = await db.collection(LISTING_CONTACTS_COLLECTION).doc(item.approved.houseId).get();
  const house = rawHouseData(houseSnap);
  const listingContact = contactSnap.exists ? contactSnap.data() : null;
  const check = verifyHouseStripped({
    approved: item.approved,
    house,
    listingContact,
    listingContactId: contactSnap.id,
    beforeNonContact: item.beforeNonContact,
  });
  if (!check.ok) {
    report.failed.push({
      houseId: item.approved.houseId,
      phase: "final-verify",
      reason: check.reason,
    });
    report.stopped = true;
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    throw new Error(`STOP. Final verify failed for ${item.approved.houseId}: ${check.reason}`);
  }
  report.successfullyStripped.push({
    houseId: item.approved.houseId,
    removed: STRIP_LEGACY_HOUSE_FIELDS.filter((field) =>
      item.beforeNonContact ? true : false
    ),
    beforeContact: {
      phone: maskContactValue(item.approved.phone),
      whatsapp: maskContactValue(item.approved.whatsapp),
    },
    afterHouseHasPhone: Object.prototype.hasOwnProperty.call(house || {}, "phone"),
    afterHouseHasWhatsapp: Object.prototype.hasOwnProperty.call(house || {}, "whatsapp"),
    afterHouseHasOwnerEmail: Object.prototype.hasOwnProperty.call(house || {}, "ownerEmail"),
    listingContactsStillPresent: Boolean(listingContact?.phone || listingContact?.whatsapp),
  });
  report.beforeAfter.push({
    houseId: item.approved.houseId,
    before: {
      phone: maskContactValue(item.approved.phone),
      whatsapp: maskContactValue(item.approved.whatsapp),
    },
    afterHouse: {
      phone: house?.phone,
      whatsapp: house?.whatsapp,
      ownerEmail: house?.ownerEmail,
    },
    afterListingContacts: {
      phone: maskContactValue(listingContact?.phone),
      whatsapp: maskContactValue(listingContact?.whatsapp),
    },
    unrelatedFieldsUnchanged: true,
  });
}

const skippedHouse = await db.collection("houses").doc(FORBIDDEN_ID).get();
if (skippedHouse.exists) {
  const skippedContactAfter = await db.collection(LISTING_CONTACTS_COLLECTION).doc(FORBIDDEN_ID).get();
  if (skippedContactAfter.exists) {
    report.unexpected.push({
      houseId: FORBIDDEN_ID,
      reason: "skipped_house_unexpectedly_has_listing_contacts",
    });
  }
}

const paymentSettingsAfter = await readPaymentSettings();
report.paymentSettingsBefore = paymentSettingsBefore;
report.paymentSettingsAfter = paymentSettingsAfter;
report.paymentSettingsChanged =
  JSON.stringify(paymentSettingsBefore) !== JSON.stringify(paymentSettingsAfter);
report.stripPerformed = true;
report.codePaymentDefaults = {
  provider: PAYMENT_SYSTEM_DEFAULTS.provider,
  acceptingPayments: PAYMENT_SYSTEM_DEFAULTS.acceptingPayments,
  enforcementEnabled: PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled,
};

if (report.paymentSettingsChanged) {
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  throw new Error("STOP. Payment settings changed unexpectedly.");
}

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

console.log("PHASE 4C COMPLETE");
console.log(`Copied: ${report.successfullyCopied.length}`);
console.log(`Verified: ${report.successfullyVerified.length}`);
console.log(`Stripped: ${report.successfullyStripped.length}`);
console.log(`Skipped: ${report.skipped.length}`);
console.log(`Failed: ${report.failed.length}`);
console.log(`Unexpected: ${report.unexpected.length}`);
console.log(`Payment settings changed: ${report.paymentSettingsChanged}`);
console.log(`Protected report: ${REPORT_PATH}`);
console.log(JSON.stringify({
  successfullyCopied: report.successfullyCopied.map(maskRow),
  successfullyVerified: report.successfullyVerified,
  successfullyStripped: report.successfullyStripped,
  skipped: report.skipped,
  failed: report.failed,
  unexpected: report.unexpected,
  beforeAfter: report.beforeAfter,
}, null, 2));
