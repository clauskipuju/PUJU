import { describe, expect, it } from "vitest";
import { resolveAdminRouteAccess } from "./userManagement.js";
import { buildAdminActivityRecord, canAccessAdminActivity } from "./adminActivity.js";
import {
  activityActionForListingDecision,
  activityActionForReportStatus,
  canOwnerChangeModerationField,
  canUpdateReportStatus,
  emptyStateKeyForTab,
  formatReportCountLabel,
  getModerationSearchStrategy,
  housesQuerySpecForTab,
  isListingVisibleOnPublicHome,
  isValidReportStatus,
  matchesModerationSearch,
  ownerFacingModerationReason,
  ownerMaySetModerationStatus,
  ownerUpdateTouchesLockedModeration,
  publicListingOmitsAdminFields,
  reportsAutoRejectProperty,
  tenantMayModerateListing,
  uniquePropertyIdsFromReports,
  validateAdminModerationAction,
  ADMIN_MODERATION_PAGE_SIZE,
} from "./moderationDashboard.js";
import { ADMIN_LISTING_ACTIONS, buildAdminListingUpdate, buildAdminReportUpdate } from "../moderation/admin.js";
import { authorizeAdminListingAction, canClientDeleteReports, canClientListAllReports, canClientReadModerationReviews, canClientUpdateReportStatus } from "../moderation/adminAuth.js";
import { buildModerationReviewRecord } from "../moderation/reviews.js";
import { filterAndSortListings } from "../listingDisplay.js";
import { getAdminErrorMessageKey } from "../firebaseError.js";

const adminToken = { claims: { admin: true } };
const userToken = { claims: {} };

describe("admin moderation access", () => {
  it("allows an admin, denies a non-admin, and sends guests to login", () => {
    expect(
      resolveAdminRouteAccess({ loading: false, user: { uid: "a1", emailVerified: true }, isAdmin: true })
    ).toEqual({ status: "allow" });
    expect(
      resolveAdminRouteAccess({ loading: false, user: { uid: "u1", emailVerified: true }, isAdmin: false })
    ).toEqual({ status: "denied" });
    expect(
      resolveAdminRouteAccess({ loading: false, user: null, isAdmin: false })
    ).toEqual({ status: "unauthenticated" });
  });
});

describe("moderation queue visibility", () => {
  const houses = [
    { id: "p1", title: "Pending", moderationStatus: "pending", createdAt: new Date("2026-08-19") },
    { id: "a1", title: "Approved", moderationStatus: "approved", createdAt: new Date("2026-08-18") },
    { id: "f1", title: "Flagged", moderationStatus: "flagged", createdAt: new Date("2026-08-17") },
    { id: "r1", title: "Rejected", moderationStatus: "rejected", createdAt: new Date("2026-08-16") },
  ];

  it("keeps pending, approved, flagged, and rejected visible to admin helpers", () => {
    expect(houses.map((house) => house.moderationStatus)).toEqual([
      "pending",
      "approved",
      "flagged",
      "rejected",
    ]);
    expect(housesQuerySpecForTab("pending").where).toEqual([["moderationStatus", "==", "pending"]]);
    expect(housesQuerySpecForTab("approved").pageSize).toBe(ADMIN_MODERATION_PAGE_SIZE);
  });

  it("hides pending, flagged, and rejected from public Home", () => {
    const publicIds = filterAndSortListings({ houses, publicOnly: true }).map((house) => house.id);
    expect(publicIds).toEqual(["a1"]);
    expect(isListingVisibleOnPublicHome(houses[0])).toBe(false);
    expect(isListingVisibleOnPublicHome(houses[1])).toBe(true);
    expect(isListingVisibleOnPublicHome(houses[2])).toBe(false);
    expect(isListingVisibleOnPublicHome(houses[3])).toBe(false);
  });
});

describe("moderation actions", () => {
  it("lets an admin approve, reject, and flag", () => {
    const base = {
      tokenResult: adminToken,
      actorId: "admin-1",
      ownerId: "owner-1",
    };
    expect(validateAdminModerationAction({ action: "approve", ...base }).ok).toBe(true);
    expect(
      validateAdminModerationAction({ action: "reject", reason: "scam", ...base }).ok
    ).toBe(true);
    expect(
      validateAdminModerationAction({ action: "flag", reason: "user_report", ...base }).ok
    ).toBe(true);
    expect(buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.APPROVE, { adminId: "admin-1" })).toMatchObject({
      moderationStatus: "approved",
      moderationDecision: "approved",
      moderationReviewedBy: "admin-1",
    });
    expect(buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.REJECT, { reason: "scam", adminId: "admin-1" })).toMatchObject({
      moderationStatus: "rejected",
      moderationDecision: "rejected",
      moderationReason: "scam",
    });
    expect(buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.FLAG, { reason: "user_report" })).toMatchObject({
      moderationStatus: "flagged",
      moderationDecision: "flagged",
    });
  });

  it("requires a reason to reject or flag", () => {
    const base = {
      tokenResult: adminToken,
      actorId: "admin-1",
      ownerId: "owner-1",
    };
    expect(validateAdminModerationAction({ action: "reject", reason: "", ...base })).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(validateAdminModerationAction({ action: "flag", reason: "   ", ...base })).toEqual({
      ok: false,
      reason: "reason_required",
    });
  });

  it("does not write createdAt during approval", () => {
    expect(buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.APPROVE, { adminId: "a1" })).not.toHaveProperty("createdAt");
  });
});

