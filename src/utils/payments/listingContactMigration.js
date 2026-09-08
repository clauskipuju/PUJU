import { buildListingContactRecord } from "./listingContacts.js";
import { normalizeTanzaniaMsisdn } from "../../../functions/lib/payments/tanzaniaPhone.js";

export const LEGACY_HOUSE_CONTACT_FIELDS = [
  "phone",
  "whatsapp",
  "ownerPhone",
  "ownerWhatsApp",
  "housePhone",
  "houseWhatsApp",
  "ownerEmail",
];

export function planListingContactCopy(house) {
  const houseId = String(house?.id || "").trim();
  const contact = buildListingContactRecord({
    phone: house?.phone,
    whatsapp: house?.whatsapp,
  });

  if (!houseId) {
    return { ok: false, reason: "missing_house_id", houseId: "", contact };
  }

  if (!contact.phone && !contact.whatsapp) {
    return { ok: false, reason: "no_contact_fields", houseId, contact };
  }

  return { ok: true, reason: null, houseId, contact };
}

export function verifyListingContactCopy(house, listingContact) {
  const planned = planListingContactCopy(house);
  if (!planned.ok) {
    return { ok: false, reason: planned.reason };
  }

  const copied = buildListingContactRecord(listingContact);
  if (copied.phone !== planned.contact.phone) {
    return { ok: false, reason: "phone_mismatch" };
  }
  if (copied.whatsapp !== planned.contact.whatsapp) {
    return { ok: false, reason: "whatsapp_mismatch" };
  }

  return { ok: true, reason: null };
}

export function canStripPublicHouseContact(house, listingContact) {
  const verified = verifyListingContactCopy(house, listingContact);
  if (!verified.ok) {
    return { ok: false, reason: verified.reason };
  }
  return { ok: true, reason: null };
}

export function summarizeListingContactMigration(houses = []) {
  const planned = [];
  const skipped = [];

  for (const house of houses) {
    const plan = planListingContactCopy(house);
    if (plan.ok) {
      planned.push(plan);
    } else {
      skipped.push(plan);
    }
  }

  return {
    total: houses.length,
    copyCandidates: planned.length,
    skipped: skipped.length,
    planned,
    skippedRecords: skipped,
  };
}

function hasValue(value) {
  return String(value || "").trim().length > 0;
}

function presentLegacyFields(house = {}) {
  return LEGACY_HOUSE_CONTACT_FIELDS.filter((field) => hasValue(house[field]));
}

function contactSuspicionReasons(contact) {
  const reasons = [];
  if (contact.phone) {
    const phone = normalizeTanzaniaMsisdn(contact.phone);
    if (!phone.ok) {
      reasons.push("invalid_phone");
    }
  }
  if (contact.whatsapp) {
    const whatsapp = normalizeTanzaniaMsisdn(contact.whatsapp);
    if (!whatsapp.ok) {
      reasons.push("invalid_whatsapp");
    }
  }
  return reasons;
}

function normalizedKey(value) {
  return normalizeTanzaniaMsisdn(value).msisdn || String(value || "").replace(/\D/g, "");
}

