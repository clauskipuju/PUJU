import { describe, expect, it } from "vitest";
import {
  buildVerificationActionCodeSettings,
  canCreateAdminFromClient,
  isAllowedProductRole,
  isFirebaseEmailVerified,
  normalizeEmail,
  postAuthDestination,
  resolveVerificationRefreshResult,
  resolveVerifiedRouteAccess,
  sendPasswordResetForAddress,
  sendVerificationEmailForUser,
  shouldAllowResendVerification,
  validateRegistration,
  verifyEmailBodyKey,
} from "./emailVerification.js";

describe("email verification access", () => {
  it("blocks unverified signup from application routes", () => {
    expect(
      resolveVerifiedRouteAccess({
        loading: false,
        user: { uid: "u1", emailVerified: false },
      }).status
    ).toBe("unverified");
    expect(
      postAuthDestination({
        user: { emailVerified: false },
        role: "Mpangaji",
        isAdmin: true,
      })
    ).toBe("/verify-email");
  });

  it("allows verified signup destinations", () => {
    const user = { uid: "u1", emailVerified: true };
    expect(isFirebaseEmailVerified(user)).toBe(true);
    expect(resolveVerifiedRouteAccess({ loading: false, user }).status).toBe(
      "allow"
    );
    expect(postAuthDestination({ user, role: "Mpangaji" })).toBe("/");
    expect(postAuthDestination({ user, role: "Mmiliki wa Nyumba" })).toBe("/");
    expect(postAuthDestination({ user, role: "Dalali" })).toBe("/");
    expect(postAuthDestination({ user, isAdmin: true })).toBe("/");
    expect(["/tenant-dashboard", "/owner-dashboard", "/agent-dashboard", "/admin"]).not.toContain(
      postAuthDestination({ user, role: "Mpangaji" })
    );
  });

  it("blocks unverified admin claims from app access", () => {
    expect(
      postAuthDestination({
        user: { emailVerified: false },
        isAdmin: true,
      })
    ).toBe("/verify-email");
    expect(
      resolveVerifiedRouteAccess({
        loading: false,
        user: { uid: "admin", emailVerified: false },
      }).status
    ).toBe("unverified");
  });

  it("waits while auth is loading instead of treating the user as logged out", () => {
    expect(
      resolveVerifiedRouteAccess({
        loading: true,
        user: { uid: "u1", emailVerified: true },
      }).status
    ).toBe("loading");
  });
});

describe("registration security", () => {
  it("normalizes email whitespace and case", () => {
    expect(normalizeEmail("  Owner@Example.COM ")).toBe("owner@example.com");
  });

  it("rejects admin role and client-made admin access", () => {
    expect(canCreateAdminFromClient()).toBe(false);
    expect(isAllowedProductRole("admin")).toBe(false);
    expect(
      validateRegistration({
        email: "a@b.com",
        password: "secret12",
        confirmPassword: "secret12",
        role: "admin",
      }).ok
    ).toBe(false);
  });

  it("does not return the password in validation results", () => {
    const result = validateRegistration({
      email: "a@b.com",
      password: "secret12",
      confirmPassword: "secret12",
      role: "Mpangaji",
    });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain("secret12");
  });

  it("allows resend after the cooldown and keeps refresh honest", () => {
    expect(
      shouldAllowResendVerification({
        lastSentAt: 1_000,
        now: 1_000 + 60_000,
        minIntervalMs: 60_000,
      })
    ).toBe(true);
    expect(
      shouldAllowResendVerification({
        lastSentAt: 1_000,
        now: 1_000 + 10_000,
        minIntervalMs: 60_000,
      })
    ).toBe(false);
    expect(resolveVerificationRefreshResult({ emailVerified: true })).toBe(
      "verified"
    );
    expect(resolveVerificationRefreshResult({ emailVerified: false })).toBe(
      "still_unverified"
    );
  });
});

describe("verification email send result", () => {
  it("does not report success when Firebase rejects the send", async () => {
    const error = { code: "auth/too-many-requests", message: "quota" };
    const result = await sendVerificationEmailForUser(
      { uid: "u1", emailVerified: false },
      async () => {
        throw error;
      }
    );
    expect(result).toEqual({
      ok: false,
      reason: "firebase",
      error,
    });
  });

  it("reports success only after the sender resolves", async () => {
    const result = await sendVerificationEmailForUser(
      { uid: "u1", emailVerified: false },
      async () => {}
    );
    expect(result).toEqual({ ok: true });
  });

  it("uses unsent copy when registration could not send the email", () => {
    expect(verifyEmailBodyKey({ sendFailed: true })).toBe(
      "verifyEmail.bodyUnsent"
    );
    expect(verifyEmailBodyKey({ sendFailed: false })).toBe("verifyEmail.body");
  });

  it("builds a HTTPS continue URL for the verification email link", () => {
    expect(
      buildVerificationActionCodeSettings({
        windowOrigin: "http://localhost:5173",
      }).url
    ).toBe("https://kipuju.co.tz/verify-email");
    expect(
      buildVerificationActionCodeSettings({
        envOrigin: "https://kipuju.co.tz",
        windowOrigin: "https://puju-tz.web.app",
      })
    ).toEqual({
      url: "https://kipuju.co.tz/verify-email",
      handleCodeInApp: false,
    });
  });

  it("falls back to the default handler if the continue URL is not authorized", async () => {
    const calls = [];
    const result = await sendVerificationEmailForUser(
      { uid: "u1", emailVerified: false },
      async (_user, settings) => {
        calls.push(settings || null);
        if (settings) {
          const error = new Error("bad continue");
          error.code = "auth/unauthorized-continue-uri";
          throw error;
        }
      },
      { url: "https://kipuju.co.tz/verify-email", handleCodeInApp: false }
    );
    expect(result).toEqual({ ok: true, usedDefaultHandler: true });
    expect(calls).toHaveLength(2);
  });

  it("sends a password reset only for a valid email", async () => {
    expect(await sendPasswordResetForAddress("", async () => {})).toEqual({
      ok: false,
      reason: "invalid_email",
    });
    const sent = [];
    const result = await sendPasswordResetForAddress(
      "  Owner@Example.COM ",
      async (email) => {
        sent.push(email);
      }
    );
    expect(result).toEqual({ ok: true, email: "owner@example.com" });
    expect(sent).toEqual(["owner@example.com"]);
  });
});
