import { ADMIN_LISTING_ACTIONS, ADMIN_REPORT_STATUSES } from "../moderation/admin.js";
import { authorizeAdminListingAction, hasAdminClaim } from "../moderation/adminAuth.js";
import { getListingModerationStatus, isPubliclyVisibleListing } from "../moderation/listingModeration.js";
import { REPORT_REASONS, REPORT_REASON_MESSAGE_KEYS } from "../moderation/reports.js";
import { MODERATION_STATUSES } from "../moderation/result.js";

export const ADMIN_MODERATION_PAGE_SIZE = 20;

export const OWNER_LOCKED_DECISION_FIELDS = [
  "moderationDecision",
  "moderationReviewedAt",
  "moderationReviewedBy",
  "moderationAdminNote",
];

export const OWNER_LOCKED_MODERATION_FIELDS = [
  "moderationStatus",
  ...OWNER_LOCKED_DECISION_FIELDS,
  "moderationReason",
  "moderationCategories",
];

export const ADMIN_ONLY_LISTING_FIELDS = [
  "moderationAdminNote",
  "moderationDecision",
  "moderationReviewedAt",
  "moderationReviewedBy",
];

export const ADMIN_HOUSE_UPDATE_FIELDS = [
  "moderationStatus",
  "moderationReason",
  "moderationCategories",
  "moderationSource",
  "moderatedAt",
  "moderatedBy",
  "moderationDecision",
  "moderationReviewedAt",
  "moderationReviewedBy",
  "moderationAdminNote",
];

export const REJECT_REASONS = [...REPORT_REASONS];

export const FLAG_REASONS = [
  "needs_manual_review",
  "suspicious_image",
  "suspicious_description",
  "possible_duplicate",
  "user_report",
  "other",
];

export const REJECT_REASON_MESSAGE_KEYS = {
  inappropriate_image: "admin.rejectReason.inappropriate_image",
  political: "admin.rejectReason.political",
  scam: "admin.rejectReason.scam",
  wrong_info: "admin.rejectReason.wrong_info",
  duplicate: "admin.rejectReason.duplicate",
  offensive: "admin.rejectReason.offensive",
  not_property: "admin.rejectReason.not_property",
  other: "admin.rejectReason.other",
};

export const FLAG_REASON_MESSAGE_KEYS = {
  needs_manual_review: "admin.flagReason.needs_manual_review",
  suspicious_image: "admin.flagReason.suspicious_image",
  suspicious_description: "admin.flagReason.suspicious_description",
  possible_duplicate: "admin.flagReason.possible_duplicate",
  user_report: "admin.flagReason.user_report",
  other: "admin.flagReason.other",
};

const OWNER_VISIBLE_REASON_KEYS = {
  ...REPORT_REASON_MESSAGE_KEYS,
  ...REJECT_REASON_MESSAGE_KEYS,
  ...FLAG_REASON_MESSAGE_KEYS,
};

export function activityActionForListingDecision(action) {
  if (action === ADMIN_LISTING_ACTIONS.APPROVE) {
    return "PROPERTY_APPROVED";
  }
  if (action === ADMIN_LISTING_ACTIONS.REJECT) {
    return "PROPERTY_REJECTED";
  }
  if (action === ADMIN_LISTING_ACTIONS.FLAG) {
    return "PROPERTY_FLAGGED";
  }
  return null;
}

export function activityActionForReportStatus(status) {
  if (status === "resolved") {
    return "REPORT_RESOLVED";
  }
  if (status === "dismissed") {
    return "REPORT_DISMISSED";
  }
  if (status === "reviewing" || status === "open") {
    return "REPORT_VIEWED";
  }
  return null;
}

export function validateAdminModerationAction({
  action,
  reason = "",
  tokenResult,
  actorId = "",
  ownerId = "",
} = {}) {
  const authz = authorizeAdminListingAction({
    action,
    tokenResult,
    actorId,
    ownerId,
  });

  if (!authz.ok) {
    return authz;
  }

  if (
    (action === ADMIN_LISTING_ACTIONS.REJECT || action === ADMIN_LISTING_ACTIONS.FLAG) &&
    !String(reason || "").trim()
  ) {
    return { ok: false, reason: "reason_required" };
  }

  return { ok: true, reason: null };
}

export function canOwnerChangeModerationField(field, { isAdmin = false } = {}) {
  if (isAdmin) {
    return ADMIN_HOUSE_UPDATE_FIELDS.includes(field);
  }
  return !OWNER_LOCKED_DECISION_FIELDS.includes(field);
}

export function ownerUpdateTouchesLockedModeration(previous = {}, next = {}) {
  return OWNER_LOCKED_DECISION_FIELDS.some((field) => {
    if (!Object.prototype.hasOwnProperty.call(next, field)) {
      return false;
    }
    return JSON.stringify(next[field]) !== JSON.stringify(previous[field]);
  });
}

