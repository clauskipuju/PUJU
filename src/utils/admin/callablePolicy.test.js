import { describe, expect, it } from "vitest";
import {
  authorizeAdminCallable,
  collectEligibleBroadcastRecipientIds,
  isAllowedProductRole,
  isPrivilegedRoleAlias,
  validateBroadcastInput,
  validateSuspendInput,
} from "../../../functions/lib/policy.js";

describe("client-visible admin policy", () => {
  it("keeps admin authorization on the ID token claim", () => {
    expect(
      authorizeAdminCallable({
        auth: { uid: "u1", token: { admin: false } },
      }).ok
    ).toBe(false);
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: false } },
      }).ok
    ).toBe(false);
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: true } },
      })
    ).toEqual({ ok: true, uid: "a1" });
  });

  it("rejects self-service privileged roles and empty broadcasts", () => {
    expect(isAllowedProductRole("Mpangaji")).toBe(true);
    expect(isPrivilegedRoleAlias("admin")).toBe(true);
    expect(validateBroadcastInput({ title: "", message: "Hi" }).ok).toBe(false);
    expect(
      validateSuspendInput({ targetUid: "a1", actorUid: "a1" }).reason
    ).toBe("self_target");
  });

  it("defaults a missing broadcast recipient and rejects invalid values", () => {
    expect(
      validateBroadcastInput({
        title: "PUJU announcement",
        message: "Please review the latest updates.",
      }).recipient
    ).toBe("all");
    expect(
      validateBroadcastInput({
        title: "PUJU announcement",
        message: "Please review the latest updates.",
        recipient: "staff",
      }).reason
    ).toBe("invalid_recipient");
    expect(
      collectEligibleBroadcastRecipientIds(
        [{ id: "u1", role: "Mpangaji", accountStatus: "active" }],
        "tenant"
      )
    ).toEqual(["u1"]);
  });
});
