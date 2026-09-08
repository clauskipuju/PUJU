export const PRODUCT_ROLES = [
  "Mpangaji",
  "Mmiliki wa Nyumba",
  "Dalali",
];

export const PRIVILEGED_ROLE_ALIASES = [
  "admin",
  "administrator",
  "moderator",
  "owner",
  "agent",
  "superadmin",
  "super-admin",
];

export const BROADCAST_TYPES = ["info", "success", "warning", "important"];
export const BROADCAST_RECIPIENTS = ["all", "owner", "tenant", "agent"];
export const BROADCAST_RECIPIENT_ROLES = {
  owner: "Mmiliki wa Nyumba",
  tenant: "Mpangaji",
  agent: "Dalali",
};
export const BROADCAST_RECIPIENT_SCOPES = {
  all: "all_users",
  owner: "owners",
  tenant: "tenants",
  agent: "agents",
};
export const BROADCAST_RECIPIENT_LABEL_KEYS = {
  all: "admin.broadcast.recipientsAll",
  owner: "admin.broadcast.recipientsOwners",
  tenant: "admin.broadcast.recipientsTenants",
  agent: "admin.broadcast.recipientsAgents",
};
export const BROADCAST_SEND_LABEL_KEYS = {
  all: "admin.broadcast.sendAll",
  owner: "admin.broadcast.sendOwners",
  tenant: "admin.broadcast.sendTenants",
  agent: "admin.broadcast.sendAgents",
};
export const BROADCAST_TITLE_MAX = 80;
export const BROADCAST_MESSAGE_MAX = 500;
export const SUSPEND_REASON_MAX = 240;
export const MESSAGE_TEXT_MAX = 4000;
export const BROADCAST_MIN_INTERVAL_MS = 2 * 60 * 1000;
export const PRIVILEGED_MIN_INTERVAL_MS = 2 * 1000;
export const FIRESTORE_WRITE_BATCH_LIMIT = 500;
export const BROADCAST_WRITE_BATCH_SIZE = 400;
export const BROADCAST_USER_PAGE_SIZE = 400;

export const ADMIN_AUDIT_ACTIONS = {
  ADMIN_LOGIN: "ADMIN_LOGIN",
  BROADCAST_SENT: "BROADCAST_SENT",
  USER_SUSPENDED: "USER_SUSPENDED",
  USER_RESTORED: "USER_RESTORED",
  USER_REMOVED: "USER_REMOVED",
  USER_DELETED: "USER_DELETED",
  USER_ROLE_CHANGED: "USER_ROLE_CHANGED",
  SECURITY_SETTING_CHANGED: "SECURITY_SETTING_CHANGED",
  PAYMENT_SETTINGS_CHANGED: "PAYMENT_SETTINGS_CHANGED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED",
  SUBSCRIPTION_MANUAL_EXTENSION: "SUBSCRIPTION_MANUAL_EXTENSION",
};

export function isAllowedProductRole(role) {
  return PRODUCT_ROLES.includes(String(role || "").trim());
}

export function isListingPublisherRole(role) {
  const value = String(role || "").trim();
  return value === "Mmiliki wa Nyumba" || value === "Dalali";
}

export function isPrivilegedRoleAlias(role) {
  const normalized = String(role || "")
    .trim()
    .toLowerCase();
  return PRIVILEGED_ROLE_ALIASES.includes(normalized);
}