export function buildListingContactDryRunReport(houses = [], listingContactsById = {}) {
  const containingPhoneOrWhatsapp = [];
  const missingPhone = [];
  const missingWhatsapp = [];
  const missingBoth = [];
  const alreadyInListingContacts = [];
  const mismatched = [];
  const wouldCopy = [];
  const wouldStripLater = [];
  const doNotMigrate = [];
  const unreadListingContacts = [];
  const alreadyExactMatch = [];
  const listingContactsOnly = [];

  for (const house of houses) {
    const houseId = String(house?.id || "").trim();
    const planned = planListingContactCopy(house);
    const houseContact = planned.contact;
    const legacyFields = presentLegacyFields(house);
    const existingEntry = listingContactsById[houseId];
    const existingUnread = existingEntry?.unread === true;
    const existing = existingUnread
      ? null
      : existingEntry
        ? buildListingContactRecord(existingEntry)
        : null;
    const existingHasContact = Boolean(existing?.phone || existing?.whatsapp);
    const houseHasContact = Boolean(houseContact.phone || houseContact.whatsapp);

    if (existingUnread) {
      unreadListingContacts.push({
        houseId,
        reason: existingEntry.reason || "listing_contacts_unread",
      });
    }

    if (houseHasContact) {
      containingPhoneOrWhatsapp.push({
        houseId,
        phone: houseContact.phone,
        whatsapp: houseContact.whatsapp,
        legacyFields,
      });
    }

    if (!houseContact.phone) {
      missingPhone.push(houseId);
    }
    if (!houseContact.whatsapp) {
      missingWhatsapp.push(houseId);
    }
    if (!houseContact.phone && !houseContact.whatsapp) {
      missingBoth.push(houseId);
    }

    if (existingHasContact) {
      alreadyInListingContacts.push({
        houseId,
        listingContact: existing,
        houseContact,
      });
    }

    if (existingHasContact && !houseHasContact) {
      listingContactsOnly.push({
        houseId,
        listingContact: existing,
        reason: "listing_contacts_already_private_house_has_no_public_contact",
      });
    }

    const suspicion = contactSuspicionReasons(houseContact);
    const row = {
      houseId,
      houseContact,
      listingContact: existing,
      legacyFields,
      suspicion,
    };

    if (!houseId) {
      doNotMigrate.push({
        ...row,
        action: "skip",
        reason: "missing_house_id",
      });
      continue;
    }

    if (existingUnread) {
      doNotMigrate.push({
        ...row,
        action: "skip",
        reason: "listing_contacts_unread",
      });
      continue;
    }

    if (!houseHasContact) {
      doNotMigrate.push({
        ...row,
        action: "skip",
        reason: existingHasContact
          ? "no_public_house_contact_listing_contacts_already_present"
          : "no_contact_fields",
      });
      continue;
    }

    if (existingHasContact) {
      const verified = verifyListingContactCopy(house, existing);
      if (verified.ok) {
        alreadyExactMatch.push(row);
        wouldStripLater.push({
          houseId,
          fields: legacyFields.filter((field) => field === "phone" || field === "whatsapp"),
          reason: "verified_copy_already_exists",
        });
        continue;
      }

      mismatched.push({
        houseId,
        houseContact,
        listingContact: existing,
        reason: verified.reason,
      });
      doNotMigrate.push({
        ...row,
        action: "skip",
        reason: verified.reason,
      });
      continue;
    }

    wouldCopy.push({
      houseId,
      contact: houseContact,
      legacyFields,
      suspicion,
    });
    wouldStripLater.push({
      houseId,
      fields: ["phone", "whatsapp"].filter((field) => hasValue(house[field])),
      reason: "after_verified_copy_only",
    });
  }

  const phoneGroups = new Map();
  const whatsappGroups = new Map();
  for (const item of containingPhoneOrWhatsapp) {
    if (item.phone) {
      const key = normalizedKey(item.phone) || item.phone;
      phoneGroups.set(key, [...(phoneGroups.get(key) || []), item.houseId]);
    }
    if (item.whatsapp) {
      const key = normalizedKey(item.whatsapp) || item.whatsapp;
      whatsappGroups.set(key, [...(whatsappGroups.get(key) || []), item.houseId]);
    }
  }

  const duplicatePhone = [...phoneGroups.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([value, houseIds]) => ({ value, houseIds }));
  const duplicateWhatsapp = [...whatsappGroups.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([value, houseIds]) => ({ value, houseIds }));
  const suspicious = wouldCopy
    .filter((item) => item.suspicion.length > 0)
    .map((item) => ({
      houseId: item.houseId,
      contact: item.contact,
      suspicion: item.suspicion,
    }));

  return {
    mode: "dry-run",
    stripPublicFields: false,
    applied: false,
    totalListings: houses.length,
    listingsContainingPhoneOrWhatsapp: containingPhoneOrWhatsapp.length,
    listingsMissingPhone: missingPhone.length,
    listingsMissingWhatsapp: missingWhatsapp.length,
    listingsMissingPhoneAndWhatsapp: missingBoth.length,
    listingsAlreadyInListingContacts: alreadyInListingContacts.length,
    listingsWithMismatch: mismatched.length,
    listingsAlreadyExactMatch: alreadyExactMatch.length,
    copyCandidateCount: wouldCopy.length,
    doNotMigrateCount: doNotMigrate.length,
    unreadListingContactsCount: unreadListingContacts.length,
    containingPhoneOrWhatsapp,
    missingPhone,
    missingWhatsapp,
    missingBoth,
    alreadyInListingContacts,
    alreadyExactMatch,
    listingContactsOnly,
    mismatched,
    wouldCopy,
    wouldStripLater,
    doNotMigrate,
    unreadListingContacts,
    duplicateOrSuspicious: {
      duplicatePhone,
      duplicateWhatsapp,
      invalidOrSuspiciousCopyCandidates: suspicious,
    },
    laterStripFields: ["houses.phone", "houses.whatsapp"],
    laterStripAlsoIfPresent: LEGACY_HOUSE_CONTACT_FIELDS.filter(
      (field) => field !== "phone" && field !== "whatsapp"
    ).map((field) => `houses.${field}`),
  };
}

