import { SENSITIVE_LISTING_CONTACT_FIELDS } from "./listingContacts.js";
import { normalizeTanzaniaMsisdn } from "../../../functions/lib/payments/tanzaniaPhone.js";

export const SKIP_HOUSE_IDS = Object.freeze(["TfUbk4Ae2S50uG7cU1Ku"]);

export const PHASE_4C_ALLOWED_HOUSE_IDS = Object.freeze([
  "4ggLy54kNFxxQojCMMmT",
  "ADupkRBbarDRqMkdCmkr",
  "Dw8WbKK5V9UtcXG07ikx",
  "JUioNPALd5GvOq9RLMax",
  "KszORi8c8e0vWU5xLhGb",
  "Pl1rSbohXtRPnHI0E8tv",
  "Q1xKztI5DqmTbtavLjuG",
  "Uh83EMFxRAWLVYszqYfQ",
  "YMqHGCpd1dPFLXkELmyu",
  "a8wXTbPmwn5JVWn8oTse",
]);

export const STRIP_LEGACY_HOUSE_FIELDS = Object.freeze([
  "phone",
  "whatsapp",
  "ownerPhone",
  "ownerWhatsApp",
  "housePhone",
  "houseWhatsApp",
]);

export function approvedSafeToCopyFromAudit(audit) {
  const rows = audit?.categories?.SAFE_TO_COPY || [];
  return rows
    .filter((row) => row?.category === "SAFE_TO_COPY" && !SKIP_HOUSE_IDS.includes(row.houseId))
    .map((row) => ({
      houseId: String(row.houseId || "").trim(),
      ownerId: String(row.houseOwnerId || "").trim(),
      phone: String(row.houseContact?.phone || ""),
      whatsapp: String(row.houseContact?.whatsapp || ""),
    }));
}

export function auditSafeToCopyIds(audit) {
  return approvedSafeToCopyFromAudit(audit).map((row) => row.houseId);
}

export function verifyFrozenAllowListAgainstAudit(
  audit,
  allowedIds = PHASE_4C_ALLOWED_HOUSE_IDS
) {
  const frozen = [...allowedIds];
  const auditIds = auditSafeToCopyIds(audit);
  if (frozen.some((id) => SKIP_HOUSE_IDS.includes(id))) {
    return { ok: false, reason: "forbidden_id_in_frozen_allow_list" };
  }
  if (auditIds.some((id) => SKIP_HOUSE_IDS.includes(id))) {
    return { ok: false, reason: "forbidden_id_in_audit_safe_to_copy" };
  }
  if (frozen.length !== 10 || auditIds.length !== 10) {
    return {
      ok: false,
      reason: `allow_list_count_not_10:frozen=${frozen.length},audit=${auditIds.length}`,
    };
  }
  const frozenSet = [...frozen].sort().join("\n");
  const auditSet = [...auditIds].sort().join("\n");
  if (frozenSet !== auditSet) {
    return { ok: false, reason: "audit_ids_differ_from_frozen_allow_list" };
  }
  return { ok: true, reason: null };
}

export function approvedRowsForFrozenAllowList(
  audit,
  allowedIds = PHASE_4C_ALLOWED_HOUSE_IDS
) {
  const check = verifyFrozenAllowListAgainstAudit(audit, allowedIds);
  if (!check.ok) {
    return { ok: false, approved: [], reason: check.reason };
  }
  const byId = new Map(
    approvedSafeToCopyFromAudit(audit).map((row) => [row.houseId, row])
  );
  const approved = [];
  for (const houseId of allowedIds) {
    const row = byId.get(houseId);
    if (!row) {
      return { ok: false, approved: [], reason: `missing_audit_row:${houseId}` };
    }
    approved.push(row);
  }
  return { ok: true, approved, reason: null };
}

function serializeHouseValue(value) {
  if (value == null) {
    return value;
  }
  if (typeof value?.toDate === "function") {
    return value.toDate().toISOString();
  }
  if (typeof value === "object") {
    return JSON.parse(JSON.stringify(value));
  }
  return value;
}

