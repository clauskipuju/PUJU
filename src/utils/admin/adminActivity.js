export const ADMIN_ACTIVITY_ACTIONS = {
  USER_VIEWED: "USER_VIEWED",
  USER_SUSPENDED: "USER_SUSPENDED",
  USER_UNSUSPENDED: "USER_UNSUSPENDED",
  USER_REMOVED: "USER_REMOVED",
  PROPERTY_VIEWED: "PROPERTY_VIEWED",
  PROPERTY_APPROVED: "PROPERTY_APPROVED",
  PROPERTY_REJECTED: "PROPERTY_REJECTED",
  PROPERTY_FLAGGED: "PROPERTY_FLAGGED",
  REPORT_VIEWED: "REPORT_VIEWED",
  REPORT_RESOLVED: "REPORT_RESOLVED",
  REPORT_DISMISSED: "REPORT_DISMISSED",
};

const SECRET_KEYS = /password|token|secret|credential|api[_-]?key/i;

export function sanitizeAdminActivityMetadata(metadata = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(metadata || {})) {
    if (SECRET_KEYS.test(key)) {
      continue;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      clean[key] = value;
    }
  }
  return clean;
}

export function buildAdminActivityRecord({
  adminUid,
  action,
  targetUserId,
  targetPropertyId = "",
  createdAt = new Date(),
  metadata = {},
} = {}) {
  const resolvedTarget = String(targetUserId || targetPropertyId || "");
  if (!adminUid || !ADMIN_ACTIVITY_ACTIONS[action] || !resolvedTarget) {
    return null;
  }

  return {
    adminUid,
    action,
    targetUserId: resolvedTarget,
    targetPropertyId: String(targetPropertyId || ""),
    createdAt,
    metadata: sanitizeAdminActivityMetadata(metadata),
  };
}

export function canAccessAdminActivity({ isAdmin = false } = {}) {
  return Boolean(isAdmin);
}
