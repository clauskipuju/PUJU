import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CLICKPESA_ALLOW_LIVE_API_ENV,
  CLICKPESA_SECRET_NAMES,
  PAYMENT_SYSTEM_DEFAULTS,
} from "./constants.js";
import {
  executeCreateTenantPayment,
  executeWebhookProcessing,
  publicCreatePaymentResponse,
} from "./callableFlow.js";
import { resolveServerCheckoutMsisdn } from "./checkoutMsisdn.js";
import {
  clickpesaSecretParamNames,
  clickpesaSecretsAreFrontendSafe,
  CLICKPESA_FUNCTION_SECRETS,
} from "./clickpesaSecretsBinding.js";
import { createMockTestProvider } from "./providers/mock.js";
import { createClickpesaProvider } from "./providers/clickpesa.js";
import { evaluateClickpesaLiveGate } from "./providers/clickpesaLiveGate.js";
import {
  CLICKPESA_COLLECTION_WEBHOOK_EVENTS,
  isAllowedClickpesaCollectionWebhookEvent,
  sanitizeClickpesaWebhookPayload,
} from "./providers/clickpesaStatus.js";
import {
  isTerminalRefundPaymentStatus,
  processProviderStatusUpdate,
} from "./reconciliation.js";
import { inspectClickpesaSecrets, paymentSecretsReachFrontend } from "./secrets.js";
import { createClickpesaPayloadChecksum } from "./providers/clickpesaChecksum.js";

const NOW = new Date("2026-09-25T09:00:00.000Z");
const OFF = { ...PAYMENT_SYSTEM_DEFAULTS };
const READY = {
  ...PAYMENT_SYSTEM_DEFAULTS,
  acceptingPayments: true,
  provider: "clickpesa",
};
const TENANT_PROFILE = { phone: "0712000000" };
const CHECKSUM_KEY = "unit-test-checksum-key-not-production";
const TEST_SECRETS = {
  CLICKPESA_CLIENT_ID: "ID1234XHYAJK",
  CLICKPESA_API_KEY: "unit-test-only-not-a-real-key",
  CLICKPESA_CHECKSUM_KEY: CHECKSUM_KEY,
};

function readyMock() {
  const adapter = createMockTestProvider();
  return Object.assign(adapter, {
    configured: true,
    canCollect: true,
    name: "clickpesa",
  });
}

function pendingPayment(overrides = {}) {
  return {
    paymentId: "pujuorderref1",
    tenantId: "tenant-a",
    orderReference: "pujuorderref1",
    merchantRef: "pujuorderref1",
    providerRef: "ref-1",
    status: "PENDING",
    amount: 5000,
    currency: "TZS",
    periodDays: 30,
    plan: "tenant_monthly",
    appliedToSubscription: false,
    ...overrides,
  };
}

function signedWebhook(overrides = {}) {
  const { data: dataOverrides, ...rest } = overrides;
  const body = {
    event: "PAYMENT RECEIVED",
    data: {
      orderReference: "pujuorderref1",
      status: "SUCCESS",
      paymentReference: "ref-1",
      collectedAmount: "5000",
      collectedCurrency: "TZS",
      ...(dataOverrides || {}),
    },
    ...rest,
  };
  body.checksum = createClickpesaPayloadChecksum(CHECKSUM_KEY, body);
  return body;
}

describe("Phase 6J MSISDN hardening", () => {
  it("ignores client-supplied phones and requires server profile phone", () => {
    expect(
      resolveServerCheckoutMsisdn({
        tenantProfile: null,
        clientInput: { phoneNumber: "0712999999", msisdn: "255712999999" },
      }).reason
    ).toBe("PHONE_REQUIRED");
    expect(
      resolveServerCheckoutMsisdn({
        tenantProfile: { phone: "not-a-phone" },
        clientInput: { phone: "0712000000" },
      }).reason
    ).toBe("INVALID_PHONE");
    expect(
      resolveServerCheckoutMsisdn({
        tenantProfile: { phone: "0712000000" },
        clientInput: { phoneNumber: "255700000000" },
      })
    ).toEqual({ ok: true, reason: null, msisdn: "255712000000" });
  });

  it("fails closed before persist when the tenant has no usable phone", async () => {
    const adapter = readyMock();
    const persist = vi.fn();
    const result = await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: {},
      clientInput: { phoneNumber: "0712999999" },
      persistPendingPayment: persist,
    });
    expect(result.reason).toBe("PHONE_REQUIRED");
    expect(result.httpAttempted).toBe(false);
    expect(persist).not.toHaveBeenCalled();
    expect(adapter.createCheckoutCalls).toHaveLength(0);
  });

  it("passes only the server-normalized MSISDN into createCheckout", async () => {
    const adapter = readyMock();
    await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: { phone: "+255 712 000 000" },
      clientInput: { phoneNumber: "255700111222" },
      persistPendingPayment: async () => {},
    });
    expect(adapter.createCheckoutCalls[0].phoneNumber).toBe("255712000000");
  });
});

