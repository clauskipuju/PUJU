import { describe, expect, it } from "vitest";
import {
  authorizeAdminListingAction,
  canClientDeleteReports,
  canClientListAllReports,
  canClientModifyModerationReview,
  canClientReadModerationReviews,
  canClientUpdateReportStatus,
  isAuthorizedAdmin,
} from "./adminAuth.js";
import {
  canClientReadModerationReview,
  canClientWriteModerationReview,
} from "./reviews.js";
import { buildHouseModerationFields } from "./listingModeration.js";
import { MODERATION_STATUSES } from "./result.js";
import { isDuplicateReport } from "./reports.js";

describe("admin action authorization", () => {
  const adminToken = { claims: { admin: true } };

  it("does not trust a Firestore user role of admin", () => {
    expect(
      isAuthorizedAdmin({
        tokenResult: { claims: {} },
        userDoc: { role: "admin", isAdmin: true },
      })
    ).toBe(false);
  });

  it("requires the Firebase custom admin claim", () => {
    expect(isAuthorizedAdmin({ tokenResult: adminToken })).toBe(true);
    expect(
      authorizeAdminListingAction({
        action: "approve",
        tokenResult: { claims: {} },
        actorId: "a1",
        ownerId: "o1",
      }).ok
    ).toBe(false);
    expect(
      authorizeAdminListingAction({
        action: "approve",
        tokenResult: adminToken,
        actorId: "a1",
        ownerId: "o1",
      }).ok
    ).toBe(true);
  });

  it("blocks an owner from approving their own listing", () => {
    expect(
      authorizeAdminListingAction({
        action: "approve",
        tokenResult: adminToken,
        actorId: "owner-1",
        ownerId: "owner-1",
      })
    ).toEqual({ ok: false, reason: "owner_self_approval" });

    expect(
      buildHouseModerationFields({
        allowed: true,
        status: MODERATION_STATUSES.APPROVED,
        categories: [],
        reason: "",
      }).moderationStatus
    ).toBe(MODERATION_STATUSES.PENDING);
  });

  it("prevents normal users from listing reports or modifying reviews", () => {
    const guest = { tokenResult: { claims: {} } };
    expect(canClientListAllReports(guest)).toBe(false);
    expect(canClientReadModerationReviews(guest)).toBe(false);
    expect(canClientModifyModerationReview(guest)).toBe(false);
    expect(canClientWriteModerationReview({ isAdmin: false })).toBe(false);
    expect(canClientReadModerationReview({ isAdmin: false })).toBe(false);
    expect(canClientUpdateReportStatus({ tokenResult: guest.tokenResult })).toBe(false);
    expect(canClientDeleteReports({ tokenResult: guest.tokenResult })).toBe(false);
    expect(canClientListAllReports({ tokenResult: adminToken })).toBe(true);
  });

  it("still blocks duplicate reports from the same user", () => {
    expect(
      isDuplicateReport(
        [{ propertyId: "h1", reporterId: "u1" }],
        { propertyId: "h1", reporterId: "u1" }
      )
    ).toBe(true);
  });
});
