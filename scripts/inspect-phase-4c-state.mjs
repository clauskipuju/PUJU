/**
 * READ-ONLY post-failure inspection. No writes.
 */
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { loadDotEnv } from "./lib/loadDotEnv.mjs";
import { LISTING_CONTACTS_COLLECTION } from "../functions/lib/payments/constants.js";
import { PHASE_4C_ALLOWED_HOUSE_IDS } from "../src/utils/payments/listingContactVerifiedMigration.js";
import { maskContactValue } from "../src/utils/payments/listingContactMigration.js";

const env = loadDotEnv();
const require = createRequire(resolve("functions/package.json"));
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const app = initializeApp({
  credential: applicationDefault(),
  projectId: env.VITE_FIREBASE_PROJECT_ID,
});
const db = getFirestore(app);
const STRIP = ["phone", "whatsapp", "ownerPhone", "ownerWhatsApp", "housePhone", "houseWhatsApp"];

for (const id of [...PHASE_4C_ALLOWED_HOUSE_IDS, "TfUbk4Ae2S50uG7cU1Ku"]) {
  const houseSnap = await db.collection("houses").doc(id).get();
  const contactSnap = await db.collection(LISTING_CONTACTS_COLLECTION).doc(id).get();
  const house = houseSnap.exists ? houseSnap.data() : null;
  const contact = contactSnap.exists ? contactSnap.data() : null;
  const houseKeys = house ? Object.keys(house) : [];
  console.log(JSON.stringify({
    houseId: id,
    houseExists: houseSnap.exists,
    listingContactsExists: contactSnap.exists,
    houseHas: Object.fromEntries(STRIP.map((f) => [f, Object.prototype.hasOwnProperty.call(house || {}, f)])),
    houseOwnerEmailPresent: Object.prototype.hasOwnProperty.call(house || {}, "ownerEmail"),
    houseOwnerEmailMasked: house?.ownerEmail ? "[present]" : "",
    contactPhone: maskContactValue(contact?.phone),
    contactWhatsapp: maskContactValue(contact?.whatsapp),
    houseKeys,
  }));
}
const settings = await db.collection("appConfig").doc("paymentSettings").get();
console.log(JSON.stringify({
  paymentSettingsExists: settings.exists,
  paymentSettings: settings.exists ? {
    provider: settings.data()?.provider ?? null,
    acceptingPayments: settings.data()?.acceptingPayments ?? null,
    enforcementEnabled: settings.data()?.enforcementEnabled ?? null,
  } : null,
}));
