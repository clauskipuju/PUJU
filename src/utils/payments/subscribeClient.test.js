import { describe, expect, it, vi } from "vitest";
import {
  buildTenantCheckoutClientInput,
  canStartTenantCheckout,
  startTenantCheckout,
} from "./subscribeClient.js";
import {
  buildSafePaymentClientLog,
} from "./paymentClientObservability.js";

describe("Phase 6M subscribe client", () => {
  it("keeps checkout disabled while acceptingPayments is false", () => {
    expect(
      canStartTenantCheckout({ acceptingPayments: false, signedIn: true })
    ).toBe(false);
    expect(
      canStartTenantCheckout({ acceptingPayments: true, signedIn: false })
    ).toBe(false);
    expect(
      canStartTenantCheckout({ acceptingPayments: true, signedIn: true })
    ).toBe(true);
  });

  it("strips client amount, currency, ids, and entitlement claims", () => {
    expect(
      buildTenantCheckoutClientInput({
        method: "mpesa",
        amount: 1,
        currency: "USD",
        periodDays: 1,
        paid: true,
        status: "SUCCESS",
        paymentId: "spoof",
        providerRef: "spoof",
        ownerId: "owner-b",
        listingId: "house-b",
        phoneNumber: "255700000000",
      })
    ).toEqual({ method: "mpesa", plan: "tenant_monthly" });
  });

  it("does not call createPayment when payments are not accepting", async () => {
    const createPayment = vi.fn();
    const result = await startTenantCheckout({
      acceptingPayments: false,
      signedIn: true,
      createPayment,
    });
    expect(createPayment).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
  });

  it("calls createPayment with a sanitized payload when enabled", async () => {
    const createPayment = vi.fn(async () => ({
      ok: true,
      data: { status: "UNAVAILABLE", reason: "PAYMENT_PROVIDER_NOT_CONFIGURED" },
    }));
    const result = await startTenantCheckout({
      acceptingPayments: true,
      signedIn: true,
      method: "mpesa",
      amount: 1,
      createPayment,
    });
    expect(createPayment).toHaveBeenCalledWith({
      method: "mpesa",
      plan: "tenant_monthly",
    });
    expect(result.ok).toBe(true);
  });
});

describe("Phase 6M client observability", () => {
  it("redacts phone and credential-like fields", () => {
    const payload = buildSafePaymentClientLog("tenant_checkout_result", {
      status: "FAILED",
      reason: "PHONE_REQUIRED",
      phone: "0712000000",
      CLICKPESA_API_KEY: "secret",
      method: "mpesa",
    });
    expect(payload).toMatchObject({
      source: "puju.payments.client",
      event: "tenant_checkout_result",
      status: "FAILED",
      method: "mpesa",
    });
    expect(payload.phone).toBeUndefined();
    expect(payload.CLICKPESA_API_KEY).toBeUndefined();
  });
});
