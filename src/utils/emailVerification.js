import { MIN_PASSWORD_LENGTH } from "./accountSecurity.js";

export const PRODUCT_ROLES = ["Mpangaji", "Mmiliki wa Nyumba", "Dalali"];

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function isFirebaseEmailVerified(user) {
  return user?.emailVerified === true;
}

export function canCreateAdminFromClient() {
  return false;
}

export function shouldAllowResendVerification({
  lastSentAt = 0,
  now = Date.now(),
  minIntervalMs = 60_000,
} = {}) {
  return !lastSentAt || now - lastSentAt >= minIntervalMs;
}

export const DEFAULT_VERIFICATION_CONTINUE_ORIGIN = "https://kipuju.co.tz";

export function resolveVerificationContinueOrigin({
  envOrigin = "",
  windowOrigin = "",
} = {}) {
  const candidates = [envOrigin, windowOrigin, DEFAULT_VERIFICATION_CONTINUE_ORIGIN];

  for (const value of candidates) {
    const origin = String(value || "").trim().replace(/\/$/, "");
    if (/^https:\/\/[a-z0-9.-]+$/i.test(origin)) {
      return origin;
    }
  }

  return DEFAULT_VERIFICATION_CONTINUE_ORIGIN;
}

export function buildVerificationActionCodeSettings({
  envOrigin = "",
  windowOrigin = "",
} = {}) {
  return {
    url: `${resolveVerificationContinueOrigin({ envOrigin, windowOrigin })}/verify-email`,
    handleCodeInApp: false,
  };
}

export async function sendPasswordResetForAddress(
  email,
  sendPasswordResetEmailImpl
) {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes("@") || normalized.includes(" ")) {
    return { ok: false, reason: "invalid_email" };
  }

  if (typeof sendPasswordResetEmailImpl !== "function") {
    return { ok: false, reason: "missing_sender" };
  }

  try {
    await sendPasswordResetEmailImpl(normalized);
    return { ok: true, email: normalized };
  } catch (error) {
    return { ok: false, reason: "firebase", error };
  }
}

export async function sendVerificationEmailForUser(
  user,
  sendEmailVerificationImpl,
  actionCodeSettings
) {
  if (!user) {
    return { ok: false, reason: "unauthenticated" };
  }

  if (isFirebaseEmailVerified(user)) {
    return { ok: true, alreadyVerified: true };
  }

  if (typeof sendEmailVerificationImpl !== "function") {
    return { ok: false, reason: "missing_sender" };
  }

  try {
    if (actionCodeSettings) {
      await sendEmailVerificationImpl(user, actionCodeSettings);
    } else {
      await sendEmailVerificationImpl(user);
    }
    return { ok: true };
  } catch (error) {
    if (
      actionCodeSettings &&
      String(error?.code || "") === "auth/unauthorized-continue-uri"
    ) {
      try {
        await sendEmailVerificationImpl(user);
        return { ok: true, usedDefaultHandler: true };
      } catch (fallbackError) {
        return { ok: false, reason: "firebase", error: fallbackError };
      }
    }
    return { ok: false, reason: "firebase", error };
  }
}

export function verifyEmailBodyKey({ sendFailed = false } = {}) {
  return sendFailed ? "verifyEmail.bodyUnsent" : "verifyEmail.body";
}

export function resolveVerificationRefreshResult(user) {
  return isFirebaseEmailVerified(user) ? "verified" : "still_unverified";
}

export function isAllowedProductRole(role) {
  return PRODUCT_ROLES.includes(String(role || ""));
}

export function resolveVerifiedRouteAccess({
  loading = false,
  user = null,
} = {}) {
  if (loading) {
    return { status: "loading" };
  }
  if (!user) {
    return { status: "unauthenticated" };
  }
  if (!isFirebaseEmailVerified(user)) {
    return { status: "unverified" };
  }
  return { status: "allow" };
}

export function postAuthDestination({ user } = {}) {
  if (!isFirebaseEmailVerified(user)) {
    return "/verify-email";
  }
  return "/";
}

export function validateRegistration({
  email,
  password,
  confirmPassword,
  role,
} = {}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !normalizedEmail.includes("@") || normalizedEmail.includes(" ")) {
    return { ok: false, reason: "invalid_email", email: normalizedEmail, role: "" };
  }

  if (!isAllowedProductRole(role) || String(role).toLowerCase() === "admin") {
    return { ok: false, reason: "invalid_role", email: normalizedEmail, role: "" };
  }

  const nextPassword = String(password || "");
  const nextConfirm = String(confirmPassword || "");
  if (nextPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: "password_short", email: normalizedEmail, role };
  }
  if (nextPassword !== nextConfirm) {
    return { ok: false, reason: "password_mismatch", email: normalizedEmail, role };
  }

  return {
    ok: true,
    reason: null,
    email: normalizedEmail,
    role,
  };
}
