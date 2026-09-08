import { describe, expect, it } from "vitest";
import {
  applyRefundToSubscription,
  applySuccessfulPayment,
  computeNewExpiresAt,
  displaySubscriptionStatus,
  isSubscriptionCurrentlyActive,
} from "./subscription.js";

const NOW = new Date("2026-09-25T09:00:00.000Z");

describe("subscription renewal", () => {
  it("stacks 30 days from an ACTIVE future expiry", () => {
    const expires = computeNewExpiresAt({
      now: NOW,
      currentExpiresAt: new Date("2026-10-05T09:00:00.000Z"),
      currentStatus: "ACTIVE",
      periodDays: 30,
    });
    expect(expires.toISOString()).toBe("2026-11-04T09:00:00.000Z");
  });

  it("starts from now when the subscription is expired", () => {
    const expires = computeNewExpiresAt({
      now: NOW,
      currentExpiresAt: new Date("2026-09-01T09:00:00.000Z"),
      currentStatus: "EXPIRED",
      periodDays: 30,
    });
    expect(expires.toISOString()).toBe("2026-10-25T09:00:00.000Z");
  });
});

describe("applySuccessfulPayment", () => {
  const settings = { monthlyPrice: 5000, currency: "TZS", periodDays: 30 };

  it("does not activate from PENDING, FAILED, CANCELLED, or REFUNDED", () => {
    for (const status of ["PENDING", "FAILED", "CANCELLED", "REFUNDED"]) {
      const result = applySuccessfulPayment({
        payment: { status, paymentId: "p1" },
        settings,
        now: NOW,
      });
      expect(result.applied).toBe(false);
    }
  });

  it("activates a new subscription on SUCCESS", () => {
    const result = applySuccessfulPayment({
      payment: {
        status: "SUCCESS",
        paymentId: "pay-1",
        tenantId: "tenant-a",
        providerRef: "prov-1",
      },
      settings,
      now: NOW,
      tenantId: "tenant-a",
    });
    expect(result.applied).toBe(true);
    expect(result.subscription.status).toBe("ACTIVE");
    expect(result.subscription.expiresAt.toISOString()).toBe(
      "2026-10-25T09:00:00.000Z"
    );
  });

  it("does not extend twice for the same SUCCESS payment", () => {
    const first = applySuccessfulPayment({
      payment: { status: "SUCCESS", paymentId: "pay-1", providerRef: "prov-1" },
      settings,
      now: NOW,
      tenantId: "tenant-a",
    });
    const second = applySuccessfulPayment({
      existingSubscription: first.subscription,
      payment: { status: "SUCCESS", paymentId: "pay-1", providerRef: "prov-1" },
      settings,
      now: NOW,
      tenantId: "tenant-a",
    });
    expect(second.applied).toBe(false);
    expect(second.reason).toBe("already_applied");
    expect(second.subscription.expiresAt).toEqual(first.subscription.expiresAt);
  });
});

describe("refund and display", () => {
  it("removes active entitlement on refund", () => {
    const refunded = applyRefundToSubscription({
      subscription: {
        status: "ACTIVE",
        expiresAt: new Date("2026-11-04T09:00:00.000Z"),
      },
      now: NOW,
    });
    expect(refunded.subscription.status).toBe("REFUNDED");
    expect(isSubscriptionCurrentlyActive(refunded.subscription, NOW.getTime())).toBe(
      false
    );
  });

  it("grants entitlement only for ACTIVE subscriptions with a future expiry", () => {
    expect(
      isSubscriptionCurrentlyActive(
        { status: "ACTIVE", expiresAt: new Date("2026-10-05T09:00:00.000Z") },
        NOW.getTime()
      )
    ).toBe(true);
    expect(
      isSubscriptionCurrentlyActive(
        { status: "ACTIVE", expiresAt: new Date("2026-09-01T09:00:00.000Z") },
        NOW.getTime()
      )
    ).toBe(false);
    for (const status of ["PENDING", "EXPIRED", "REFUNDED", "FAILED", "CANCELLED"]) {
      expect(
        isSubscriptionCurrentlyActive(
          { status, expiresAt: new Date("2026-10-05T09:00:00.000Z") },
          NOW.getTime()
        )
      ).toBe(false);
    }
  });

  it("treats an ACTIVE record past expiresAt as expired for display", () => {
    expect(
      displaySubscriptionStatus(
        { status: "ACTIVE", expiresAt: new Date("2026-09-01T00:00:00.000Z") },
        NOW.getTime()
      )
    ).toBe("EXPIRED");
  });
});
