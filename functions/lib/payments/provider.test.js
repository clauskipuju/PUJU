import { describe, expect, it } from "vitest";
import { authorizeAdminCallable } from "../policy.js";
import { createNoneProvider, createTenantPaymentDecision } from "./provider.js";

describe("payment provider adapter", () => {
  it("exposes checkout, webhook, status, and refund without charging", async () => {
    const provider = createNoneProvider();
    expect(provider.name).toBe("none");
    await expect(provider.createCheckout()).resolves.toEqual({
      status: "UNAVAILABLE",
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });
    await expect(provider.verifyWebhook()).resolves.toMatchObject({ ok: false });
    await expect(provider.queryStatus()).resolves.toMatchObject({
      status: "UNAVAILABLE",
    });
    await expect(provider.refund()).resolves.toMatchObject({
      status: "UNAVAILABLE",
    });
  });

  it("keeps admin settings updates on the existing admin claim", () => {
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: true } },
      })
    ).toEqual({ ok: true, uid: "a1" });
    expect(
      authorizeAdminCallable({
        auth: { uid: "t1", token: { admin: false, email_verified: true } },
      }).ok
    ).toBe(false);
  });

  it("never returns SUCCESS while acceptingPayments is false", () => {
    expect(
      createTenantPaymentDecision({
        provider: "none",
        acceptingPayments: false,
      }).status
    ).toBe("UNAVAILABLE");
  });

  it("still returns UNAVAILABLE when acceptingPayments is true but provider is none", () => {
    expect(
      createTenantPaymentDecision({
        systemEnabled: true,
        provider: "none",
        acceptingPayments: true,
      }).reason
    ).toBe("PAYMENT_PROVIDER_NOT_CONFIGURED");
  });
});