export const PRIVILEGED_AUDIT_CATEGORIES = [
  "SAFE_TO_COPY",
  "ALREADY_MATCHED",
  "MISMATCH",
  "MISSING_SOURCE",
  "INVALID_SUSPICIOUS",
  "NO_CONTACT",
  "OWNERSHIP_MISMATCH",
];

export function maskContactValue(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  if (raw.length <= 6) {
    return `${raw.slice(0, 1)}***${raw.slice(-1)}`;
  }
  return `${raw.slice(0, 3)}***${raw.slice(-3)}`;
}

export function maskContactRecord(contact = {}) {
  const next = {};
  for (const [key, value] of Object.entries(contact || {})) {
    next[key] = typeof value === "string" ? maskContactValue(value) : value;
  }
  return next;
}

function resolveHouseContact(house = {}) {
  return buildListingContactRecord({
    phone: house.phone || house.ownerPhone || house.housePhone || "",
    whatsapp: house.whatsapp || house.ownerWhatsApp || house.houseWhatsApp || "",
  });
}

function listingVisibility(house = {}) {
  const status = String(house.moderationStatus || "").trim();
  if (!status) {
    return "legacy";
  }
  if (status === "approved") {
    return "published";
  }
  return "unpublished";
}

function ownershipFromListingContact(listingContact) {
  if (!listingContact || listingContact.unread) {
    return "";
  }
  return String(
    listingContact.ownerId ||
      listingContact.houseOwnerId ||
      listingContact.listingOwnerId ||
      ""
  ).trim();
}

function contactUsable(contact) {
  return Boolean(contact?.phone || contact?.whatsapp);
}

function contactsMatch(houseContact, listingContact) {
  return (
    String(houseContact.phone || "") === String(listingContact.phone || "") &&
    String(houseContact.whatsapp || "") === String(listingContact.whatsapp || "")
  );
}