describe("Phase 6J persist-before-initiate", () => {
  it("persists PENDING before calling the provider", async () => {
    const order = [];
    const adapter = readyMock();
    const originalCreate = adapter.createCheckout.bind(adapter);
    adapter.createCheckout = async (input) => {
      order.push("initiate");
      return originalCreate(input);
    };
    const result = await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: TENANT_PROFILE,
      persistPendingPayment: async (record) => {
        order.push("persist");
        expect(record.status).toBe("PENDING");
      },
    });
    expect(order).toEqual(["persist", "initiate"]);
    expect(result.httpAttempted).toBe(true);
    expect(result.persist).toBe(true);
    expect(result.record.status).toBe("SUCCESS");
    // Entitlement comes only from validated SUCCESS after persist+initiate, never from PENDING create alone.
    expect(result.subscription?.status).toBe("ACTIVE");
    expect(result.subscription?.paymentId).toBe(result.record.paymentId);
  });

  it("never calls the provider when persistence fails", async () => {
    const adapter = readyMock();
    const result = await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: TENANT_PROFILE,
      persistPendingPayment: async () => {
        throw new Error("duplicate orderReference");
      },
    });
    expect(result.reason).toBe("PAYMENT_PERSIST_FAILED");
    expect(result.httpAttempted).toBe(false);
    expect(adapter.createCheckoutCalls).toHaveLength(0);
  });

  it("does not call the provider without a persist callback", async () => {
    const adapter = readyMock();
    const result = await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: TENANT_PROFILE,
    });
    expect(result.reason).toBe("PAYMENT_PERSIST_REQUIRED");
    expect(result.httpAttempted).toBe(false);
    expect(adapter.createCheckoutCalls).toHaveLength(0);
  });

  it("marks the persisted payment FAILED when the provider returns UNAVAILABLE", async () => {
    const adapter = {
      name: "clickpesa",
      configured: true,
      canCollect: true,
      createCheckoutCalls: [],
      async createCheckout(input) {
        this.createCheckoutCalls.push(input);
        return { status: "UNAVAILABLE", reason: "CLICKPESA_LIVE_API_DISABLED" };
      },
    };
    const result = await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: TENANT_PROFILE,
      persistPendingPayment: async () => {},
    });
    expect(result.httpAttempted).toBe(true);
    expect(result.persistUpdate).toBe(true);
    expect(result.record.status).toBe("FAILED");
    expect(result.subscription).toBeNull();
  });

  it("keeps production flags from opening ClickPesa HTTP", async () => {
    const fetchImpl = vi.fn();
    const adapter = createClickpesaProvider({
      env: {
        ...TEST_SECRETS,
        [CLICKPESA_ALLOW_LIVE_API_ENV]: "true",
      },
      settings: OFF,
      fetchImpl,
    });
    const result = await executeCreateTenantPayment({
      settings: OFF,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: TENANT_PROFILE,
      persistPendingPayment: async () => {},
    });
    expect(result.httpAttempted).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("Phase 6J Secret Manager binding preparation", () => {
  it("binds only the three ClickPesa secret names and keeps them server-only", () => {
    expect(clickpesaSecretParamNames()).toEqual(CLICKPESA_SECRET_NAMES);
    expect(CLICKPESA_FUNCTION_SECRETS).toHaveLength(3);
    expect(clickpesaSecretsAreFrontendSafe()).toBe(true);
    expect(inspectClickpesaSecrets({}).configured).toBe(false);
    const indexSource = readFileSync(resolve("functions/index.js"), "utf8");
    expect(indexSource).toContain("CLICKPESA_FUNCTION_SECRETS");
    expect(indexSource).toContain("secrets: CLICKPESA_FUNCTION_SECRETS");
    expect(indexSource).not.toMatch(/VITE_CLICKPESA_/);
  });

  it("does not leak secrets through public create responses", async () => {
    const adapter = readyMock();
    const result = await executeCreateTenantPayment({
      settings: READY,
      tenantId: "tenant-a",
      adapter,
      now: NOW,
      tenantProfile: TENANT_PROFILE,
      persistPendingPayment: async () => {},
    });
    expect(paymentSecretsReachFrontend(publicCreatePaymentResponse(result))).toBe(false);
  });
});

describe("Phase 6J REFUNDED/REVERSED sticky protection", () => {
  it("treats REFUNDED and REVERSED as terminal payment statuses", () => {
    expect(isTerminalRefundPaymentStatus("REFUNDED")).toBe(true);
    expect(isTerminalRefundPaymentStatus("REVERSED")).toBe(true);
    expect(isTerminalRefundPaymentStatus("SUCCESS")).toBe(false);
  });

  it("allows SUCCESS then REFUNDED/REVERSED and blocks delayed SUCCESS", () => {
    const successPayment = pendingPayment({ status: "SUCCESS", appliedToSubscription: true });
    const active = {
      tenantId: "tenant-a",
      status: "ACTIVE",
      paymentId: "pujuorderref1",
      lastProviderRef: "ref-1",
      expiresAt: new Date("2026-10-25T09:00:00.000Z"),
    };
    const refunded = processProviderStatusUpdate({
      existingPayment: successPayment,
      incomingStatus: "REFUNDED",
      incomingProviderRef: "ref-1",
      subscription: active,
      now: NOW,
    });
    expect(refunded.activate).toBe(false);
    expect(refunded.paymentPatch.status).toBe("REFUNDED");
    expect(refunded.subscription.status).toBe("REFUNDED");

    const delayed = processProviderStatusUpdate({
      existingPayment: {
        ...successPayment,
        status: "REFUNDED",
        appliedToSubscription: false,
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "ref-1",
      subscription: refunded.subscription,
      now: NOW,
    });
    expect(delayed.writePayment).toBe(false);
    expect(delayed.activate).toBe(false);
    expect(delayed.reason).toBe("terminal_refund_state");
  });

  it("blocks REVERSED → SUCCESS and ignores duplicate REFUNDED/REVERSED", () => {
    const reversedPayment = pendingPayment({
      status: "REVERSED",
      appliedToSubscription: false,
    });
    expect(
      processProviderStatusUpdate({
        existingPayment: reversedPayment,
        incomingStatus: "SUCCESS",
        incomingProviderRef: "ref-1",
        now: NOW,
      })
    ).toMatchObject({
      writePayment: false,
      activate: false,
      reason: "terminal_refund_state",
    });
    expect(
      processProviderStatusUpdate({
        existingPayment: reversedPayment,
        incomingStatus: "REVERSED",
        incomingProviderRef: "ref-1",
        now: NOW,
      })
    ).toMatchObject({ reason: "duplicate_event", writePayment: false });
    expect(
      processProviderStatusUpdate({
        existingPayment: pendingPayment({ status: "REFUNDED" }),
        incomingStatus: "REFUNDED",
        now: NOW,
      })
    ).toMatchObject({ reason: "duplicate_event", writePayment: false });
  });

  it("still activates a legitimate first SUCCESS", () => {
    const first = processProviderStatusUpdate({
      existingPayment: pendingPayment(),
      incomingStatus: "SUCCESS",
      incomingProviderRef: "ref-1",
      settings: READY,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    expect(first.paymentPatch.status).toBe("SUCCESS");
  });
});

describe("Phase 6J webhook event allowlist", () => {
  it("allows only documented collection events", () => {
    expect(CLICKPESA_COLLECTION_WEBHOOK_EVENTS).toEqual([
      "PAYMENT RECEIVED",
      "PAYMENT FAILED",
    ]);
    expect(isAllowedClickpesaCollectionWebhookEvent("PAYMENT RECEIVED")).toBe(true);
    expect(isAllowedClickpesaCollectionWebhookEvent("PAYMENT FAILED")).toBe(true);
    expect(isAllowedClickpesaCollectionWebhookEvent("DEPOSIT RECEIVED")).toBe(false);
    expect(isAllowedClickpesaCollectionWebhookEvent("")).toBe(false);
  });

  it("rejects unknown and malformed events before state changes", () => {
    expect(
      sanitizeClickpesaWebhookPayload({
        event: "DEPOSIT RECEIVED",
        data: { orderReference: "pujuorderref1", status: "SUCCESS" },
      })
    ).toMatchObject({ ok: false, reason: "UNSUPPORTED_WEBHOOK_EVENT" });
    expect(
      sanitizeClickpesaWebhookPayload({
        event: "PAYMENT RECEIVED",
        data: null,
      })
    ).toMatchObject({ ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" });

    const decision = executeWebhookProcessing({
      settings: READY,
      adapter: { name: "clickpesa", configured: true, canCollect: true },
      verification: {
        ok: false,
        reason: "UNSUPPORTED_WEBHOOK_EVENT",
      },
      existingPayment: pendingPayment(),
    });
    expect(decision).toMatchObject({
      persist: false,
      write: false,
      httpStatus: 400,
      reason: "UNSUPPORTED_WEBHOOK_EVENT",
    });
  });

  it("accepts known SUCCESS/FAILED events through verification", async () => {
    const provider = createClickpesaProvider({ env: TEST_SECRETS });
    await expect(
      provider.verifyWebhook({ body: signedWebhook() })
    ).resolves.toMatchObject({
      ok: true,
      status: "SUCCESS",
      event: "PAYMENT RECEIVED",
    });
    const failed = signedWebhook({
      event: "PAYMENT FAILED",
      data: { status: "FAILED", collectedAmount: "0" },
    });
    await expect(provider.verifyWebhook({ body: failed })).resolves.toMatchObject({
      ok: true,
      status: "FAILED",
      event: "PAYMENT FAILED",
    });
    const unknown = signedWebhook({ event: "MYSTERY EVENT" });
    await expect(provider.verifyWebhook({ body: unknown })).resolves.toMatchObject({
      ok: false,
      reason: "UNSUPPORTED_WEBHOOK_EVENT",
    });
  });

  it("still rejects invalid checksum, unknown payment, and mismatched refs", () => {
    const payment = pendingPayment();
    expect(
      executeWebhookProcessing({
        settings: READY,
        adapter: { name: "clickpesa", configured: true, canCollect: true },
        verification: { ok: false, reason: "INVALID_SIGNATURE" },
        existingPayment: payment,
      })
    ).toMatchObject({ persist: false, httpStatus: 401 });
    expect(
      executeWebhookProcessing({
        settings: READY,
        adapter: { name: "clickpesa", configured: true, canCollect: true },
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
        adapter: { name: "clickpesa", configured: true, canCollect: true },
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
});

describe("Phase 6J live gate and frontend security", () => {
  it("requires every live-gate condition individually", () => {
    const baseSettings = {
      provider: "clickpesa",
      acceptingPayments: true,
      systemEnabled: true,
    };
    const baseEnv = {
      ...TEST_SECRETS,
      [CLICKPESA_ALLOW_LIVE_API_ENV]: "true",
    };
    expect(evaluateClickpesaLiveGate({ env: baseEnv, settings: baseSettings }).allowed).toBe(
      true
    );
    expect(
      evaluateClickpesaLiveGate({
        env: { ...baseEnv, CLICKPESA_CLIENT_ID: "" },
        settings: baseSettings,
      }).allowed
    ).toBe(false);
    expect(
      evaluateClickpesaLiveGate({
        env: { ...baseEnv, CLICKPESA_API_KEY: "" },
        settings: baseSettings,
      }).allowed
    ).toBe(false);
    expect(
      evaluateClickpesaLiveGate({
        env: { ...baseEnv, CLICKPESA_CHECKSUM_KEY: "" },
        settings: baseSettings,
      }).allowed
    ).toBe(false);
    expect(
      evaluateClickpesaLiveGate({
        env: { ...TEST_SECRETS },
        settings: baseSettings,
      }).allowed
    ).toBe(false);
    expect(
      evaluateClickpesaLiveGate({
        env: baseEnv,
        settings: { ...baseSettings, provider: "none" },
      }).allowed
    ).toBe(false);
    expect(
      evaluateClickpesaLiveGate({
        env: baseEnv,
        settings: { ...baseSettings, acceptingPayments: false },
      }).allowed
    ).toBe(false);
    expect(
      evaluateClickpesaLiveGate({
        env: baseEnv,
        settings: { ...baseSettings, systemEnabled: false },
      }).allowed
    ).toBe(false);
  });

  it("does not call fetch when any live-gate condition is missing", async () => {
    const fetchImpl = vi.fn();
    const adapter = createClickpesaProvider({
      env: TEST_SECRETS,
      settings: READY,
      fetchImpl,
    });
    await adapter.createCheckout({
      amount: "5000",
      orderReference: "pujuorderref1",
      phoneNumber: "255712000000",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("keeps frontend free of ClickPesa secrets and direct API hosts", () => {
    expect(PAYMENT_SYSTEM_DEFAULTS).toMatchObject({
      provider: "none",
      acceptingPayments: false,
      enforcementEnabled: false,
    });
    const frontend = readFileSync(resolve("src/utils/payments/callables.js"), "utf8");
    expect(frontend).not.toMatch(/CLICKPESA_CLIENT_ID|CLICKPESA_API_KEY|api\.clickpesa\.com|VITE_CLICKPESA_/);
    const example = readFileSync(resolve(".env.example"), "utf8");
    expect(example).not.toMatch(/^CLICKPESA_ALLOW_LIVE_API=true/m);
    expect(example).not.toMatch(/^VITE_CLICKPESA_/m);
  });
});
