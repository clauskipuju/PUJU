/**
 * DRY-RUN listing contact migration planner.
 *
 * Read-only. Compares public houses to listingContacts/{houseId}.
 * This script does NOT write, strip, delete, or apply.
 *
 * Usage:
 *   node scripts/migrate-listing-contacts.mjs
 *
 * Apply is refused until an explicit later approval step.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp } from "firebase/app";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
} from "firebase/firestore";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import { LISTING_CONTACTS_COLLECTION } from "../functions/lib/payments/constants.js";
import { PAYMENT_SYSTEM_DEFAULTS } from "../functions/lib/payments/constants.js";
import { buildListingContactDryRunReport } from "../src/utils/payments/listingContactMigration.js";

const REPORT_PATH = resolve("scripts/listing-contacts-migration-report.json");
const APPLY = process.argv.includes("--apply");

if (APPLY) {
  throw new Error(
    "Refusing to apply listing-contact migration. Dry-run only. Wait for explicit approval."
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
const houses = snapshot.docs.map((houseDoc) => {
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
for (const house of houses) {
  try {
    const contactSnap = await getDoc(doc(db, LISTING_CONTACTS_COLLECTION, house.id));
    if (contactSnap.exists()) {
      const data = contactSnap.data() || {};
      listingContactsById[house.id] = {
        phone: data.phone || "",
        whatsapp: data.whatsapp || "",
      };
    }
  } catch (error) {
    listingContactsById[house.id] = {
      unread: true,
      reason: error?.code || error?.message || "listing_contacts_unread",
    };
  }
}

const summary = buildListingContactDryRunReport(houses, listingContactsById);
const report = {
  generatedAt: new Date().toISOString(),
  projectId,
  readOnly: true,
  migrationExecuted: false,
  productionDataChanged: false,
  deployed: false,
  clickpesaContacted: false,
  credentialsAdded: false,
  acceptingPayments: PAYMENT_SYSTEM_DEFAULTS.acceptingPayments,
  enforcementEnabled: PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled,
  provider: PAYMENT_SYSTEM_DEFAULTS.provider,
  readScope:
    "Client-readable houses only (approved or legacy without moderationStatus). Unpublished houses are not listed by public rules. listingContacts are read one document at a time; collection list is denied.",
  ...summary,
  nextSteps: [
    "Review wouldCopy, mismatched, and duplicateOrSuspicious.",
    "Do not strip houses.phone or houses.whatsapp until a verified copy exists.",
    "Do not run --apply until the operator explicitly approves.",
  ],
};

writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

function printSection(title, value) {
  console.log("");
  console.log(`== ${title} ==`);
  if (typeof value === "number") {
    console.log(String(value));
    return;
  }
  console.log(JSON.stringify(value, null, 2));
}

console.log("DRY-RUN listing contact migration");
console.log(`Project: ${projectId}`);
console.log(`Mode: ${report.mode}`);
console.log(`Read-only: ${report.readOnly}`);
console.log(`Applied: ${report.applied}`);
console.log(`Strip public fields: ${report.stripPublicFields}`);
console.log(`Provider: ${report.provider}`);
console.log(`acceptingPayments: ${report.acceptingPayments}`);
console.log(`enforcementEnabled: ${report.enforcementEnabled}`);
printSection("1. Total listings containing phone/WhatsApp", {
  totalListingsRead: report.totalListings,
  containingPhoneOrWhatsapp: report.listingsContainingPhoneOrWhatsapp,
  listings: report.containingPhoneOrWhatsapp,
});
printSection("2. Listings missing phone and/or WhatsApp", {
  missingPhone: report.listingsMissingPhone,
  missingWhatsapp: report.listingsMissingWhatsapp,
  missingBoth: report.listingsMissingPhoneAndWhatsapp,
  missingPhoneIds: report.missingPhone,
  missingWhatsappIds: report.missingWhatsapp,
  missingBothIds: report.missingBoth,
});
printSection("3. Already in listingContacts", {
  count: report.listingsAlreadyInListingContacts,
  exactMatch: report.listingsAlreadyExactMatch,
  listingContactsOnly: report.listingContactsOnly,
  records: report.alreadyInListingContacts,
});
printSection("4. Mismatched contact information", {
  count: report.listingsWithMismatch,
  records: report.mismatched,
});
printSection("5. Duplicate or suspicious contact records", report.duplicateOrSuspicious);
printSection("6. Records that WOULD be copied", {
  count: report.copyCandidateCount,
  records: report.wouldCopy,
});
printSection("7. Legacy fields that would be removed LATER (not now)", {
  fields: report.laterStripFields,
  alsoIfPresent: report.laterStripAlsoIfPresent,
  records: report.wouldStripLater,
});
printSection("8. Records that should NOT be migrated", {
  count: report.doNotMigrateCount,
  unreadListingContacts: report.unreadListingContacts,
  records: report.doNotMigrate,
});
console.log("");
console.log(`Local report written: ${REPORT_PATH}`);
console.log("No production data was written, stripped, or deleted.");