export function classifyPrivilegedContactRow({
  house = null,
  listingContact = null,
} = {}) {
  const houseId = String(house?.id || "").trim();
  const houseContact = resolveHouseContact(house);
  const stored = listingContact && !listingContact.unread
    ? buildListingContactRecord(listingContact)
    : { phone: "", whatsapp: "" };
  const listingContactExists = Boolean(listingContact && !listingContact.unread);
  const listingHasContact = contactUsable(stored);
  const houseHasContact = contactUsable(houseContact);
  const houseOwnerId = String(house?.ownerId || "").trim();
  const listingOwnerId = ownershipFromListingContact(listingContact);
  const suspicion = contactSuspicionReasons(houseHasContact ? houseContact : stored);
  const legacyFields = presentLegacyFields(house);
  const visibility = listingVisibility(house);

  if (listingOwnerId && houseOwnerId && listingOwnerId !== houseOwnerId) {
    return {
      category: "OWNERSHIP_MISMATCH",
      houseId,
      visibility,
      houseOwnerId,
      listingOwnerId,
      houseContact,
      listingContact: stored,
      listingContactExists,
      legacyFields,
      suspicion,
      reason: "listing_contacts_owner_does_not_match_house_owner",
    };
  }

  if (houseHasContact && suspicion.length > 0) {
    return {
      category: "INVALID_SUSPICIOUS",
      houseId,
      visibility,
      houseOwnerId,
      listingOwnerId,
      houseContact,
      listingContact: stored,
      listingContactExists,
      legacyFields,
      suspicion,
      reason: suspicion.join(","),
    };
  }

  if (houseHasContact && listingHasContact && !contactsMatch(houseContact, stored)) {
    return {
      category: "MISMATCH",
      houseId,
      visibility,
      houseOwnerId,
      listingOwnerId,
      houseContact,
      listingContact: stored,
      listingContactExists,
      legacyFields,
      suspicion,
      reason: "house_and_listing_contacts_differ",
    };
  }

  if (houseHasContact && listingHasContact && contactsMatch(houseContact, stored)) {
    return {
      category: "ALREADY_MATCHED",
      houseId,
      visibility,
      houseOwnerId,
      listingOwnerId,
      houseContact,
      listingContact: stored,
      listingContactExists,
      legacyFields,
      suspicion,
      reason: "verified_exact_match",
    };
  }

  if (houseHasContact && !listingHasContact) {
    return {
      category: "SAFE_TO_COPY",
      houseId,
      visibility,
      houseOwnerId,
      listingOwnerId,
      houseContact,
      listingContact: stored,
      listingContactExists,
      legacyFields,
      suspicion,
      reason: listingContactExists
        ? "listing_contacts_exists_but_phone_whatsapp_empty"
        : "listing_contacts_missing",
    };
  }

  if (!houseHasContact && listingHasContact) {
    return {
      category: "MISSING_SOURCE",
      houseId,
      visibility,
      houseOwnerId,
      listingOwnerId,
      houseContact,
      listingContact: stored,
      listingContactExists,
      legacyFields,
      suspicion,
      reason: "listing_contacts_present_house_has_no_legacy_contact",
    };
  }

  return {
    category: "NO_CONTACT",
    houseId,
    visibility,
    houseOwnerId,
    listingOwnerId,
    houseContact,
    listingContact: stored,
    listingContactExists,
    legacyFields,
    suspicion,
    reason: "no_usable_contact_in_either_source",
  };
}

