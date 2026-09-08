import { describe, expect, it } from "vitest";
import {
  canListAllUsers,
  canReadUserPrivateProfile,
  countPropertiesByOwner,
  formatUserLocation,
  matchesUserSearch,
  resolveAdminRouteAccess,
  summarizeOwnerProperties,
} from "./userManagement.js";
import { isAdminUser } from "../moderation/adminAuth.js";
import { canAccessAdminActivity, buildAdminActivityRecord } from "./adminActivity.js";

describe("admin claim access", () => {
  it("recognizes the admin custom claim only", () => {
    expect(isAdminUser({ claims: { admin: true } })).toBe(true);
    expect(isAdminUser({ tokenResult: { claims: { admin: true } } })).toBe(true);
    expect(isAdminUser({ role: "admin", isAdmin: true })).toBe(false);
    expect(isAdminUser(null)).toBe(false);
  });

  it("rejects unauthenticated and non-admin route access", () => {
    expect(resolveAdminRouteAccess({ loading: false, user: null, isAdmin: false })).toEqual({
      status: "unauthenticated",
    });
    expect(
      resolveAdminRouteAccess({ loading: false, user: { uid: "u1", emailVerified: true }, isAdmin: false })
    ).toEqual({ status: "denied" });
    expect(
      resolveAdminRouteAccess({
        loading: false,
        user: { uid: "a1", emailVerified: true },
        isAdmin: true,
      })
    ).toEqual({ status: "allow" });
    expect(
      resolveAdminRouteAccess({
        loading: false,
        user: { uid: "a1", emailVerified: false },
        isAdmin: true,
      })
    ).toEqual({ status: "unverified" });
  });

  it("allows admin routes from the token claim even if Firestore role is Mpangaji", () => {
    expect(
      resolveAdminRouteAccess({
        loading: true,
        user: { uid: "56EUNQ4CiQaCR6jeZcGDM2lroFz1" },
        isAdmin: false,
      })
    ).toEqual({ status: "loading" });
    expect(
      resolveAdminRouteAccess({
        loading: false,
        user: { uid: "56EUNQ4CiQaCR6jeZcGDM2lroFz1", emailVerified: true },
        isAdmin: true,
      })
    ).toEqual({ status: "allow" });
  });
});

describe("user management privacy and counts", () => {
  it("lets admins list users and read private profiles", () => {
    expect(canListAllUsers({ isAdmin: true })).toBe(true);
    expect(canListAllUsers({ isAdmin: false })).toBe(false);
    expect(
      canReadUserPrivateProfile({ isAdmin: true, viewerId: "a", targetId: "b" })
    ).toBe(true);
    expect(
      canReadUserPrivateProfile({ isAdmin: false, viewerId: "a", targetId: "a" })
    ).toBe(true);
    expect(
      canReadUserPrivateProfile({ isAdmin: false, viewerId: "a", targetId: "b" })
    ).toBe(false);
  });

  it("counts properties by ownerId and keeps search/location honest", () => {
    const houses = [
      { ownerId: "u1", moderationStatus: "approved" },
      { ownerId: "u1", moderationStatus: "pending" },
      { ownerId: "u2", moderationStatus: "approved" },
    ];
    expect(countPropertiesByOwner(houses, "u1")).toBe(2);
    expect(summarizeOwnerProperties(houses, "u1")).toMatchObject({
      total: 2,
      approved: 1,
      pending: 1,
    });
    expect(formatUserLocation({}, "Location not provided")).toBe(
      "Location not provided"
    );
    expect(
      matchesUserSearch(
        { fullName: "Asha Ali", email: "asha@example.com", phone: "0711" },
        "asha"
      )
    ).toBe(true);
  });

  it("keeps admin activity private and free of secrets", () => {
    expect(canAccessAdminActivity({ isAdmin: false })).toBe(false);
    expect(canAccessAdminActivity({ isAdmin: true })).toBe(true);
    expect(
      buildAdminActivityRecord({
        adminUid: "a1",
        action: "USER_SUSPENDED",
        targetUserId: "u1",
        metadata: { password: "secret", status: "suspended" },
      }).metadata
    ).toEqual({ status: "suspended" });
  });
});
