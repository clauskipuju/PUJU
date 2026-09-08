import { MODERATION_STATUSES } from "./result.js";

export const ADMIN_LISTING_ACTIONS = {
  APPROVE: "approve",
  REJECT: "reject",
  FLAG: "flag",
  REMOVE: "remove",
};

export const ADMIN_REPORT_ACTIONS = {
  OPEN: "open",
  REVIEWING: "reviewing",
  RESOLVED: "resolved",
  DISMISSED: "dismissed",
  REVIEWED: "reviewed",
};

export const ADMIN_REPORT_STATUSES = [
  "open",
  "reviewing",
  "resolved",
  "dismissed",
];

export const ACCOUNT_STATUSES = {
  ACTIVE: "active",
  SUSPENDED: "suspended",
  REMOVED: "removed",
};

export function buildAdminListingUpdate(
  action,
  { reason = "", adminId = "", adminNote = "", now = new Date() } = {}
) {
  const decision =
    action === ADMIN_LISTING_ACTIONS.APPROVE
      ? "approved"
      : action === ADMIN_LISTING_ACTIONS.REJECT
        ? "rejected"
        : action === ADMIN_LISTING_ACTIONS.FLAG
          ? "flagged"
          : action === ADMIN_LISTING_ACTIONS.REMOVE
            ? "removed"
            : "";

  const base = {
    moderationReason: reason,
    moderationSource: "admin",
    moderatedAt: now,
    moderatedBy: adminId || null,
    moderationDecision: decision,
    moderationReviewedAt: now,
    moderationReviewedBy: adminId || null,
    moderationAdminNote: String(adminNote || ""),
  };

  if (action === ADMIN_LISTING_ACTIONS.APPROVE) {
    return {
      ...base,
      moderationStatus: MODERATION_STATUSES.APPROVED,
      moderationCategories: [],
    };
  }

  if (action === ADMIN_LISTING_ACTIONS.REJECT) {
    return {
      ...base,
      moderationStatus: MODERATION_STATUSES.REJECTED,
    };
  }

  if (action === ADMIN_LISTING_ACTIONS.FLAG) {
    return {
      ...base,
      moderationStatus: MODERATION_STATUSES.FLAGGED,
    };
  }

  if (action === ADMIN_LISTING_ACTIONS.REMOVE) {
    return {
      ...base,
      moderationStatus: MODERATION_STATUSES.REMOVED,
      status: "unavailable",
    };
  }

  return null;
}

export function buildAdminReportUpdate(
  action,
  { adminId = "", now = new Date() } = {}
) {
  const status = action === ADMIN_REPORT_ACTIONS.REVIEWED
    ? ADMIN_REPORT_ACTIONS.RESOLVED
    : action;

  if (!ADMIN_REPORT_STATUSES.includes(status)) {
    return null;
  }

  return {
    status,
    reviewedAt: now,
    reviewedBy: adminId || null,
  };
}

export function buildUserSuspensionUpdate({
  reason = "",
  adminId = "",
  now = new Date(),
} = {}) {
  return {
    accountStatus: ACCOUNT_STATUSES.SUSPENDED,
    suspensionReason: reason,
    suspendedAt: now,
    suspendedBy: adminId || null,
  };
}
