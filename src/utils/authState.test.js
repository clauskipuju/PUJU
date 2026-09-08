import { describe, expect, it } from "vitest";
import {
  getPrimaryDashboardPath,
  getRoleDashboardPath,
  isSignedInAuthState,
  nextAdminFlagAfterClaimError,
  resolveAuthLoading,
  shouldForceRefreshIdToken,
  shouldSignOutOnProfileLoadFailure,
} from "./authState.js";

describe("resolveAuthLoading", () => {
  it("waits until Firebase Auth has initialized", () => {
    expect(
      resolveAuthLoading({
        authReady: false,
        user: null,
        profileReady: true,
        claimsReady: true,
      })
    ).toBe(true);
  });

  it("is ready when logged out after Auth initializes", () => {
    expect(
      resolveAuthLoading({
        authReady: true,
        user: null,
        profileReady: true,
        claimsReady: true,
      })
    ).toBe(false);
  });

  it("waits for both the Firestore profile and ID token claims", () => {
    const user = { uid: "56EUNQ4CiQaCR6jeZcGDM2lroFz1" };

    expect(
      resolveAuthLoading({
        authReady: true,
        user,
        profileReady: true,
        claimsReady: false,
      })
    ).toBe(true);

    expect(
      resolveAuthLoading({
        authReady: true,
        user,
        profileReady: false,
        claimsReady: true,
      })
    ).toBe(true);

    expect(
      resolveAuthLoading({
        authReady: true,
        user,
        profileReady: true,
        claimsReady: true,
      })
    ).toBe(false);
  });

  it("does not treat a signed-in user as logged out while claims refresh", () => {
    const user = { uid: "owner-1" };
    expect(
      isSignedInAuthState({
        authReady: true,
        user,
      })
    ).toBe(true);
    expect(
      resolveAuthLoading({
        authReady: true,
        user,
        profileReady: true,
        claimsReady: true,
      })
    ).toBe(false);
  });

  it("does not sign out when profile loading fails", () => {
    expect(shouldSignOutOnProfileLoadFailure()).toBe(false);
  });

  it("keeps a known admin flag when claim refresh fails for the same user", () => {
    expect(
      nextAdminFlagAfterClaimError({ previousIsAdmin: true, sameUser: true })
    ).toBe(true);
    expect(
      nextAdminFlagAfterClaimError({ previousIsAdmin: true, sameUser: false })
    ).toBe(false);
  });

  it("preserves tenant, owner, and agent dashboard routing", () => {
    expect(getRoleDashboardPath("Mpangaji")).toBe("/tenant-dashboard");
    expect(getRoleDashboardPath("Mmiliki wa Nyumba")).toBe("/owner-dashboard");
    expect(getRoleDashboardPath("Dalali")).toBe("/agent-dashboard");
  });
});

describe("shouldForceRefreshIdToken", () => {
  it("refreshes once per signed-in uid, not on every token callback", () => {
    expect(shouldForceRefreshIdToken(null, "u1")).toBe(true);
    expect(shouldForceRefreshIdToken("u1", "u1")).toBe(false);
    expect(shouldForceRefreshIdToken("u1", "u2")).toBe(true);
    expect(shouldForceRefreshIdToken("u1", null)).toBe(false);
  });

  it("does not treat a token refresh for the same uid as a logout", () => {
    expect(shouldForceRefreshIdToken("u1", "u1")).toBe(false);
    expect(shouldSignOutOnProfileLoadFailure()).toBe(false);
  });
});

describe("dashboard paths", () => {
  it("keeps tenant/owner/agent dashboards for Firestore roles", () => {
    expect(getRoleDashboardPath("Mpangaji")).toBe("/tenant-dashboard");
    expect(getRoleDashboardPath("Mmiliki wa Nyumba")).toBe("/owner-dashboard");
    expect(getRoleDashboardPath("Dalali")).toBe("/agent-dashboard");
  });

  it("sends admins to /admin even when the Firestore role is Mpangaji", () => {
    expect(
      getPrimaryDashboardPath({ role: "Mpangaji", isAdmin: true })
    ).toBe("/admin");
    expect(
      getPrimaryDashboardPath({ role: "Mpangaji", isAdmin: false })
    ).toBe("/tenant-dashboard");
    expect(
      getPrimaryDashboardPath({
        role: "Mpangaji",
        isAdmin: true,
        emailVerified: false,
      })
    ).toBe("/verify-email");
  });
});