export function buildPrivilegedContactAudit({
  houses = [],
  listingContactsById = {},
} = {}) {
  const rows = [];
  const houseIds = new Set();

  for (const house of houses) {
    const houseId = String(house?.id || "").trim();
    if (houseId) {
      houseIds.add(houseId);
    }
    rows.push(
      classifyPrivilegedContactRow({
        house,
        listingContact: listingContactsById[houseId] || null,
      })
    );
  }

  const orphanedListingContacts = Object.entries(listingContactsById)
    .filter(([id, value]) => id && !houseIds.has(id) && value && value.unread !== true)
    .map(([id, value]) => ({
      houseId: id,
      listingContact: buildListingContactRecord(value),
      listingOwnerId: ownershipFromListingContact(value),
      reason: "listing_contacts_without_house",
    }));

  const categories = Object.fromEntries(
    PRIVILEGED_AUDIT_CATEGORIES.map((name) => [name, []])
  );
  for (const row of rows) {
    categories[row.category].push(row);
  }

  const phoneGroups = new Map();
  const whatsappGroups = new Map();
  for (const row of rows) {
    const contact = contactUsable(row.houseContact) ? row.houseContact : row.listingContact;
    if (contact.phone) {
      const key = normalizedKey(contact.phone) || contact.phone;
      phoneGroups.set(key, [...(phoneGroups.get(key) || []), row.houseId]);
    }
    if (contact.whatsapp) {
      const key = normalizedKey(contact.whatsapp) || contact.whatsapp;
      whatsappGroups.set(key, [...(whatsappGroups.get(key) || []), row.houseId]);
    }
  }

  const duplicatePhone = [...phoneGroups.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([value, houseIdsForValue]) => ({
      masked: maskContactValue(value),
      houseIds: houseIdsForValue,
      reviewOnly: true,
      note: "Same number on multiple listings is not automatically fraudulent.",
    }));
  const duplicateWhatsapp = [...whatsappGroups.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([value, houseIdsForValue]) => ({
      masked: maskContactValue(value),
      houseIds: houseIdsForValue,
      reviewOnly: true,
      note: "Same number on multiple listings is not automatically fraudulent.",
    }));

  const withLegacyFields = rows.filter((row) => row.legacyFields.length > 0);
  const withOwnerEmail = rows.filter((row) => row.legacyFields.includes("ownerEmail"));

  return {
    mode: "privileged-read-only",
    readOnly: true,
    applied: false,
    stripPublicFields: false,
    productionDataChanged: false,
    migrationPerformed: false,
    fieldsStripped: false,
    deployed: false,
    totalHousesScanned: houses.length,
    totalHousesWithLegacyContactFields: withLegacyFields.length,
    totalListingContactsFound: Object.values(listingContactsById).filter(
      (value) => value && value.unread !== true
    ).length,
    visibility: {
      published: rows.filter((row) => row.visibility === "published").length,
      legacy: rows.filter((row) => row.visibility === "legacy").length,
      unpublished: rows.filter((row) => row.visibility === "unpublished").length,
    },
    counts: {
      SAFE_TO_COPY: categories.SAFE_TO_COPY.length,
      ALREADY_MATCHED: categories.ALREADY_MATCHED.length,
      MISMATCH: categories.MISMATCH.length,
      MISSING_SOURCE: categories.MISSING_SOURCE.length,
      INVALID_SUSPICIOUS: categories.INVALID_SUSPICIOUS.length,
      NO_CONTACT: categories.NO_CONTACT.length,
      OWNERSHIP_MISMATCH: categories.OWNERSHIP_MISMATCH.length,
      orphanedListingContacts: orphanedListingContacts.length,
      duplicatePhoneGroups: duplicatePhone.length,
      duplicateWhatsappGroups: duplicateWhatsapp.length,
      housesWithOwnerEmail: withOwnerEmail.length,
    },
    categories,
    orphanedListingContacts,
    duplicatePhone,
    duplicateWhatsapp,
    housesWithOwnerEmail: withOwnerEmail.map((row) => row.houseId),
    housesWithOtherLegacyFields: withLegacyFields
      .filter((row) => row.legacyFields.some((field) => field !== "phone" && field !== "whatsapp"))
      .map((row) => ({ houseId: row.houseId, legacyFields: row.legacyFields })),
  };
}

export function maskPrivilegedAuditForDisplay(report) {
  const maskRow = (row) => ({
    ...row,
    houseContact: maskContactRecord(row.houseContact),
    listingContact: maskContactRecord(row.listingContact),
  });
  const categories = {};
  for (const [name, rows] of Object.entries(report.categories || {})) {
    categories[name] = rows.map(maskRow);
  }
  return {
    ...report,
    categories,
    orphanedListingContacts: (report.orphanedListingContacts || []).map((row) => ({
      ...row,
      listingContact: maskContactRecord(row.listingContact),
    })),
  };
}
