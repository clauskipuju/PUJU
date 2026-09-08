import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CLICKPESA_ALLOW_LIVE_API_ENV, PAYMENT_SYSTEM_DEFAULTS } from "./constants.js";
import {
  executeCreateTenantPayment,
  executeRefreshPaymentStatus,
  executeWebhookProcessing,
  publicCreatePaymentResponse,
} from "./callableFlow.js";
import { evaluatePayToConnectUnlock } from "./payToConnect.js";
import {
  createPaymentOrderReference,
  PAYMENT_ORDER_REFERENCE_MAX_LENGTH,
} from "./merchant.js";
import { buildPendingPaymentRecord } from "./paymentRecord.js";
import { createMockTestProvider } from "./providers/mock.js";
import { createClickpesaProvider } from "./providers/clickpesa.js";
import { getServerPaymentProvider } from "./providers/serverRegistry.js";
import { getPaymentProvider } from "./providers/registry.js";
import { paymentSecretsReachFrontend } from "./secrets.js";
import { processProviderStatusUpdate } from "./reconciliation.js";
import { paymentAlreadyApplied } from "./subscription.js";

const NOW = new Date("2026-09-25T09:00:00.000Z");
const OFF = { ...PAYMENT_SYSTEM_DEFAULTS };
const READY = {
  ...PAYMENT_SYSTEM_DEFAULTS,
  acceptingPayments: true,
  provider: "clickpesa",
};
const READY_ADAPTER = { name: "clickpesa", configured: true, canCollect: true };
const HOUSE = { id: "house-b", ownerId: "owner-b" };
const CONTACT = { phone: "0755111111", whatsapp: "0755222222" };
const TENANT_PROFILE = { phone: "0712000000" };

function pendingPayment(overrides = {}) {
  return {
    paymentId: "pujuorderref1",
    tenantId: "tenant-a",
    userId: "tenant-a",
    listingId: "",
    provider: "clickpesa",
    orderReference: "pujuorderref1",
    merchantRef: "pujuorderref1",
    providerRef: "",
    status: "PENDING",
    amount: 5000,
    currency: "TZS",
    periodDays: 30,
    plan: "tenant_monthly",
    method: "mpesa",
    appliedToSubscription: false,
    createdAt: NOW,
    ...overrides,
  };
}

async function runCreate(overrides = {}) {
  const persisted = [];
  const result = await executeCreateTenantPayment({
    settings: READY,
    tenantId: "tenant-a",
    clientInput: {},
    adapter: null,
    now: NOW,
    tenantProfile: TENANT_PROFILE,
    persistPendingPayment: async (record) => {
      persisted.push(record);
    },
    ...overrides,
  });
  return { result, persisted };
}

