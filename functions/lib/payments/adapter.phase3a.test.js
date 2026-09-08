import { describe, expect, it } from "vitest";
import { authorizeAdminCallable } from "../policy.js";
import {
  activateSuccessfulPayment,
} from "./activation.js";
import {
  decideCreateTenantPayment,
  isReusablePendingPayment,
  sanitizeClientPaymentInput,
  sanitizeCreatePaymentResponse,
} from "./checkout.js";
import { createMerchantRef } from "./merchant.js";
import { normalizePaymentMethod } from "./methods.js";
import {
  createNoneProvider,
  createTenantPaymentDecision,
  getPaymentProvider,
  publicProviderReadiness,
} from "./provider.js";
import { processProviderStatusUpdate } from "./reconciliation.js";
import { resolveAdminRefundKind } from "./adminActions.js";
import { paymentSecretsReachFrontend } from "./secrets.js";
import { sanitizePublicPaymentSettings, resolveChargeAmount, validatePaymentSettingsUpdate } from "./settings.js";
import {
  normalizePaymentStatus,
  normalizeProviderResult,
  providerTimeoutResult,
} from "./status.js";
import { decideWebhookProcessing, verifySharedSecretSignature } from "./webhook.js";
import { REFUND_KINDS } from "./constants.js";
import { sanitizeAdminPayment } from "./dashboard.js";

const NONE_SETTINGS = {
  systemEnabled: true,
  enforcementEnabled: false,
  acceptingPayments: false,
  monthlyPrice: 5000,
  currency: "TZS",
  periodDays: 30,
  provider: "none",
};

const NOW = new Date("2026-09-25T09:00:00.000Z");
const READY_ADAPTER = { name: "clickpesa", configured: true, canCollect: true };
const READY_SETTINGS = {
  ...NONE_SETTINGS,
  acceptingPayments: true,
  provider: "clickpesa",
};

describe("provider adapter preparation", () => {
  it("keeps the none adapter unconfigured and unable to charge", async () => {
    const provider = createNoneProvider();
    expect(provider.name).toBe("none");
    expect(provider.configured).toBe(false);
    await expect(provider.createCheckout()).resolves.toMatchObject({
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });
    await expect(provider.verifyWebhook()).resolves.toMatchObject({ ok: false });
    await expect(provider.queryStatus()).resolves.toMatchObject({
      status: "UNAVAILABLE",
    });
    await expect(provider.refund()).resolves.toMatchObject({
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });
  });

  it("treats unknown and future provider names as not configured", async () => {
    expect(getPaymentProvider("unknown-gateway").name).toBe("unknown");
    expect(getPaymentProvider("clickpesa").configured).toBe(false);
    expect(getPaymentProvider("azampay").configured).toBe(false);
    expect(getPaymentProvider("selcom").configured).toBe(false);
    await expect(getPaymentProvider("clickpesa").createCheckout()).resolves.toEqual({
      status: "UNAVAILABLE",
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });
    expect(
      createTenantPaymentDecision({
        ...NONE_SETTINGS,
        acceptingPayments: true,
        provider: "clickpesa",
      }).reason
    ).toBe("PAYMENT_PROVIDER_NOT_CONFIGURED");
  });

  it("never lets the client choose amount, currency, or period", () => {
    const charge = resolveChargeAmount(NONE_SETTINGS, 1);
    expect(charge).toEqual({
      amount: 5000,
      currency: "TZS",
      plan: "tenant_monthly",
      periodDays: 30,
    });
    expect(resolveChargeAmount(NONE_SETTINGS, 0).amount).toBe(5000);
    expect(resolveChargeAmount(NONE_SETTINGS, 100).amount).toBe(5000);
    const decision = decideCreateTenantPayment({
      settings: NONE_SETTINGS,
      tenantId: "t1",
      clientInput: {
        amount: 1,
        currency: "USD",
        periodDays: 1,
        status: "SUCCESS",
        providerRef: "spoof",
        expiresAt: "2026-01-01",
        method: "M-Pesa",
      },
    });
    expect(decision.createPayment).toBe(false);
    expect(decision.amount).toBe(5000);
    expect(decision.currency).toBe("TZS");
    expect(decision.periodDays).toBe(30);
    expect(decision.status).toBe("UNAVAILABLE");
    expect(decision.method).toBe("mpesa");
  });

  it("creates unique merchant references server-side", () => {
    const first = createMerchantRef({ tenantId: "tenant-a", now: NOW, entropy: "aaa111" });
    const second = createMerchantRef({ tenantId: "tenant-a", now: NOW, entropy: "bbb222" });
    expect(first).toMatch(/^puju_tenanta_/);
    expect(first).not.toBe(second);
  });

  it("reuses a recent PENDING payment instead of creating another charge", () => {
    const recentPending = {
      paymentId: "pay-1",
      tenantId: "t1",
      status: "PENDING",
      plan: "tenant_monthly",
      merchantRef: "puju_existing",
      createdAt: NOW,
    };
    expect(
      isReusablePendingPayment(recentPending, {
        tenantId: "t1",
        plan: "tenant_monthly",
        nowMs: NOW.getTime(),
      })
    ).toBe(true);
    const decision = decideCreateTenantPayment({
      settings: READY_SETTINGS,
      tenantId: "t1",
      clientInput: { method: "mpesa" },
      recentPending,
      now: NOW,
      adapter: READY_ADAPTER,
    });
    expect(decision.action).toBe("reuse");
    expect(decision.createPayment).toBe(false);
    expect(decision.paymentId).toBe("pay-1");
  });

  it("does not create a payment while provider is none", () => {
    const response = sanitizeCreatePaymentResponse(
      decideCreateTenantPayment({
        settings: NONE_SETTINGS,
        tenantId: "t1",
        clientInput: { amount: 1 },
      })
    );
    expect(response.status).toBe("UNAVAILABLE");
    expect(response.merchantRef).toBe("");
    expect(paymentSecretsReachFrontend(response)).toBe(false);
  });
});

