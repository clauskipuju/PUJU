import { LISTING_CONTACTS_COLLECTION } from "../../../functions/lib/payments/constants.js";

export const SENSITIVE_LISTING_CONTACT_FIELDS = [
  "phone",
  "whatsapp",
  "ownerPhone",
  "ownerWhatsApp",
  "housePhone",
  "houseWhatsApp",
  "ownerEmail",
  "phoneNumber",
  "contactNumber",
  "contact",
  "mobile",
  "email",
  "msisdn",
  "owner_email",
];

export function omitSensitiveContactFromListing(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return data;
  }

  const rest = { ...data };
  for (const field of SENSITIVE_LISTING_CONTACT_FIELDS) {
    delete rest[field];
  }
  return rest;
}

export function publicHouseOmitsSensitiveContact(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return true;
  }
  return SENSITIVE_LISTING_CONTACT_FIELDS.every((field) => !(field in data));
}

export function publicHouseContactDeletePatch(deleteFieldFn) {
  const patch = {};
  for (const field of SENSITIVE_LISTING_CONTACT_FIELDS) {
    patch[field] = deleteFieldFn();
  }
  return patch;
}

export function sanitizePublicListings(houses = []) {
  return (houses || []).map((house) => omitSensitiveContactFromListing(house));
}

export function buildListingContactRecord({ phone = "", whatsapp = "" } = {}) {
  return {
    phone: String(phone || "").trim(),
    whatsapp: String(whatsapp || "").trim(),
  };
}

export function omitOwnerContactFromOffer(data) {
  return omitSensitiveContactFromListing(data);
}

export async function upsertListingContact(
  dbImpl,
  { setDoc, doc, serverTimestamp },
  houseId,
  contact
) {
  const id = String(houseId || "").trim();
  if (!id) {
    return { ok: false, reason: "houseId_required" };
  }

  await setDoc(
    doc(dbImpl, LISTING_CONTACTS_COLLECTION, id),
    {
      ...buildListingContactRecord(contact),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { ok: true, reason: null };
}