export function sanitizeAdminText(value, maxLength) {
  const cleaned = Array.from(String(value || ""))
    .filter((char) => {
      const code = char.codePointAt(0);
      return code > 31 || code === 9 || code === 10 || code === 13;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, maxLength);
}

export function authorizeAdminCallable({
  auth = null,
  app = null,
  enforceAppCheck = false,
} = {}) {
  if (!auth?.uid) {
    return { ok: false, code: "unauthenticated" };
  }
  if (auth.token?.admin !== true) {
    return { ok: false, code: "permission-denied" };
  }
  if (auth.token?.email_verified !== true) {
    return { ok: false, code: "permission-denied" };
  }
  if (enforceAppCheck && !app) {
    return { ok: false, code: "failed-precondition" };
  }
  return { ok: true, uid: auth.uid };
}

export function normalizeBroadcastRecipient(recipient) {
  if (recipient == null || String(recipient).trim() === "") {
    return { ok: true, recipient: "all" };
  }

  const value = String(recipient).trim();
  if (!BROADCAST_RECIPIENTS.includes(value)) {
    return { ok: false, reason: "invalid_recipient" };
  }

  return { ok: true, recipient: value };
}

export function getBroadcastRecipientRole(recipient) {
  const normalized = normalizeBroadcastRecipient(recipient);
  if (!normalized.ok || normalized.recipient === "all") {
    return null;
  }
  return BROADCAST_RECIPIENT_ROLES[normalized.recipient];
}

export function getBroadcastRecipientScope(recipient) {
  const normalized = normalizeBroadcastRecipient(recipient);
  if (!normalized.ok) {
    return BROADCAST_RECIPIENT_SCOPES.all;
  }
  return BROADCAST_RECIPIENT_SCOPES[normalized.recipient];
}

export function matchesBroadcastRecipient(role, recipient = "all") {
  if (recipient === "all") {
    return true;
  }
  const expected = BROADCAST_RECIPIENT_ROLES[recipient];
  if (!expected) {
    return false;
  }
  return String(role || "").trim() === expected;
}

export function isEligibleBroadcastRecipient(user, recipient = "all") {
  if (shouldSkipBroadcastRecipient(user?.accountStatus)) {
    return false;
  }
  return matchesBroadcastRecipient(user?.role, recipient);
}

export function collectEligibleBroadcastRecipientIds(users = [], recipient = "all") {
  const normalized = normalizeBroadcastRecipient(recipient);
  if (!normalized.ok) {
    return [];
  }

  const ids = [];
  for (const user of users) {
    if (!isEligibleBroadcastRecipient(user, normalized.recipient)) {
      continue;
    }
    const id = String(user?.uid || user?.id || "").trim();
    if (id) {
      ids.push(id);
    }
  }
  return ids;
}

export const BROADCAST_NOTIFICATION_SOURCE = "admin_broadcast";

export function broadcastNotificationRequiresHouseId() {
  return false;
}

export function broadcastNotificationDocId(broadcastId, userId) {
  return `${String(broadcastId || "").trim()}__${String(userId || "").trim()}`;
}

export function buildBroadcastNotificationFields({
  userId,
  title,
  message,
  type,
  broadcastId,
} = {}) {
  return {
    userId: String(userId || "").trim(),
    title,
    message,
    type,
    read: false,
    source: BROADCAST_NOTIFICATION_SOURCE,
    broadcastId: String(broadcastId || ""),
  };
}

export function planBroadcastNotifications({
  auth,
  data,
  users = [],
  broadcastId = "broadcast-1",
} = {}) {
  const authz = authorizeAdminCallable({ auth });
  if (!authz.ok) {
    return authz;
  }

  const parsed = validateBroadcastInput({
    title: data?.title,
    message: data?.message,
    type: data?.type,
    recipient: data?.recipient,
  });
  if (!parsed.ok) {
    return parsed;
  }

  const recipientIds = collectEligibleBroadcastRecipientIds(
    users,
    parsed.recipient
  );

  return {
    ok: true,
    adminUid: authz.uid,
    recipient: parsed.recipient,
    recipientIds,
    notifications: recipientIds.map((userId) =>
      buildBroadcastNotificationFields({
        userId,
        title: parsed.title,
        message: parsed.message,
        type: parsed.type,
        broadcastId,
      })
    ),
  };
}

export function validateBroadcastInput({
  title,
  message,
  type,
  recipient,
} = {}) {
  const nextTitle = sanitizeAdminText(title, BROADCAST_TITLE_MAX);
  const nextMessage = sanitizeAdminText(message, BROADCAST_MESSAGE_MAX);
  const nextType = BROADCAST_TYPES.includes(type) ? type : "info";
  const nextRecipient = normalizeBroadcastRecipient(recipient);

  if (!nextTitle) {
    return { ok: false, reason: "title_required" };
  }
  if (!nextMessage) {
    return { ok: false, reason: "message_required" };
  }
  if (!nextRecipient.ok) {
    return nextRecipient;
  }

  return {
    ok: true,
    title: nextTitle,
    message: nextMessage,
    type: nextType,
    recipient: nextRecipient.recipient,
  };
}

export function validateTargetUid(targetUid, actorUid) {
  const target = String(targetUid || "").trim();
  if (!target) {
    return { ok: false, reason: "target_required" };
  }
  if (actorUid && target === actorUid) {
    return { ok: false, reason: "self_target" };
  }
  return { ok: true, targetUid: target };
}

export function validateSuspendInput({
  targetUid,
  actorUid,
  reason = "",
} = {}) {
  const target = validateTargetUid(targetUid, actorUid);
  if (!target.ok) {
    return target;
  }

  return {
    ok: true,
    targetUid: target.targetUid,
    reason: sanitizeAdminText(reason, SUSPEND_REASON_MAX),
  };
}

export function shouldSkipBroadcastRecipient(accountStatus) {
  const status = String(accountStatus || "active").trim();
  return status === "suspended" || status === "removed";
}