describe("subscription activation safety", () => {
  const settings = { monthlyPrice: 5000, currency: "TZS", periodDays: 30 };

  it("activates a SUCCESS payment once and stacks remaining time", () => {
    const first = activateSuccessfulPayment({
      payment: {
        status: "SUCCESS",
        paymentId: "pay-1",
        tenantId: "t1",
        providerRef: "prov-1",
      },
      existingSubscription: {
        status: "ACTIVE",
        expiresAt: new Date("2026-10-05T09:00:00.000Z"),
        startedAt: new Date("2026-09-05T09:00:00.000Z"),
        renewalCount: 0,
      },
      settings,
      now: NOW,
      tenantId: "t1",
    });
    expect(first.applied).toBe(true);
    expect(first.periodEnd.toISOString()).toBe("2026-11-04T09:00:00.000Z");
    expect(first.subscription.renewalCount).toBe(1);

    const second = activateSuccessfulPayment({
      payment: {
        status: "SUCCESS",
        paymentId: "pay-1",
        tenantId: "t1",
        providerRef: "prov-1",
      },
      existingSubscription: first.subscription,
      settings,
      now: NOW,
      tenantId: "t1",
    });
    expect(second.applied).toBe(false);
    expect(second.reason).toBe("already_applied");
  });

  it("starts an expired subscription from now", () => {
    const result = activateSuccessfulPayment({
      payment: { status: "SUCCESS", paymentId: "pay-2", tenantId: "t1" },
      existingSubscription: {
        status: "EXPIRED",
        expiresAt: new Date("2026-09-01T09:00:00.000Z"),
      },
      settings,
      now: NOW,
      tenantId: "t1",
    });
    expect(result.periodStart.toISOString()).toBe("2026-09-25T09:00:00.000Z");
    expect(result.periodEnd.toISOString()).toBe("2026-10-25T09:00:00.000Z");
  });

  it("does not activate PENDING, FAILED, CANCELLED, or REFUNDED", () => {
    for (const status of ["PENDING", "FAILED", "CANCELLED", "REFUNDED"]) {
      expect(
        activateSuccessfulPayment({
          payment: { status, paymentId: "pay-x" },
          settings,
          now: NOW,
        }).applied
      ).toBe(false);
    }
  });

  it("ignores a duplicate SUCCESS webhook for the same provider reference", () => {
    const first = processProviderStatusUpdate({
      existingPayment: {
        paymentId: "pay-1",
        tenantId: "t1",
        status: "PENDING",
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "prov-1",
      subscription: null,
      settings,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    const second = processProviderStatusUpdate({
      existingPayment: {
        paymentId: "pay-1",
        tenantId: "t1",
        status: "SUCCESS",
        providerRef: "prov-1",
        appliedToSubscription: true,
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "prov-1",
      subscription: first.subscription,
      settings,
      now: NOW,
    });
    expect(second.activate).toBe(false);
    expect(second.reason).toBe("duplicate_event");
  });
});

describe("webhook and provider response safety", () => {
  it("rejects an invalid webhook signature", () => {
    expect(
      verifySharedSecretSignature({
        secret: "unit-test-only",
        signature: "deadbeef",
        payload: "{}",
      }).reason
    ).toBe("INVALID_SIGNATURE");
    expect(
      decideWebhookProcessing({
        settings: NONE_SETTINGS,
        verification: { ok: false, reason: "INVALID_SIGNATURE" },
      })
    ).toMatchObject({ action: "reject", httpStatus: 401, write: false });
  });

  it("rejects webhooks while the provider is none", () => {
    expect(
      decideWebhookProcessing({
        settings: NONE_SETTINGS,
        verification: { ok: false, reason: "PAYMENT_PROVIDER_NOT_CONFIGURED" },
      })
    ).toMatchObject({
      action: "reject",
      httpStatus: 503,
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      write: false,
    });
  });

  it("handles a malformed provider response and a timeout as safe PENDING", () => {
    expect(normalizeProviderResult(null)).toMatchObject({
      status: "PENDING",
      reason: "MALFORMED_PROVIDER_RESPONSE",
    });
    expect(providerTimeoutResult()).toMatchObject({
      status: "PENDING",
      reason: "PROVIDER_TIMEOUT",
    });
    expect(normalizePaymentStatus("completed").status).toBe("SUCCESS");
    expect(normalizePaymentStatus("garbage").status).toBe("PENDING");
  });
});

describe("method, refund, and client security", () => {
  it("normalizes Tanzania payment method names", () => {
    expect(normalizePaymentMethod("M-Pesa")).toBe("mpesa");
    expect(normalizePaymentMethod("Vodacom M-Pesa")).toBe("mpesa");
    expect(normalizePaymentMethod("Mixx by Yas")).toBe("mixx");
    expect(normalizePaymentMethod("Tigo Pesa")).toBe("mixx");
    expect(sanitizeClientPaymentInput({ method: "Visa", plan: "other" })).toEqual({
      method: "card",
      plan: "tenant_monthly",
    });
  });

  it("records none-provider admin refunds as a manual support action", () => {
    expect(
      resolveAdminRefundKind({ provider: "none", providerRefundConfirmed: false })
    ).toBe(REFUND_KINDS.MANUAL_SUPPORT_ACTION);
    expect(
      resolveAdminRefundKind({ provider: "clickpesa", providerRefundConfirmed: true })
    ).toBe(REFUND_KINDS.PROVIDER_REFUND);
  });

  it("keeps admin settings updates on a verified admin claim", () => {
    expect(
      authorizeAdminCallable({
        auth: { uid: "t1", token: { admin: false, email_verified: true } },
      }).ok
    ).toBe(false);
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: false } },
      }).ok
    ).toBe(false);
    expect(
      validatePaymentSettingsUpdate({
        ...NONE_SETTINGS,
        provider: "azampay",
      }).reason
    ).toBe("invalid_provider");
    expect(
      validatePaymentSettingsUpdate({
        ...NONE_SETTINGS,
        provider: "clickpesa",
      }).ok
    ).toBe(true);
  });

  it("never puts payment secrets on public or admin views", () => {
    const publicSettings = sanitizePublicPaymentSettings({
      ...NONE_SETTINGS,
      PAYMENT_API_KEY: "should-not-appear",
    });
    expect(paymentSecretsReachFrontend(publicSettings)).toBe(false);
    expect(publicProviderReadiness(NONE_SETTINGS)).toEqual({
      provider: "NOT_CONFIGURED",
      environment: "NOT_CONFIGURED",
      livePayments: "DISABLED",
      webhook: "NOT_CONFIGURED",
    });
    expect(
      JSON.stringify(
        sanitizeAdminPayment({
          paymentId: "p1",
          webhookSecret: "secret",
          apiSecret: "secret",
          rawPayload: { card: "4111" },
        })
      )
    ).not.toMatch(/secret|4111|PAYMENT_API/);
  });
});
