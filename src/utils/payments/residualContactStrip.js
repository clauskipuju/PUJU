import { SENSITIVE_LISTING_CONTACT_FIELDS } from "./listingContacts.js";

export const RESIDUAL_CONTACT_STRIP_FIELDS = Object.freeze([
  ...SENSITIVE_LISTING_CONTACT_FIELDS,
]);

export const PRIMARY_HOUSE_CONTACT_FIELDS = Object.freeze([
  "phone",
  "whatsapp",
  "ownerPhone",
  "ownerWhatsApp",
  "housePhone",
  "houseWhatsApp",
  "phoneNumber",
  "contactNumber",
  "contact",
  "mobile",
  "msisdn",
]);

function hasOwnKey(data, field) {
  return Boolean(data) && Object.prototype.hasOwnProperty.call(data, field);
}

export function presentResidualContactFields(data = {}) {
  return RESIDUAL_CONTACT_STRIP_FIELDS.filter((field) => hasOwnKey(data, field));
}

export function presentPrimaryHouseContactFields(data = {}) {
  return PRIMARY_HOUSE_CONTACT_FIELDS.filter((field) => hasOwnKey(data, field));
}

export function presentNonEmptyPrimaryHouseContactFields(data = {}) {
  return PRIMARY_HOUSE_CONTACT_FIELDS.filter(
    (field) => hasOwnKey(data, field) && String(data[field] || "").trim().length > 0
  );
}

export function listingContactIsUsable(listingContact) {
  if (!listingContact || typeof listingContact !== "object") {
    return false;
  }
  return (
    String(listingContact.phone || "").trim().length > 0 ||
    String(listingContact.whatsapp || "").trim().length > 0
  );
}

/**
 * Plan a single-house residual strip. Never deletes listingContacts.
 * Idempotent: clean houses return action "noop".
 * Empty contact keys may be deleted without listingContacts because they
 * hold no usable number; non-empty primary values require a usable copy.
 */
export function planHouseResidualContactStrip({
  houseId = "",
  house = {},
  listingContact = null,
  listingContactExists = false,
} = {}) {
  const id = String(houseId || house?.id || "").trim();
  const fieldsToRemove = presentResidualContactFields(house);
  const primaryFields = presentPrimaryHouseContactFields(house);
  const nonEmptyPrimaryFields = presentNonEmptyPrimaryHouseContactFields(house);
  const nonContactKeys = Object.keys(house || {}).filter(
    (key) => key !== "id" && !RESIDUAL_CONTACT_STRIP_FIELDS.includes(key)
  );

  if (!id) {
    return {
      collection: "houses",
      docId: "",
      action: "reject",
      reason: "missing_house_id",
      fieldsToRemove: [],
      preservedKeys: nonContactKeys,
      listingContactsTouched: false,
    };
  }

  if (fieldsToRemove.length === 0) {
    return {
      collection: "houses",
      docId: id,
      action: "noop",
      reason: "already_clean",
      fieldsToRemove: [],
      preservedKeys: nonContactKeys,
      listingContactsTouched: false,
      listingContactExists: Boolean(listingContactExists),
    };
  }

  if (nonEmptyPrimaryFields.length > 0 && !listingContactIsUsable(listingContact)) {
    return {
      collection: "houses",
      docId: id,
      action: "blocked",
      reason: listingContactExists
        ? "listing_contacts_empty_primary_still_on_house"
        : "listing_contacts_missing_primary_still_on_house",
      fieldsToRemove,
      primaryFields,
      nonEmptyPrimaryFields,
      preservedKeys: nonContactKeys,
      listingContactsTouched: false,
      listingContactExists: Boolean(listingContactExists),
    };
  }

  return {
    collection: "houses",
    docId: id,
    action: "would_strip",
    reason:
      nonEmptyPrimaryFields.length === 0 && primaryFields.length > 0
        ? "empty_residual_contact_keys"
        : "residual_public_contact_fields",
    fieldsToRemove,
    primaryFields,
    nonEmptyPrimaryFields,
    preservedKeys: nonContactKeys,
    listingContactsTouched: false,
    listingContactExists: Boolean(listingContactExists),
    listingContactUsable: listingContactIsUsable(listingContact),
  };
}

/**
 * Plan a requestResponse residual strip. Tenant profile fields that are
 * not listing-contact aliases are preserved.
 */
