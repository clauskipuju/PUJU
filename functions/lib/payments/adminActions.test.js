import { describe, expect, it } from "vitest";
import {
  applyAdminSubscriptionExtension,
  canMarkPaymentRefunded,
  resolveAdminRefundKind,
  validateAdminExtensionInput,
  validateAdminRefundInput,
} from "./adminActions.js";
import { REFUND_KINDS } from "./constants.js";
import { isSubscriptionCurrentlyActive } from "./subscription.js";

const NOW = new Date("2026-09-25T09:00:00.000Z");

describe("admin refund", () => {
  it("requires a payment id and reason", () => {
    expect(validateAdminRefundInput({}).reason).toBe("payment_required");
    expect(validateAdminRefundInput({ paymentId: "p1" }).reason).toBe(
      "reason_required"
    );
    expect(
      validateAdminRefundInput({ paymentId: "p1", reason: "Duplicate charge" }).ok
    ).toBe(true);
  });

  it("only refunds a verified SUCCESS payment", () => {
    expect(canMarkPaymentRefunded({ status: "SUCCESS" }).ok).toBe(true);
    expect(canMarkPaymentRefunded({ status: "PENDING" }).reason).toBe("not_success");
    expect(canMarkPaymentRefunded({ status: "REFUNDED" }).reason).toBe(
      "already_refunded"
    );
  });

  it("does not pretend a none-provider refund is a provider refund", () => {
    expect(resolveAdminRefundKind({ provider: "none" })).toBe(
      REFUND_KINDS.MANUAL_SUPPORT_ACTION
    );
  });
});

describe("admin support extension", () => {
  it("requires tenant, period, and reason", () => {
    expect(validateAdminExtensionInput({}).reason).toBe("tenant_required");
    expect(
      validateAdminExtensionInput({ tenantId: "t1", periodDays: 0, reason: "help" })
        .reason
    ).toBe("invalid_period_days");
    expect(
      validateAdminExtensionInput({ tenantId: "t1", periodDays: 30 }).reason
    ).toBe("reason_required");
  });

  it("stacks 30 days from an ACTIVE future expiry and records a support grant", () => {
    const result = applyAdminSubscriptionExtension({
      subscription: {
        tenantId: "t1",
        status: "ACTIVE",
        expiresAt: new Date("2026-10-05T09:00:00.000Z"),
        startedAt: new Date("2026-09-05T09:00:00.000Z"),
        renewalCount: 1,
      },
      tenantId: "t1",
      periodDays: 30,
      adminUid: "admin-a",
      reason: "Customer support credit",
      now: NOW,
    });
    expect(result.actionType).toBe("SUPPORT_EXTENSION");
    expect(result.newExpiresAt.toISOString()).toBe("2026-11-04T09:00:00.000Z");
    expect(result.subscription.status).toBe("ACTIVE");
    expect(result.subscription.updatedBy).toBe("admin-a");
    expect(result.subscription.lastActionType).toBe("SUPPORT_EXTENSION");
    expect(result.subscription.paymentId).toBe("");
    expect(isSubscriptionCurrentlyActive(result.subscription, NOW.getTime())).toBe(
      true
    );
  });

  it("starts from now when the subscription is expired", () => {
    const result = applyAdminSubscriptionExtension({
      subscription: {
        tenantId: "t1",
        status: "EXPIRED",
        expiresAt: new Date("2026-09-01T09:00:00.000Z"),
      },
      tenantId: "t1",
      periodDays: 30,
      adminUid: "admin-a",
      reason: "Restore access",
      now: NOW,
    });
    expect(result.newExpiresAt.toISOString()).toBe("2026-10-25T09:00:00.000Z");
  });
});
