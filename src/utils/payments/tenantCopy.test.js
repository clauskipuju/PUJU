import { describe, expect, it } from "vitest";
import { resolveLockedContactCopy, resolveTenantSubscriptionCopy } from "./tenantCopy.js";

const NOW = Date.parse("2026-09-25T09:00:00.000Z");

describe("tenant subscription copy", () => {
  it("says contact access is free when enforcement is OFF", () => {
    expect(
      resolveTenantSubscriptionCopy({
        enforcementEnabled: false,
        subscription: null,
        nowMs: NOW,
      }).messageKey
    ).toBe("pay.contactFree");
  });

  it("asks an unpaid tenant to subscribe when enforcement is ON", () => {
    expect(
      resolveTenantSubscriptionCopy({
        enforcementEnabled: true,
        subscription: null,
        nowMs: NOW,
      }).messageKey
    ).toBe("pay.subscribeUnlock");
  });

  it("shows an active expiry when the subscription is ACTIVE and unexpired", () => {
    const copy = resolveTenantSubscriptionCopy({
      enforcementEnabled: true,
      subscription: {
        status: "ACTIVE",
        expiresAt: new Date("2026-10-05T09:00:00.000Z"),
      },
      nowMs: NOW,
    });
    expect(copy.messageKey).toBe("pay.subscriptionActive");
    expect(copy.showExpires).toBe(true);
  });

  it("asks an expired tenant to renew", () => {
    expect(
      resolveTenantSubscriptionCopy({
        enforcementEnabled: true,
        subscription: {
          status: "ACTIVE",
          expiresAt: new Date("2026-09-01T09:00:00.000Z"),
        },
        nowMs: NOW,
      }).messageKey
    ).toBe("pay.renewUnlock");
  });
});

describe("locked contact copy", () => {
  it("uses renew copy after a past expiry", () => {
    expect(
      resolveLockedContactCopy({
        expiresAt: Date.parse("2026-09-01T09:00:00.000Z"),
        nowMs: NOW,
      })
    ).toBe("pay.renewUnlock");
  });

  it("uses subscribe copy when there is no past expiry", () => {
    expect(resolveLockedContactCopy({ expiresAt: null, nowMs: NOW })).toBe(
      "pay.subscribeUnlock"
    );
  });
});