export function rawHouseData(houseSnap) {
  if (!houseSnap?.exists) {
    return null;
  }
  return houseSnap.data() || {};
}

export function snapshotNonContactHouseFields(house = {}) {
  const snapshot = {};
  for (const [key, value] of Object.entries(house)) {
    if (key === "id" || STRIP_LEGACY_HOUSE_FIELDS.includes(key)) {
      continue;
    }
    snapshot[key] = serializeHouseValue(value);
  }
  return snapshot;
}

export function verifyCopyPreconditions({
  approved,
  house = null,
  listingContactExists = false,
} = {}) {
  const houseId = String(approved?.houseId || "").trim();
  if (!houseId) {
    return { ok: false, reason: "missing_approved_house_id" };
  }
  if (SKIP_HOUSE_IDS.includes(houseId)) {
    return { ok: false, reason: "skipped_no_contact_house" };
  }
  if (!house) {
    return { ok: false, reason: "house_missing" };
  }
  const ownerId = String(house.ownerId || "").trim();
  if (!ownerId) {
    return { ok: false, reason: "house_owner_id_missing" };
  }
  if (ownerId !== approved.ownerId) {
    return { ok: false, reason: "house_owner_id_changed" };
  }
  if (String(house.phone ?? "") !== String(approved.phone ?? "")) {
    return { ok: false, reason: "house_phone_changed" };
  }
  if (String(house.whatsapp ?? "") !== String(approved.whatsapp ?? "")) {
    return { ok: false, reason: "house_whatsapp_changed" };
  }
  if (listingContactExists) {
    return { ok: false, reason: "listing_contacts_already_exists" };
  }
  if (!normalizeTanzaniaMsisdn(approved.phone).ok) {
    return { ok: false, reason: "invalid_phone" };
  }
  if (!normalizeTanzaniaMsisdn(approved.whatsapp).ok) {
    return { ok: false, reason: "invalid_whatsapp" };
  }
  return { ok: true, reason: null };
}

export function buildVerifiedListingContactWrite(approved) {
  return {
    phone: String(approved.phone ?? ""),
    whatsapp: String(approved.whatsapp ?? ""),
  };
}

export function verifyCopiedListingContact({
  approved,
  listingContact = null,
  listingContactId = "",
} = {}) {
  if (!listingContact) {
    return { ok: false, reason: "copied_listing_contact_missing" };
  }
  if (String(listingContactId || "") !== String(approved.houseId || "")) {
    return { ok: false, reason: "copied_house_id_mismatch" };
  }
  if (String(listingContact.phone ?? "") !== String(approved.phone ?? "")) {
    return { ok: false, reason: "copied_phone_mismatch" };
  }
  if (String(listingContact.whatsapp ?? "") !== String(approved.whatsapp ?? "")) {
    return { ok: false, reason: "copied_whatsapp_mismatch" };
  }
  const extraKeys = Object.keys(listingContact).filter(
    (key) => !["phone", "whatsapp", "updatedAt", "createdAt"].includes(key)
  );
  if (extraKeys.length > 0) {
    return { ok: false, reason: `unexpected_listing_contact_keys:${extraKeys.join(",")}` };
  }
  return { ok: true, reason: null };
}

export function verifyPreflightBatch(approved, liveRows = []) {
  if (!Array.isArray(approved) || approved.length !== 10) {
    return { ok: false, reason: `eligible_count_not_10:${approved?.length ?? 0}` };
  }
  if (approved.some((row) => SKIP_HOUSE_IDS.includes(row.houseId))) {
    return { ok: false, reason: "forbidden_house_in_approved_set" };
  }
  if (liveRows.length !== 10) {
    return { ok: false, reason: `live_row_count_not_10:${liveRows.length}` };
  }
  for (const live of liveRows) {
    const check = verifyCopyPreconditions(live);
    if (!check.ok) {
      return {
        ok: false,
        reason: check.reason,
        houseId: live?.approved?.houseId || "",
      };
    }
  }
  return { ok: true, reason: null };
}