export function planRequestResponseResidualContactStrip({
  responseId = "",
  response = {},
} = {}) {
  const id = String(responseId || response?.id || "").trim();
  const fieldsToRemove = presentResidualContactFields(response);
  const preservedKeys = Object.keys(response || {}).filter(
    (key) => key !== "id" && !RESIDUAL_CONTACT_STRIP_FIELDS.includes(key)
  );

  if (!id) {
    return {
      collection: "requestResponses",
      docId: "",
      action: "reject",
      reason: "missing_response_id",
      fieldsToRemove: [],
      preservedKeys: [],
    };
  }

  if (fieldsToRemove.length === 0) {
    return {
      collection: "requestResponses",
      docId: id,
      action: "noop",
      reason: "already_clean",
      fieldsToRemove: [],
      preservedKeys,
      tenantId: response.tenantId || "",
      ownerId: response.ownerId || "",
      houseId: response.houseId || "",
    };
  }

  return {
    collection: "requestResponses",
    docId: id,
    action: "would_strip",
    reason: "residual_listing_contact_fields",
    fieldsToRemove,
    preservedKeys,
    tenantId: response.tenantId || "",
    ownerId: response.ownerId || "",
    houseId: response.houseId || "",
  };
}

export function buildResidualContactStripDryRun({
  houses = [],
  listingContactsById = {},
  requestResponses = [],
} = {}) {
  const housePlans = [];
  const responsePlans = [];

  for (const house of houses) {
    const houseId = String(house?.id || "").trim();
    const listingContact = listingContactsById[houseId] || null;
    housePlans.push(
      planHouseResidualContactStrip({
        houseId,
        house,
        listingContact,
        listingContactExists: Object.prototype.hasOwnProperty.call(
          listingContactsById,
          houseId
        ),
      })
    );
  }

  for (const response of requestResponses) {
    responsePlans.push(
      planRequestResponseResidualContactStrip({
        responseId: response?.id,
        response,
      })
    );
  }

  const summarize = (plans) => ({
    scanned: plans.length,
    wouldStrip: plans.filter((plan) => plan.action === "would_strip"),
    blocked: plans.filter((plan) => plan.action === "blocked"),
    clean: plans.filter((plan) => plan.action === "noop"),
    rejected: plans.filter((plan) => plan.action === "reject"),
  });

  const housesSummary = summarize(housePlans);
  const responsesSummary = summarize(responsePlans);
  const fieldCounts = {};
  for (const plan of [...housesSummary.wouldStrip, ...responsesSummary.wouldStrip]) {
    for (const field of plan.fieldsToRemove) {
      fieldCounts[field] = (fieldCounts[field] || 0) + 1;
    }
  }

  return {
    mode: "dry-run",
    readOnly: true,
    applied: false,
    stripPublicFields: false,
    listingContactsDeleted: false,
    productionDataChanged: false,
    fields: [...RESIDUAL_CONTACT_STRIP_FIELDS],
    houses: {
      scanned: housesSummary.scanned,
      wouldStripCount: housesSummary.wouldStrip.length,
      blockedCount: housesSummary.blocked.length,
      cleanCount: housesSummary.clean.length,
      wouldStrip: housesSummary.wouldStrip,
      blocked: housesSummary.blocked,
      clean: housesSummary.clean.map((plan) => plan.docId),
    },
    requestResponses: {
      scanned: responsesSummary.scanned,
      wouldStripCount: responsesSummary.wouldStrip.length,
      cleanCount: responsesSummary.clean.length,
      wouldStrip: responsesSummary.wouldStrip,
      clean: responsesSummary.clean.map((plan) => plan.docId),
    },
    fieldsThatWouldBeRemovedCounts: fieldCounts,
    migrationPlan: [
      "1. Dry-run only in Phase 6H (this report).",
      "2. Do not execute until explicit approval.",
      "3. Never delete or rewrite listingContacts documents.",
      "4. For houses marked would_strip: FieldValue.delete() only residual contact keys.",
      "5. For houses marked blocked: copy usable contact into listingContacts first, then strip.",
      "6. For requestResponses marked would_strip: FieldValue.delete() only residual listing-contact keys.",
      "7. Preserve all non-contact listing and offer fields.",
      "8. Re-run dry-run after execute; expect wouldStripCount = 0.",
    ],
  };
}

export function buildResidualContactStripPatch(fieldsToRemove, deleteFieldFn) {
  const patch = {};
  for (const field of fieldsToRemove || []) {
    if (RESIDUAL_CONTACT_STRIP_FIELDS.includes(field)) {
      patch[field] = deleteFieldFn();
    }
  }
  return patch;
}
