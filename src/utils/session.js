/**
 * Per-account device session helpers.
 *
 * Firebase Auth remains the source of signed-in state. These helpers only
 * compare users/{uid}.activeSessionId with a uid-scoped browser key so that
 * Owner/Tenant/Admin sessions in separate browser profiles cannot overwrite
 * one shared localStorage value. This is not Firebase refresh-token revocation.
 */

export const SESSION_STORAGE_KEY = "puju_active_session_id";
export const SESSION_STORAGE_KEY_PREFIX = "puju_active_session_id:";
export const SESSION_TAKEN_KEY = "puju_session_taken";

let claimingSessionId = null;
let claimingUid = null;
let sessionStoreOverride = null;

export function createMemorySessionStore(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

export function useSessionStoreForTests(store) {
  sessionStoreOverride = store || null;
}

function sessionStore() {
  if (sessionStoreOverride) {
    return sessionStoreOverride;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function sessionStorageKey(uid) {
  return `${SESSION_STORAGE_KEY_PREFIX}${String(uid || "")}`;
}

export function generateSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);

  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function readItem(key) {
  try {
    return sessionStore()?.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeItem(key, value) {
  try {
    const store = sessionStore();
    if (!store) {
      return;
    }
    if (value) {
      store.setItem(key, value);
    } else {
      store.removeItem(key);
    }
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export function clearLegacyGlobalSessionId() {
  writeItem(SESSION_STORAGE_KEY, "");
}

export function getLocalSessionId(uid) {
  if (!uid) {
    return "";
  }
  return readItem(sessionStorageKey(uid));
}

export function persistLocalSessionId(uid, sessionId) {
  if (!uid) {
    return;
  }
  writeItem(sessionStorageKey(uid), sessionId || "");
  clearLegacyGlobalSessionId();
}

export function clearLocalSessionId(uid) {
  claimingSessionId = null;
  claimingUid = null;
  if (uid) {
    persistLocalSessionId(uid, "");
  }
  clearLegacyGlobalSessionId();
}

export function startClaimingSession(uid, sessionId) {
  claimingUid = uid || null;
  claimingSessionId = sessionId || null;
  if (uid && sessionId) {
    persistLocalSessionId(uid, sessionId);
  }
}

export function finishClaimingSession() {
  claimingSessionId = null;
  claimingUid = null;
}

export function getClaimingSessionId() {
  return claimingSessionId;
}

export function getClaimingUid() {
  return claimingUid;
}

export function markSessionTaken() {
  try {
    window.sessionStorage.setItem(SESSION_TAKEN_KEY, "1");
  } catch {
    // Ignore storage failures.
  }
}

export function consumeSessionTaken() {
  try {
    const value = window.sessionStorage.getItem(SESSION_TAKEN_KEY);
    window.sessionStorage.removeItem(SESSION_TAKEN_KEY);
    return value === "1";
  } catch {
    return false;
  }
}

export function sessionFieldChanged(previousRemoteId, nextRemoteId) {
  return String(previousRemoteId || "") !== String(nextRemoteId || "");
}

/**
 * Decide how this browser should treat users/{uid}.activeSessionId.
 *
 * - keep: Firebase Auth session stays as-is
 * - adopt: persist the remote id locally (missing local must not sign out)
 * - invalidate: another device claimed the SAME uid; sign this UI out
 */
export function resolveDeviceSessionAction(
  remoteSessionId,
  localSessionId,
  claimingId = claimingSessionId,
  { uid = "", claimingForUid = claimingUid } = {}
) {
  if (claimingId && (!uid || !claimingForUid || uid === claimingForUid)) {
    return { action: "keep", sessionId: localSessionId || claimingId };
  }

  const remote = String(remoteSessionId || "");
  const local = String(localSessionId || "");

  if (!local && !remote) {
    return { action: "keep", sessionId: "" };
  }

  if (!local && remote) {
    return { action: "adopt", sessionId: remote };
  }

  if (local && !remote) {
    return { action: "keep", sessionId: local };
  }

  if (remote === local) {
    return { action: "keep", sessionId: local };
  }

  return { action: "invalidate", sessionId: "" };
}

export function shouldInvalidateSession(
  remoteSessionId,
  localSessionId,
  claimingId = claimingSessionId,
  options
) {
  return (
    resolveDeviceSessionAction(
      remoteSessionId,
      localSessionId,
      claimingId,
      options
    ).action === "invalidate"
  );
}

export function shouldSignOutAfterProfileUpdate({
  remoteSessionId,
  localSessionId,
  claimingId,
  uid,
} = {}) {
  return shouldInvalidateSession(remoteSessionId, localSessionId, claimingId, {
    uid,
  });
}