export function verifyReadyToStrip({
  approved,
  house = null,
  listingContact = null,
  listingContactId = "",
} = {}) {
  const pre = verifyCopyPreconditions({
    approved,
    house,
    listingContactExists: false,
  });
  if (!pre.ok && pre.reason !== "listing_contacts_already_exists") {
    if (pre.reason === "house_missing") {
      return pre;
    }
  }
  if (!house) {
    return { ok: false, reason: "house_missing" };
  }
  if (String(house.phone ?? "") !== String(approved.phone ?? "")) {
    return { ok: false, reason: "house_phone_changed" };
  }
  if (String(house.whatsapp ?? "") !== String(approved.whatsapp ?? "")) {
    return { ok: false, reason: "house_whatsapp_changed" };
  }
  if (String(house.ownerId || "") !== String(approved.ownerId || "")) {
    return { ok: false, reason: "house_owner_id_changed" };
  }
  return verifyCopiedListingContact({
    approved,
    listingContact,
    listingContactId,
  });
}

export function verifyHouseStripped({
  house = null,
  listingContact = null,
  listingContactId = "",
  approved,
  beforeNonContact = {},
} = {}) {
  if (!house) {
    return { ok: false, reason: "house_missing_after_strip" };
  }
  for (const field of STRIP_LEGACY_HOUSE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(house, field)) {
      return { ok: false, reason: `legacy_field_still_present:${field}` };
    }
  }
  const before = snapshotNonContactHouseFields(beforeNonContact);
  const after = snapshotNonContactHouseFields(house);
  const beforeKeys = Object.keys(before).sort();
  const afterKeys = Object.keys(after).sort();
  if (JSON.stringify(beforeKeys) !== JSON.stringify(afterKeys)) {
    return { ok: false, reason: "unrelated_house_keys_changed" };
  }
  for (const key of beforeKeys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      return { ok: false, reason: `unrelated_field_changed:${key}` };
    }
  }
  return verifyCopiedListingContact({
    approved,
    listingContact,
    listingContactId,
  });
}

export function verifyCompletedMigratedHouse({
  approved,
  house = null,
  listingContact = null,
  listingContactId = "",
  expectOwnerEmail = false,
} = {}) {
  if (!house) {
    return { ok: false, reason: "house_missing" };
  }
  if (String(house.ownerId || "") !== String(approved.ownerId || "")) {
    return { ok: false, reason: "house_owner_id_changed" };
  }
  const hasOwnerEmail = Object.prototype.hasOwnProperty.call(house, "ownerEmail");
  if (expectOwnerEmail && !hasOwnerEmail) {
    return { ok: false, reason: "owner_email_missing" };
  }
  if (!expectOwnerEmail && hasOwnerEmail) {
    return { ok: false, reason: "owner_email_unexpectedly_present" };
  }
  const nonContact = snapshotNonContactHouseFields(house);
  if (Object.keys(nonContact).length === 0) {
    return { ok: false, reason: "house_unrelated_fields_missing" };
  }
  for (const field of STRIP_LEGACY_HOUSE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(house, field)) {
      return { ok: false, reason: `legacy_field_still_present:${field}` };
    }
  }
  return verifyCopiedListingContact({
    approved,
    listingContact,
    listingContactId,
  });
}

export function verifySkippedHouseUntouched({
  houseId = "",
  house = null,
  listingContactExists = false,
} = {}) {
  if (houseId !== SKIP_HOUSE_IDS[0]) {
    return { ok: false, reason: "unexpected_skipped_house_id" };
  }
  if (!house) {
    return { ok: false, reason: "skipped_house_missing" };
  }
  if (listingContactExists) {
    return { ok: false, reason: "skipped_house_has_listing_contacts" };
  }
  return { ok: true, reason: null };
}

export function stripLegacyHouseFieldDeletes(FieldValue) {
  const deletes = {};
  for (const field of STRIP_LEGACY_HOUSE_FIELDS) {
    deletes[field] = FieldValue.delete();
  }
  return deletes;
}

export { SENSITIVE_LISTING_CONTACT_FIELDS };