describe("moderation security", () => {
  it("blocks owner self-approval and moderation decision edits", () => {
    expect(
      authorizeAdminListingAction({
        action: "approve",
        tokenResult: adminToken,
        actorId: "owner-1",
        ownerId: "owner-1",
      }).reason
    ).toBe("owner_self_approval");
    expect(canOwnerChangeModerationField("moderationDecision")).toBe(false);
    expect(
      ownerUpdateTouchesLockedModeration(
        { moderationDecision: "approved", moderationAdminNote: "private" },
        { moderationDecision: "rejected", moderationAdminNote: "private" }
      )
    ).toBe(true);
    expect(
      ownerMaySetModerationStatus({
        previousStatus: "pending",
        nextStatus: "approved",
        contentChanged: false,
      })
    ).toBe(false);
  });

  it("blocks tenants and ordinary users from approve, reviews, and reports", () => {
    expect(tenantMayModerateListing()).toBe(false);
    expect(
      validateAdminModerationAction({
        action: "approve",
        tokenResult: userToken,
        actorId: "tenant-1",
        ownerId: "owner-1",
      }).ok
    ).toBe(false);
    expect(canClientReadModerationReviews({ tokenResult: userToken })).toBe(false);
    expect(canClientListAllReports({ tokenResult: userToken })).toBe(false);
    expect(canClientUpdateReportStatus({ tokenResult: userToken })).toBe(false);
    expect(canUpdateReportStatus({ tokenResult: userToken })).toBe(false);
    expect(canClientDeleteReports({ tokenResult: userToken })).toBe(false);
    expect(canClientUpdateReportStatus({ tokenResult: adminToken })).toBe(true);
    expect(canUpdateReportStatus({ tokenResult: userToken })).toBe(false);
    expect(canUpdateReportStatus({ isAdmin: true })).toBe(false);
    expect(isValidReportStatus("resolved")).toBe(true);
    expect(buildAdminReportUpdate("resolved", { adminId: "a1" }).status).toBe("resolved");
  });

  it("does not auto-reject a property because of one report", () => {
    expect(reportsAutoRejectProperty()).toBe(false);
  });
});

describe("moderation history and activity", () => {
  it("stores previous and new status on a review", () => {
    const review = buildModerationReviewRecord({
      propertyId: "h1",
      propertyOwnerId: "o1",
      adminUid: "a1",
      previousStatus: "pending",
      newStatus: "flagged",
      decision: "flagged",
      reason: "suspicious_image",
      createdAt: new Date("2026-08-18T10:00:00.000Z"),
    });
    expect(review).toMatchObject({
      propertyId: "h1",
      propertyOwnerId: "o1",
      adminUid: "a1",
      previousStatus: "pending",
      newStatus: "flagged",
      decision: "flagged",
      reason: "suspicious_image",
    });
  });

  it("logs approve, reject, flag, and report actions without secrets", () => {
    expect(activityActionForListingDecision("approve")).toBe("PROPERTY_APPROVED");
    expect(activityActionForListingDecision("reject")).toBe("PROPERTY_REJECTED");
    expect(activityActionForListingDecision("flag")).toBe("PROPERTY_FLAGGED");
    expect(activityActionForReportStatus("resolved")).toBe("REPORT_RESOLVED");
    expect(activityActionForReportStatus("dismissed")).toBe("REPORT_DISMISSED");
    expect(canAccessAdminActivity({ isAdmin: false })).toBe(false);
    expect(
      buildAdminActivityRecord({
        adminUid: "a1",
        action: "PROPERTY_APPROVED",
        targetUserId: "o1",
        targetPropertyId: "h1",
        metadata: { token: "secret", propertyId: "h1" },
      })
    ).toMatchObject({
      action: "PROPERTY_APPROVED",
      targetPropertyId: "h1",
      metadata: { propertyId: "h1" },
    });
  });
});

describe("moderation dashboard helpers", () => {
  it("searches by title, owner, and property id without inventing counts", () => {
    const listing = { id: "abc123abc123abc123", title: "Sea View", ownerName: "Asha" };
    expect(getModerationSearchStrategy(listing.id).type).toBe("id");
    expect(matchesModerationSearch(listing, "sea")).toBe(true);
    expect(matchesModerationSearch(listing, "asha")).toBe(true);
    expect(matchesModerationSearch(listing, listing.id)).toBe(true);
    expect(formatReportCountLabel(0, (key) => key)).toBe("admin.moderation.noReports");
    expect(formatReportCountLabel(3, (key, vars) => `${key}:${vars.count}`)).toBe(
      "admin.moderation.reportCount:3"
    );
    expect(uniquePropertyIdsFromReports([{ propertyId: "h1" }, { propertyId: "h1" }, { propertyId: "h2" }])).toEqual([
      "h1",
      "h2",
    ]);
  });

  it("keeps owner-facing reasons free of private admin notes", () => {
    const t = (key) => key;
    expect(
      ownerFacingModerationReason(
        { moderationStatus: "rejected", moderationReason: "scam", moderationAdminNote: "internal" },
        t
      )
    ).toBe("admin.rejectReason.scam");
    expect(
      ownerFacingModerationReason(
        { moderationStatus: "rejected", moderationReason: "awaiting_admin_approval" },
        t
      )
    ).toBe("");
    expect(
      publicListingOmitsAdminFields({
        title: "House",
        moderationAdminNote: null,
        moderationDecision: undefined,
      })
    ).toBe(true);
    expect(emptyStateKeyForTab("pending")).toBe("admin.moderation.emptyPending");
    expect(emptyStateKeyForTab("reported", true)).toBe("admin.moderation.emptySearch");
  });

  it("surfaces permission and index errors instead of empty data", () => {
    expect(getAdminErrorMessageKey({ code: "permission-denied" })).toBe("admin.error.permission");
    expect(getAdminErrorMessageKey({ code: "failed-precondition" })).toBe("admin.error.index");
    expect(getAdminErrorMessageKey({ code: "unavailable" })).toBe("admin.error.unavailable");
  });
});
