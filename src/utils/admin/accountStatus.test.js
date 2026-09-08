import { describe, expect, it } from "vitest";
import { ACCOUNT_STATUSES } from "../moderation/admin.js";
import {
  buildAccountStatusUpdate,
  canAdminUpdateUserFields,
  canSelfUpdateUserFields,
  canUserChangeAccountStatus,
  getAccountStatus,
  isAccountActive,
  isAccountBlocked,
  removalKeepsHistoricalRecords,
} from "./accountStatus.js";

describe("account status", () => {
  it("treats missing status as active", () => {
    expect(getAccountStatus({})).toBe(ACCOUNT_STATUSES.ACTIVE);
    expect(isAccountActive({})).toBe(true);
    expect(isAccountBlocked({})).toBe(false);
  });

  it("builds suspend, unsuspend, and remove updates without cascade deletion", () => {
    expect(
      buildAccountStatusUpdate(ACCOUNT_STATUSES.SUSPENDED, { adminId: "a1" })
        .accountStatus
    ).toBe("suspended");
    expect(
      buildAccountStatusUpdate(ACCOUNT_STATUSES.ACTIVE, { adminId: "a1" })
        .accountStatus
    ).toBe("active");
    expect(
      buildAccountStatusUpdate(ACCOUNT_STATUSES.REMOVED, { adminId: "a1" })
        .accountStatus
    ).toBe("removed");
    expect(removalKeepsHistoricalRecords()).toMatchObject({
      deletesAuthAccount: false,
      cascadeDeletesHouses: false,
      cascadeDeletesMessages: false,
      cascadeDeletesRequests: false,
    });
  });

  it("prevents self-suspend and non-admin suspend", () => {
    expect(
      canUserChangeAccountStatus({
        actorIsAdmin: false,
        actorId: "u1",
        targetId: "u2",
      })
    ).toBe(false);
    expect(
      canUserChangeAccountStatus({
        actorIsAdmin: true,
        actorId: "u1",
        targetId: "u1",
      })
    ).toBe(false);
    expect(
      canUserChangeAccountStatus({
        actorIsAdmin: true,
        actorId: "admin",
        targetId: "u2",
      })
    ).toBe(true);
    expect(canSelfUpdateUserFields(["fullName", "phone"])).toBe(true);
    expect(canSelfUpdateUserFields(["accountStatus"])).toBe(false);
    expect(canSelfUpdateUserFields(["suspensionReason"])).toBe(false);
    expect(canAdminUpdateUserFields(["fullName"])).toBe(false);
    expect(canAdminUpdateUserFields(["accountStatus"])).toBe(true);
  });
});
