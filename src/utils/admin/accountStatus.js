import { ACCOUNT_STATUSES } from "../moderation/admin.js";

export const ADMIN_LOCKED_USER_FIELDS = [
  "accountStatus",
  "uid",
  "email",
  "role",
  "suspendedAt",
  "suspendedBy",
  "removedAt",
  "removedBy",
  "statusUpdatedAt",
  "accountStatusReason",
  "suspensionReason",
];

export const ADMIN_STATUS_FIELDS = [
  "accountStatus",
  "accountStatusReason",
  "suspendedAt",
  "suspendedBy",
  "removedAt",
  "removedBy",
  "statusUpdatedAt",
  "suspensionReason",
];

export function getAccountStatus(user) {
  const status = String(user?.accountStatus || "").trim();
  if (!status) {
    return ACCOUNT_STATUSES.ACTIVE;
  }
  return status;
}

export function isAccountActive(user) {
  const status = getAccountStatus(user);
  return status === ACCOUNT_STATUSES.ACTIVE;
}

export function isAccountBlocked(user) {
  const status = getAccountStatus(user);
  return (
    status === ACCOUNT_STATUSES.SUSPENDED ||
    status === ACCOUNT_STATUSES.REMOVED
  );
}

export function canSelfUpdateUserFields(changedKeys = []) {
  return !changedKeys.some((key) => ADMIN_LOCKED_USER_FIELDS.includes(key));
}

export function canAdminUpdateUserFields(changedKeys = []) {
  return (
    changedKeys.length > 0 &&
    changedKeys.every((key) => ADMIN_STATUS_FIELDS.includes(key))
  );
}

export function canUserChangeAccountStatus({ actorIsAdmin, actorId, targetId } = {}) {
  if (!actorIsAdmin) {
    return false;
  }
  if (actorId && targetId && actorId === targetId) {
    return false;
  }
  return true;
}

export function buildAccountStatusUpdate(
  nextStatus,
  { adminId = "", reason = "", now = new Date() } = {}
) {
  if (
    ![
      ACCOUNT_STATUSES.ACTIVE,
      ACCOUNT_STATUSES.SUSPENDED,
      ACCOUNT_STATUSES.REMOVED,
    ].includes(nextStatus)
  ) {
    return null;
  }

  const update = {
    accountStatus: nextStatus,
    accountStatusReason: reason,
    statusUpdatedAt: now,
  };

  if (nextStatus === ACCOUNT_STATUSES.SUSPENDED) {
    update.suspendedAt = now;
    update.suspendedBy = adminId || null;
    update.removedAt = null;
    update.removedBy = null;
  } else if (nextStatus === ACCOUNT_STATUSES.REMOVED) {
    update.removedAt = now;
    update.removedBy = adminId || null;
    update.suspendedAt = now;
    update.suspendedBy = adminId || null;
  } else {
    update.suspendedAt = null;
    update.suspendedBy = null;
    update.removedAt = null;
    update.removedBy = null;
  }

  return update;
}

export function removalKeepsHistoricalRecords() {
  return {
    deletesAuthAccount: false,
    cascadeDeletesHouses: false,
    cascadeDeletesConversations: false,
    cascadeDeletesMessages: false,
    cascadeDeletesRequests: false,
    cascadeDeletesReviews: false,
    cascadeDeletesNotifications: false,
  };
}