describe("Phase 6E payment flow preparation", () => {
  it("keeps production flags disabled", () => {
    expect(PAYMENT_SYSTEM_DEFAULTS).toMatchObject({
      provider: "none",
      acceptingPayments: false,
      enforcementEnabled: false,
    });
  });

  it("rejects createTenantPayment when the provider is disabled", async () => {
    const fetchImpl = vi.fn();
    const adapter = createClickpesaProvider({
      env: {
        CLICKPESA_CLIENT_ID: "ID1234XHYAJK",
        CLICKPESA_API_KEY: "unit-test-only-not-a-real-key",
        CLICKPESA_CHECKSUM_KEY: "unit-test-checksum-key-not-production",
      },
      settings: OFF,
      fetchImpl,
    });
    const { result } = await runCreate({
      settings: OFF,
      adapter,
      clientInput: {
        amount: 1,
        currency: "USD",
        periodDays: 1,
        paid: true,
        status: "SUCCESS",
        paymentId: "pay-fake",
        providerRef: "spoof",
        ownerId: "owner-b",
        listingId: "house-b",
        role: "Mmiliki wa Nyumba",
        phoneNumber: "255700000000",
      },
    });
    expect(result.createPayment).toBe(false);
    expect(result.persist).toBe(false);
    expect(result.httpAttempted).toBe(false);
    expect(result.status).toBe("UNAVAILABLE");
    expect(result.amount).toBe(5000);
    expect(result.currency).toBe("TZS");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(paymentSecretsReachFrontend(publicCreatePaymentResponse(result))).toBe(false);
  });

  it("creates a server-controlled payment record via the mock adapter", async () => {
    const adapter = createMockTestProvider();
    const readyAdapter = {
      ...adapter,
      configured: true,
      canCollect: true,
      name: "clickpesa",
    };
    const { result, persisted } = await runCreate({
      adapter: readyAdapter,
      clientInput: { amount: 1, listingId: "house-spoof", paymentId: "client-id" },
    });
    expect(persisted).toHaveLength(1);
    expect(persisted[0].status).toBe("PENDING");
    expect(result.persist).toBe(true);
    expect(result.persistUpdate).toBe(true);
    expect(result.httpAttempted).toBe(true);
    expect(result.record.amount).toBe(5000);
    expect(result.record.currency).toBe("TZS");
    expect(result.record.periodDays).toBe(30);
    expect(result.record.tenantId).toBe("tenant-a");
    expect(result.record.userId).toBe("tenant-a");
    expect(result.record.listingId).toBe("");
    expect(result.record.orderReference.length).toBeLessThanOrEqual(20);
    expect(result.record.paymentId).toBe(result.record.orderReference);
    expect(result.record.providerRef).toMatch(/^mock-ref-/);
  });

  it("reuses a recent PENDING payment instead of creating a duplicate", async () => {
    const adapter = createMockTestProvider();
    Object.assign(adapter, READY_ADAPTER);
    const recentPending = pendingPayment();
    const { result } = await runCreate({
      adapter,
      recentPending,
      clientInput: { method: "mpesa" },
    });
    expect(result.action).toBe("reuse");
    expect(result.persist).toBe(false);
    expect(result.httpAttempted).toBe(false);
    expect(result.paymentId).toBe("pujuorderref1");
  });

  it("generates order references that are unique and at most 20 alphanumeric characters", () => {
    const seen = new Set();
    for (let i = 0; i < 80; i += 1) {
      const ref = createPaymentOrderReference({ now: NOW, entropy: `${i}abcdef` });
      expect(ref.length).toBeLessThanOrEqual(PAYMENT_ORDER_REFERENCE_MAX_LENGTH);
      expect(ref).toMatch(/^[a-zA-Z0-9]+$/);
      seen.add(ref);
    }
    expect(seen.size).toBe(80);
    const record = buildPendingPaymentRecord({
      tenantId: "tenant-a",
      settings: OFF,
      orderReference: createPaymentOrderReference({ now: NOW, entropy: "aabbccdd" }),
    });
    expect(record.orderReference.length).toBeLessThanOrEqual(20);
  });

  it("does not make ClickPesa HTTP when the live gate is closed", async () => {
    const fetchImpl = vi.fn();
    const adapter = getServerPaymentProvider(
      "clickpesa",
      {
        CLICKPESA_CLIENT_ID: "ID1234XHYAJK",
        CLICKPESA_API_KEY: "unit-test-only-not-a-real-key",
        CLICKPESA_CHECKSUM_KEY: "unit-test-checksum-key-not-production",
        [CLICKPESA_ALLOW_LIVE_API_ENV]: "true",
      },
      OFF,
      fetchImpl
    );
    // Credentials present → canCollect true; settings OFF still blocks outbound live HTTP.
    expect(adapter.canCollect).toBe(true);
    await runCreate({
      settings: OFF,
      adapter,
    });
    await adapter.queryStatus({ merchantRef: "pujuorderref1" });
    await adapter.createCheckout({ amount: "5000", orderReference: "pujuorderref1" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(getPaymentProvider("mock-test").configured).toBe(false);
    expect(getServerPaymentProvider("mock-test").name).toBe("unknown");
  });

  it("does not let Firestore settings alone open the ClickPesa live gate", async () => {
    const fetchImpl = vi.fn();
    const adapter = getServerPaymentProvider(
      "clickpesa",
      {
        CLICKPESA_CLIENT_ID: "ID1234XHYAJK",
        CLICKPESA_API_KEY: "unit-test-only-not-a-real-key",
        CLICKPESA_CHECKSUM_KEY: "unit-test-checksum-key-not-production",
      },
      READY,
      fetchImpl
    );
    // Configured credentials allow canCollect; live outbound still needs CLICKPESA_ALLOW_LIVE_API.
    expect(adapter.canCollect).toBe(true);
    await adapter.queryStatus({ merchantRef: "pujuorderref1" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("Phase 6E webhook, refresh, and entitlement", () => {
  it("activates SUCCESS once and rejects PENDING, PROCESSING, and FAILED", () => {
    const payment = pendingPayment();
    for (const status of ["PENDING", "PROCESSING", "FAILED"]) {
      const result = processProviderStatusUpdate({
        existingPayment: payment,
        incomingStatus: status,
        incomingProviderRef: "ref-1",
        now: NOW,
      });
      expect(result.activate).toBe(false);
    }
    const first = processProviderStatusUpdate({
      existingPayment: payment,
      incomingStatus: "SUCCESS",
      incomingProviderRef: "ref-1",
      settings: READY,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    const duplicate = processProviderStatusUpdate({
      existingPayment: {
        ...payment,
        status: "SUCCESS",
        providerRef: "ref-1",
        appliedToSubscription: true,
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "ref-1",
      subscription: first.subscription,
      settings: READY,
      now: NOW,
    });
    expect(duplicate.activate).toBe(false);
    expect(
      paymentAlreadyApplied(first.subscription, {
        paymentId: "other-pay",
        providerRef: "ref-1",
      })
    ).toBe(true);
  });

  it("revokes entitlement on REFUNDED and REVERSED", () => {
    const payment = pendingPayment({ status: "SUCCESS", providerRef: "ref-1" });
    const active = {
      tenantId: "tenant-a",
      status: "ACTIVE",
      paymentId: "pujuorderref1",
      lastProviderRef: "ref-1",
      expiresAt: new Date("2026-10-25T09:00:00.000Z"),
    };
    const refunded = processProviderStatusUpdate({
      existingPayment: payment,
      incomingStatus: "REFUNDED",
      incomingProviderRef: "ref-1",
      subscription: active,
      now: NOW,
    });
    expect(refunded.activate).toBe(false);
    expect(refunded.subscription.status).toBe("REFUNDED");
    const reversed = processProviderStatusUpdate({
      existingPayment: payment,
      incomingStatus: "REVERSED",
      incomingProviderRef: "ref-1",
      subscription: active,
      now: NOW,
    });
    expect(reversed.subscription.status).toBe("REVERSED");
  });

  it("rejects invalid checksum, unknown payment, and mismatched webhook refs", () => {
    const payment = pendingPayment();
    expect(
      executeWebhookProcessing({
        settings: READY,
        adapter: READY_ADAPTER,
        verification: { ok: false, reason: "INVALID_SIGNATURE" },
        existingPayment: payment,
      })
    ).toMatchObject({ persist: false, httpStatus: 401, write: false });
    expect(
      executeWebhookProcessing({
        settings: READY,
        adapter: READY_ADAPTER,
        verification: {
          ok: true,
          merchantRef: "pujuorderref1",
          status: "SUCCESS",
          amount: 5000,
          currency: "TZS",
        },
        existingPayment: null,
      })
    ).toMatchObject({ persist: false, httpStatus: 404, reason: "unknown_payment" });
    expect(
      executeWebhookProcessing({
        settings: READY,
        adapter: READY_ADAPTER,
        verification: {
          ok: true,
          merchantRef: "otherref",
          status: "SUCCESS",
          amount: 5000,
          currency: "TZS",
        },
        existingPayment: payment,
      })
    ).toMatchObject({ persist: false, reason: "wrong_merchantRef" });
  });

  it("is idempotent for a second SUCCESS webhook", () => {
    const payment = pendingPayment();
    const first = executeWebhookProcessing({
      settings: READY,
      adapter: READY_ADAPTER,
      verification: {
        ok: true,
        merchantRef: "pujuorderref1",
        providerRef: "ref-1",
        status: "SUCCESS",
        amount: 5000,
        currency: "TZS",
      },
      existingPayment: payment,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    const second = executeWebhookProcessing({
      settings: READY,
      adapter: READY_ADAPTER,
      verification: {
        ok: true,
        merchantRef: "pujuorderref1",
        providerRef: "ref-1",
        status: "SUCCESS",
        amount: 5000,
        currency: "TZS",
      },
      existingPayment: {
        ...payment,
        status: "SUCCESS",
        providerRef: "ref-1",
        appliedToSubscription: true,
      },
      subscription: first.subscription,
      now: NOW,
    });
    expect(second.activate).toBe(false);
    expect(second.persist).toBe(false);
  });

  it("does not persist refresh while the live gate is closed", async () => {
    const fetchImpl = vi.fn();
    const adapter = createClickpesaProvider({ env: {}, settings: OFF, fetchImpl });
    const decision = executeRefreshPaymentStatus({
      settings: OFF,
      adapter,
      callerUid: "tenant-a",
      payment: pendingPayment(),
      providerResult: await adapter.queryStatus(pendingPayment()),
      now: NOW,
    });
    expect(decision.persist).toBe(false);
    expect(decision.action).toBe("unavailable");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not activate entitlement from a client-spoofed refresh result", () => {
    const decision = executeRefreshPaymentStatus({
      settings: OFF,
      adapter: getPaymentProvider("none"),
      callerUid: "tenant-a",
      payment: pendingPayment(),
      providerResult: { status: "SUCCESS", providerRef: "spoof" },
      now: NOW,
    });
    expect(decision.activate).not.toBe(true);
    expect(decision.persist).toBe(false);
  });

  it("blocks client-controlled paid, role, ids, and status from granting contact access", () => {
    const unlock = evaluatePayToConnectUnlock({
      settings: { ...OFF, enforcementEnabled: true },
      house: HOUSE,
      listingContact: CONTACT,
      caller: {
        uid: "tenant-a",
        role: "Mpangaji",
        isAdmin: false,
        subscription: {
          status: "EXPIRED",
          expiresAt: new Date("2026-01-01T00:00:00.000Z"),
          paymentId: "old",
        },
      },
      clientInput: {
        paid: true,
        role: "Mmiliki wa Nyumba",
        uid: "owner-b",
        userId: "owner-b",
        ownerId: "owner-b",
        listingId: "house-b",
        paymentId: "pay-fake",
        providerRef: "ref-fake",
        status: "SUCCESS",
        expiresAt: "2099-01-01",
        provider: "clickpesa",
        amount: 5000,
        currency: "TZS",
      },
      nowMs: NOW.getTime(),
    });
    expect(unlock.locked).toBe(true);
    expect(unlock.contactAllowed).toBe(false);
    expect(unlock.phone).toBeUndefined();
  });

  it("blocks cancelled entitlement and empty paymentId", () => {
    const cancelled = evaluatePayToConnectUnlock({
      settings: { ...OFF, enforcementEnabled: true },
      house: HOUSE,
      listingContact: CONTACT,
      caller: {
        uid: "tenant-a",
        role: "Mpangaji",
        isAdmin: false,
        subscription: {
          status: "CANCELLED",
          expiresAt: new Date("2026-12-01T00:00:00.000Z"),
          paymentId: "pay-1",
        },
      },
      nowMs: NOW.getTime(),
    });
    expect(cancelled.locked).toBe(true);
    const missingId = evaluatePayToConnectUnlock({
      settings: { ...OFF, enforcementEnabled: true },
      house: HOUSE,
      listingContact: CONTACT,
      caller: {
        uid: "tenant-a",
        role: "Mpangaji",
        isAdmin: false,
        subscription: {
          status: "ACTIVE",
          expiresAt: new Date("2026-12-01T00:00:00.000Z"),
          paymentId: "",
        },
      },
      nowMs: NOW.getTime(),
    });
    expect(missingId.locked).toBe(true);
  });

  it("does not leak ClickPesa credentials or call ClickPesa from the frontend", () => {
    const example = readFileSync(resolve(".env.example"), "utf8");
    expect(example).not.toMatch(/^VITE_CLICKPESA/m);
    expect(example).not.toMatch(/^CLICKPESA_ALLOW_LIVE_API=true/m);
    const frontend = [
      readFileSync(resolve("src/utils/payments/callables.js"), "utf8"),
      readFileSync(resolve("src/utils/payments/revealClient.js"), "utf8"),
    ].join("\n");
    expect(frontend).not.toMatch(/CLICKPESA_CLIENT_ID|CLICKPESA_API_KEY|api\.clickpesa\.com/);
  });
});