export function ownerMaySetModerationStatus({
  previousStatus,
  nextStatus,
  contentChanged = false,
} = {}) {
  const prev = previousStatus || MODERATION_STATUSES.APPROVED;
  const next = nextStatus || prev;

  if (next === MODERATION_STATUSES.APPROVED) {
    return !contentChanged && prev === MODERATION_STATUSES.APPROVED;
  }

  if (contentChanged) {
    return next === MODERATION_STATUSES.PENDING ||
      next === MODERATION_STATUSES.REJECTED ||
      next === MODERATION_STATUSES.FLAGGED;
  }

  return next === MODERATION_STATUSES.PENDING || next === prev;
}

export function tenantMayModerateListing() {
  return false;
}

export function reportsAutoRejectProperty() {
  return false;
}

export function canUpdateReportStatus({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function isValidReportStatus(status) {
  return ADMIN_REPORT_STATUSES.includes(status);
}

export function getModerationSearchStrategy(search = "") {
  const query = String(search || "").trim();
  if (!query) {
    return { type: "page" };
  }
  if (/^[A-Za-z0-9]{16,}$/.test(query) && !query.includes(" ")) {
    return { type: "id", value: query };
  }
  return { type: "text", value: query.toLowerCase() };
}

export function matchesModerationSearch(listing, search = "", ownerName = "") {
  const query = String(search || "").trim().toLowerCase();
  if (!query) {
    return true;
  }

  return [listing?.id, listing?.title, listing?.ownerName, ownerName]
    .map((value) => String(value || "").toLowerCase())
    .some((value) => value.includes(query));
}

export function housesQuerySpecForTab(tab = "pending") {
  if (tab === "pending") {
    return { collection: "houses", where: [["moderationStatus", "==", "pending"]], pageSize: ADMIN_MODERATION_PAGE_SIZE };
  }
  if (tab === "flagged") {
    return { collection: "houses", where: [["moderationStatus", "==", "flagged"]], pageSize: ADMIN_MODERATION_PAGE_SIZE };
  }
  if (tab === "rejected") {
    return { collection: "houses", where: [["moderationStatus", "==", "rejected"]], pageSize: ADMIN_MODERATION_PAGE_SIZE };
  }
  if (tab === "approved") {
    return { collection: "houses", where: [["moderationStatus", "==", "approved"]], pageSize: ADMIN_MODERATION_PAGE_SIZE };
  }
  if (tab === "reported") {
    return {
      collection: "reports",
      where: [],
      pageSize: ADMIN_MODERATION_PAGE_SIZE,
      note: "Load reports first, then fetch unique property documents. Avoids scanning all houses.",
    };
  }
  return { collection: "houses", where: [], pageSize: ADMIN_MODERATION_PAGE_SIZE };
}

export function uniquePropertyIdsFromReports(reports = [], limit = ADMIN_MODERATION_PAGE_SIZE) {
  const ids = [];
  const seen = new Set();

  for (const report of reports) {
    const id = String(report?.propertyId || "");
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
    if (ids.length >= limit) {
      break;
    }
  }

  return ids;
}

export function countReportsByProperty(reports = []) {
  const counts = {};
  for (const report of reports) {
    const id = String(report?.propertyId || "");
    if (!id) {
      continue;
    }
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

export function formatReportCountLabel(count, t) {
  const n = Number(count) || 0;
  if (n <= 0) {
    return t("admin.moderation.noReports");
  }
  return t("admin.moderation.reportCount", { count: n });
}

export function ownerFacingModerationReason(house, t) {
  const status = getListingModerationStatus(house);
  if (
    status !== MODERATION_STATUSES.REJECTED &&
    status !== MODERATION_STATUSES.FLAGGED
  ) {
    return "";
  }

  const reason = String(house?.moderationReason || "").trim();
  if (!reason) {
    return "";
  }

  const key = OWNER_VISIBLE_REASON_KEYS[reason];
  if (!key) {
    return "";
  }

  return t(key);
}

export function publicListingOmitsAdminFields(house = {}) {
  return ADMIN_ONLY_LISTING_FIELDS.every((field) => house[field] == null);
}

export function emptyStateKeyForTab(tab, hasSearch = false) {
  if (hasSearch) {
    return "admin.moderation.emptySearch";
  }
  if (tab === "pending") {
    return "admin.moderation.emptyPending";
  }
  if (tab === "flagged") {
    return "admin.moderation.emptyFlagged";
  }
  if (tab === "reported") {
    return "admin.moderation.emptyReports";
  }
  if (tab === "rejected") {
    return "admin.moderation.emptyRejected";
  }
  if (tab === "approved") {
    return "admin.moderation.emptyApproved";
  }
  return "admin.moderation.emptyAll";
}

export function isListingVisibleOnPublicHome(house) {
  return isPubliclyVisibleListing(house);
}

export function chunkIds(ids = [], size = 10) {
  const chunks = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}
