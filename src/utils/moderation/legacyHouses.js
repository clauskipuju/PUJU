import { moderateListingText } from "./textModeration.js";

export const LEGACY_STATUS_LABEL = "legacy_missing_moderationStatus";

export const LEGACY_CLASS = {
  LEGITIMATE: "A",
  NEEDS_REVIEW: "B",
  INCOMPLETE: "C",
};

export function isLegacyUnmoderatedListing(house) {
  const status = house?.moderationStatus;
  return status == null || String(status).trim() === "";
}

export function formatAuditTimestamp(value) {
  if (!value) {
    return "N/A";
  }

  if (typeof value.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? "N/A" : date.toISOString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "N/A" : value.toISOString();
  }

  if (typeof value.seconds === "number") {
    return new Date(value.seconds * 1000).toISOString();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "N/A" : date.toISOString();
}

function hasText(value) {
  return String(value || "").trim().length > 0;
}

function imageCount(house) {
  return Array.isArray(house?.images)
    ? house.images.filter((image) => hasText(image)).length
    : 0;
}

export function classifyLegacyHouse(house = {}) {
  if (!isLegacyUnmoderatedListing(house)) {
    return { class: null, reason: "has_moderationStatus" };
  }

  const textResult = moderateListingText({
    title: house.title,
    description: house.description,
    type: house.type,
  });

  if (!textResult.allowed) {
    return {
      class: LEGACY_CLASS.NEEDS_REVIEW,
      reason: textResult.reason || "disallowed_text",
    };
  }

  if (!hasText(house.title) || !hasText(house.ownerId)) {
    return {
      class: LEGACY_CLASS.INCOMPLETE,
      reason: hasText(house.title) ? "missing_ownerId" : "missing_title",
    };
  }

  const propertySignals = [
    hasText(house.type),
    house.price !== "" && house.price != null && Number(house.price) > 0,
    hasText(house.description),
    imageCount(house) > 0,
    hasText(house.street) || hasText(house.ward) || hasText(house.district) || hasText(house.region),
    house.rooms === 0 || Boolean(house.rooms),
  ].filter(Boolean).length;

  if (propertySignals < 2) {
    return {
      class: LEGACY_CLASS.INCOMPLETE,
      reason: "incomplete_listing",
    };
  }

  return {
    class: LEGACY_CLASS.LEGITIMATE,
    reason: "legitimate_property",
  };
}

export function listingFieldPresent(house, field) {
  return house != null && Object.prototype.hasOwnProperty.call(house, field);
}

export function toLegacyAuditRecord(house = {}) {
  const classification = classifyLegacyHouse(house);

  return {
    id: hasText(house.id) ? house.id : "N/A",
    title: hasText(house.title) ? String(house.title).trim() : "N/A",
    ownerId: hasText(house.ownerId) ? String(house.ownerId).trim() : "N/A",
    ownerName: hasText(house.ownerName) ? String(house.ownerName).trim() : "N/A",
    createdAt: formatAuditTimestamp(house.createdAt),
    currentStatus: LEGACY_STATUS_LABEL,
    classification: classification.class,
    classificationReason: classification.reason,
    integrity: {
      id: hasText(house.id),
      ownerId: listingFieldPresent(house, "ownerId"),
      createdAt: listingFieldPresent(house, "createdAt"),
      images: Array.isArray(house.images),
      title: listingFieldPresent(house, "title"),
      price: listingFieldPresent(house, "price"),
      rooms: listingFieldPresent(house, "rooms"),
      bathrooms: listingFieldPresent(house, "bathrooms"),
      description: listingFieldPresent(house, "description"),
    },
  };
}

export function summarizeHouseModeration(houses = []) {
  const summary = {
    total: houses.length,
    withModerationStatus: 0,
    withoutModerationStatus: 0,
    approved: 0,
    pending: 0,
    flagged: 0,
    rejected: 0,
    other: 0,
  };

  for (const house of houses) {
    if (isLegacyUnmoderatedListing(house)) {
      summary.withoutModerationStatus += 1;
      continue;
    }

    summary.withModerationStatus += 1;
    const status = String(house.moderationStatus);
    if (status === "approved") {
      summary.approved += 1;
    } else if (status === "pending") {
      summary.pending += 1;
    } else if (status === "flagged") {
      summary.flagged += 1;
    } else if (status === "rejected") {
      summary.rejected += 1;
    } else {
      summary.other += 1;
    }
  }

  return summary;
}

export function migrationCandidatesFromLegacy(legacyRecords = []) {
  return legacyRecords.filter(
    (record) => record.classification === LEGACY_CLASS.LEGITIMATE && record.id !== "N/A"
  );
}
