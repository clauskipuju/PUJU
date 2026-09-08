/**
 * Consistent Firebase error logging for debugging.
 * User-facing messages should still use alert() to match the existing UI pattern.
 */
export function logFirebaseError(context, error) {
  const code = error?.code || "unknown";
  const message = error?.message || String(error);

  console.error(`[Firebase:${context}]`, code, message);

  return { code, message };
}

/**
 * Classify a Firestore failure without treating permission-denied as "missing".
 */
export function describeFirestoreFailure(error, operation = "unknown") {
  const code = String(error?.code || "unknown");
  const message = error?.message || String(error || "Unknown error");
  const resolvedOperation = error?.pujuOperation || operation;

  let kind = "other";

  if (code === "not-found" || code === "firestore/not-found") {
    kind = "missing";
  } else if (
    code === "permission-denied" ||
    code === "firestore/permission-denied" ||
    code === "storage/unauthorized" ||
    code === "storage/unauthenticated"
  ) {
    kind = "permission_denied";
  } else if (
    code === "unavailable" ||
    code === "firestore/unavailable" ||
    code.includes("network") ||
    code === "deadline-exceeded" ||
    code === "firestore/deadline-exceeded"
  ) {
    kind = "network";
  } else if (
    code === "failed-precondition" ||
    code === "firestore/failed-precondition"
  ) {
    kind = "failed_precondition";
  } else if (
    code === "invalid-argument" ||
    code === "firestore/invalid-argument"
  ) {
    kind = "invalid";
  } else if (
    String(resolvedOperation).startsWith("setDoc") ||
    String(resolvedOperation).startsWith("addDoc")
  ) {
    kind = "failed_create";
  }

  return {
    kind,
    operation: resolvedOperation,
    code,
    message,
    payload: error?.pujuPayload || null,
  };
}

export function formatFirestoreFailure(failure) {
  if (!failure) {
    return "";
  }

  const lines = [
    `Operation: ${failure.operation}`,
    `Firebase error: ${failure.code}`,
    `Kind: ${failure.kind}`,
    `Message: ${failure.message}`,
  ];

  if (failure.payload?.conversationId) {
    lines.push(`Conversation: ${failure.payload.conversationId}`);
  }

  if (failure.payload?.houseId) {
    lines.push(`houseId: ${failure.payload.houseId}`);
  }

  if (failure.payload?.ownerId) {
    lines.push(`ownerId: ${failure.payload.ownerId}`);
  }

  if (failure.payload?.tenantId) {
    lines.push(`tenantId: ${failure.payload.tenantId}`);
  }

  return lines.join("\n");
}

/**
 * Map common Firebase Auth / Firestore codes to short user messages.
 */
export function getFirebaseUserMessage(
  error,
  fallback = "Something went wrong. Please try again."
) {
  const code = error?.code || "";

  const messages = {
    "auth/invalid-credential": "Invalid email or password.",
    "auth/user-not-found": "Invalid email or password.",
    "auth/wrong-password": "Invalid email or password.",
    "auth/email-already-in-use": "This email is already registered.",
    "auth/weak-password": "Password is too weak.",
    "auth/requires-recent-login":
      "Please enter your current password and try again.",
    "auth/too-many-requests":
      "Too many attempts. Please wait a moment and try again.",
    "auth/user-disabled": "This account has been suspended.",
    "permission-denied":
      "You do not have permission to perform this action.",
    "storage/unauthorized":
      "You do not have permission to upload this chat image.",
    "storage/unauthenticated":
      "Sign in again to upload this chat image.",
    unavailable:
      "Service is temporarily unavailable. Please try again.",
  };

  return messages[code] || fallback;
}

export function getAdminErrorMessageKey(error) {
  const failure = describeFirestoreFailure(error);
  if (failure.kind === "permission_denied") {
    return "admin.error.permission";
  }
  if (failure.kind === "failed_precondition") {
    return "admin.error.index";
  }
  if (failure.kind === "network") {
    return "admin.error.unavailable";
  }
  return "admin.loadFail";
}
