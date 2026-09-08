import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { activateSuccessfulPayment } from "../activation.js";
import { decideCreateTenantPayment } from "../checkout.js";
import {
  CLICKPESA_ALLOW_LIVE_API_ENV,
  PAYMENT_SYSTEM_DEFAULTS,
} from "../constants.js";
import { evaluatePayToConnectUnlock } from "../payToConnect.js";
import { processProviderStatusUpdate } from "../reconciliation.js";
import { resolveChargeAmount } from "../settings.js";
import { decideWebhookProcessing, webhookMatchesPayment } from "../webhook.js";
import {
  buildClickpesaAuthorizedHeaders,
  buildClickpesaGenerateTokenHeaders,
  CLICKPESA_DOCUMENTED_PRODUCTION_BASE,
  CLICKPESA_GENERATE_TOKEN_PATH,
  CLICKPESA_INITIATE_USSD_PATH,
  CLICKPESA_PREVIEW_USSD_PATH,
  CLICKPESA_QUERY_PAYMENT_PATH,
  clickpesaUrl,
  createClickpesaOrderReference,
} from "./clickpesaAuth.js";
import {
  createClickpesaPayloadChecksum,
  validateClickpesaChecksum,
} from "./clickpesaChecksum.js";
import {
  CLICKPESA_LIVE_API_DISABLED,
  CLICKPESA_REFUND_UNAVAILABLE,
  createClickpesaProvider,
  listClickpesaCollectionMethods,
} from "./clickpesa.js";
import { evaluateClickpesaLiveGate } from "./clickpesaLiveGate.js";
import {
  mapClickpesaQueryResult,
  mapClickpesaStatus,
  sanitizeClickpesaWebhookPayload,
} from "./clickpesaStatus.js";
import { getPaymentProvider, publicProviderReadiness } from "./registry.js";
import { getServerPaymentProvider } from "./serverRegistry.js";
import { createMockTestProvider } from "./mock.js";

const NOW = new Date("2026-09-25T09:00:00.000Z");
const OFF_SETTINGS = {
  ...PAYMENT_SYSTEM_DEFAULTS,
};
const CLICKPESA_NAMED_OFF = {
  ...PAYMENT_SYSTEM_DEFAULTS,
  provider: "clickpesa",
};
const LIVE_SETTINGS = {
  ...PAYMENT_SYSTEM_DEFAULTS,
  provider: "clickpesa",
  acceptingPayments: true,
};
const CHECKSUM_KEY = "unit-test-checksum-key-not-production";
const TEST_SECRETS = {
  CLICKPESA_CLIENT_ID: "ID1234XHYAJK",
  CLICKPESA_API_KEY: "unit-test-only-not-a-real-key",
  CLICKPESA_CHECKSUM_KEY: CHECKSUM_KEY,
};
const LIVE_ENV = {
  ...TEST_SECRETS,
  [CLICKPESA_ALLOW_LIVE_API_ENV]: "true",
};
const DOCUMENTED_FORMAT_EXAMPLE_MSISDN = "255712345678";
const BEARER_TOKEN = "Bearer unit-test-jwt";

function officialWebhookBody(overrides = {}) {
  return {
    event: "PAYMENT RECEIVED",
    data: {
      id: "ORD123456LCP7890",
      status: "SUCCESS",
      paymentReference: "abc123def456ghi789",
      orderReference: "pujuTenant1a2b3c",
      collectedAmount: "5000",
      collectedCurrency: "TZS",
      message: "success",
    },
    ...overrides,
  };
}

function failedWebhookBody() {
  return {
    event: "PAYMENT FAILED",
    data: {
      id: "ORD123456LCP7890",
      status: "FAILED",
      channel: "M-PESA",
      orderReference: "pujuTenant1a2b3c",
      message: "Insufficient balance",
      clientId: "ID1234XHYAJK",
    },
  };
}

function signedWebhook(body, key = CHECKSUM_KEY) {
  const checksum = createClickpesaPayloadChecksum(key, body);
  return { ...body, checksum };
}

function jsonResponse(status, body) {
  return {
    status,
    json: async () => body,
  };
}

function mockClickpesaFetch(handler) {
  return vi.fn(async (url, init = {}) => {
    expect(String(url).startsWith(CLICKPESA_DOCUMENTED_PRODUCTION_BASE)).toBe(true);
    return handler(String(url), init);
  });
}

function liveProvider(fetchImpl, extra = {}) {
  return createClickpesaProvider({
    env: LIVE_ENV,
    settings: LIVE_SETTINGS,
    fetchImpl,
    ...extra,
  });
}

function tokenThen(handler) {
  return mockClickpesaFetch(async (url, init) => {
    if (url === clickpesaUrl(CLICKPESA_GENERATE_TOKEN_PATH)) {
      return jsonResponse(200, { success: true, token: BEARER_TOKEN });
    }
    return handler(url, init);
  });
}

describe("ClickPesa official auth headers", () => {
  it("requires client-id and api-key for generate-token", () => {
    expect(buildClickpesaGenerateTokenHeaders({})).toMatchObject({
      ok: false,
      reason: "INVALID_CREDENTIALS",
    });
    expect(
      buildClickpesaGenerateTokenHeaders({
        clientId: "ID1234XHYAJK",
        apiKey: "unit-test-only",
      })
    ).toEqual({
      ok: true,
      reason: null,
      headers: {
        "client-id": "ID1234XHYAJK",
        "api-key": "unit-test-only",
      },
    });
  });

  it("passes through the official Bearer-prefixed JWT only", () => {
    expect(buildClickpesaAuthorizedHeaders("eyJhbGciOi")).toMatchObject({
      ok: false,
      reason: "INVALID_CREDENTIALS",
    });
    expect(buildClickpesaAuthorizedHeaders("Bearer eyJhbGciOi")).toEqual({
      ok: true,
      reason: null,
      headers: { Authorization: "Bearer eyJhbGciOi" },
    });
  });

  it("documents official production paths without using them as a live target", () => {
    expect(CLICKPESA_DOCUMENTED_PRODUCTION_BASE).toBe(
      "https://api.clickpesa.com/third-parties"
    );
    expect(CLICKPESA_GENERATE_TOKEN_PATH).toBe("/generate-token");
    expect(CLICKPESA_PREVIEW_USSD_PATH).toBe("/payments/preview-ussd-push-request");
    expect(CLICKPESA_INITIATE_USSD_PATH).toBe("/payments/initiate-ussd-push-request");
    expect(CLICKPESA_QUERY_PAYMENT_PATH).toBe("/payments/{orderReference}");
    expect(createClickpesaOrderReference({ now: NOW, entropy: "abc123de" }).length).toBeLessThanOrEqual(
      20
    );
  });
});

describe("ClickPesa official checksum", () => {
  it("generates HMAC-SHA256 hex over recursively sorted JSON", () => {
    const payload = {
      currency: "TZS",
      amount: "5000",
      orderReference: "ORD1",
    };
    const checksum = createClickpesaPayloadChecksum(CHECKSUM_KEY, payload);
    expect(checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(
      validateClickpesaChecksum({
        checksumKey: CHECKSUM_KEY,
        payload: { amount: "5000", orderReference: "ORD1", currency: "TZS" },
        receivedChecksum: checksum,
      }).ok
    ).toBe(true);
  });

  it("rejects an invalid checksum", () => {
    expect(
      validateClickpesaChecksum({
        checksumKey: CHECKSUM_KEY,
        payload: { amount: "5000" },
        receivedChecksum: "deadbeef",
      })
    ).toEqual({ ok: false, reason: "INVALID_SIGNATURE" });
  });
});

describe("ClickPesa official status mapping", () => {
  it("maps documented collection statuses without activating on non-SUCCESS", () => {
    expect(mapClickpesaStatus("SUCCESS")).toMatchObject({ status: "SUCCESS" });
    expect(mapClickpesaStatus("SETTLED")).toMatchObject({ status: "SUCCESS" });
    expect(mapClickpesaStatus("PROCESSING")).toMatchObject({ status: "PROCESSING" });
    expect(mapClickpesaStatus("PENDING")).toMatchObject({ status: "PENDING" });
    expect(mapClickpesaStatus("FAILED")).toMatchObject({ status: "FAILED" });
    expect(mapClickpesaStatus("ON-HOLD")).toMatchObject({ status: "PENDING" });
    expect(mapClickpesaStatus("REFUNDED")).toMatchObject({ status: "REFUNDED" });
    expect(mapClickpesaStatus("REVERSED")).toMatchObject({ status: "REVERSED" });
    expect(mapClickpesaStatus("CANCELLED")).toMatchObject({ status: "CANCELLED" });
  });

  it("treats a timeout and a malformed query as safe PENDING", () => {
    expect(mapClickpesaQueryResult(null)).toMatchObject({
      status: "PENDING",
      reason: "MALFORMED_PROVIDER_RESPONSE",
    });
    expect(mapClickpesaQueryResult({})).toMatchObject({
      status: "PENDING",
      reason: "MALFORMED_PROVIDER_RESPONSE",
    });
    expect(
      mapClickpesaQueryResult([
        { status: "SUCCESS", orderReference: "A" },
        { status: "FAILED", orderReference: "A" },
      ])
    ).toMatchObject({
      status: "PENDING",
      reason: "AMBIGUOUS_QUERY_RESULT",
    });
  });

  it("maps a single official query row", () => {
    expect(
      mapClickpesaQueryResult([
        {
          id: "ORD123456LCP7890",
          status: "SUCCESS",
          paymentReference: "abc123",
          orderReference: "pujuTenant1a2b3c",
          collectedAmount: 5000,
          collectedCurrency: "TZS",
        },
      ])
    ).toMatchObject({
      status: "SUCCESS",
      merchantRef: "pujuTenant1a2b3c",
      providerRef: "abc123",
      amount: 5000,
      currency: "TZS",
    });
  });
});

describe("ClickPesa production adapter stays gated off", () => {
  it("never calls fetch while payment flags are off (canCollect reflects credentials only)", async () => {
    const fetchImpl = vi.fn();
    const provider = createClickpesaProvider({
      env: TEST_SECRETS,
      fetchImpl,
    });
    expect(provider.canCollect).toBe(true);
    expect(provider.environment).toBe("production");
    expect(listClickpesaCollectionMethods()).toEqual([]);
    await expect(provider.createCheckout({ amount: 1 })).resolves.toEqual(
      CLICKPESA_LIVE_API_DISABLED
    );
    await expect(provider.queryStatus({ merchantRef: "x" })).resolves.toEqual(
      CLICKPESA_LIVE_API_DISABLED
    );
    await expect(provider.refund()).resolves.toEqual(CLICKPESA_REFUND_UNAVAILABLE);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("allows create decision when configured but live checkout stays disabled", async () => {
    const fetchImpl = vi.fn();
    const adapter = createClickpesaProvider({
      env: TEST_SECRETS,
      fetchImpl,
    });
    const decision = decideCreateTenantPayment({
      settings: { ...CLICKPESA_NAMED_OFF, acceptingPayments: true },
      tenantId: "tenant-a",
      clientInput: { amount: 1, method: "mpesa", providerRef: "spoof", status: "SUCCESS" },
      now: NOW,
      adapter,
    });
    expect(adapter.canCollect).toBe(true);
    expect(decision.createPayment).toBe(true);
    await expect(
      adapter.createCheckout({
        amount: 1,
        orderReference: "pujuTestRef1",
        phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
      })
    ).resolves.toEqual(CLICKPESA_LIVE_API_DISABLED);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(resolveChargeAmount(CLICKPESA_NAMED_OFF, 999999).amount).toBe(5000);
  });

  it("verifies a valid official webhook checksum and rejects an invalid one", async () => {
    const provider = createClickpesaProvider({
      env: TEST_SECRETS,
    });
    const valid = signedWebhook(officialWebhookBody());
    await expect(provider.verifyWebhook({ body: valid })).resolves.toMatchObject({
      ok: true,
      merchantRef: "pujuTenant1a2b3c",
      providerRef: "abc123def456ghi789",
      status: "SUCCESS",
      amount: 5000,
      currency: "TZS",
    });
    await expect(
      provider.verifyWebhook({
        body: { ...officialWebhookBody(), checksum: "not-valid" },
      })
    ).resolves.toMatchObject({ ok: false, reason: "INVALID_SIGNATURE" });
    await expect(provider.verifyWebhook({ body: null })).resolves.toMatchObject({
      ok: false,
      reason: "INVALID_SIGNATURE",
    });
  });

  it("rejects a malformed webhook payload after a valid checksum", async () => {
    const provider = createClickpesaProvider({
      env: TEST_SECRETS,
    });
    const body = signedWebhook({ event: "PAYMENT RECEIVED", data: {} });
    await expect(provider.verifyWebhook({ body })).resolves.toMatchObject({
      ok: false,
      reason: "MALFORMED_PROVIDER_RESPONSE",
    });
  });
});

describe("ClickPesa webhook and subscription safety", () => {
  const payment = {
    paymentId: "pay-1",
    tenantId: "tenant-a",
    amount: 5000,
    currency: "TZS",
    merchantRef: "pujuTenant1a2b3c",
    status: "PENDING",
  };

  it("rejects a valid ClickPesa SUCCESS webhook while collection remains disabled", () => {
    const parsed = sanitizeClickpesaWebhookPayload(officialWebhookBody());
    expect(
      decideWebhookProcessing({
        settings: { ...CLICKPESA_NAMED_OFF, acceptingPayments: true },
        verification: { ok: true, ...parsed },
        existingPayment: payment,
        incomingStatus: parsed.status,
        incomingProviderRef: parsed.providerRef,
        now: NOW,
      })
    ).toMatchObject({
      action: "reject",
      httpStatus: 503,
      write: false,
    });
  });

  it("rejects wrong merchantRef, amount, and currency", () => {
    expect(
      webhookMatchesPayment(payment, { merchantRef: "other", amount: 5000, currency: "TZS" })
        .reason
    ).toBe("wrong_merchantRef");
    expect(
      webhookMatchesPayment(payment, {
        merchantRef: "pujuTenant1a2b3c",
        amount: 1,
        currency: "TZS",
      }).reason
    ).toBe("wrong_amount");
    expect(
      webhookMatchesPayment(payment, {
        merchantRef: "pujuTenant1a2b3c",
        amount: 5000,
        currency: "USD",
      }).reason
    ).toBe("wrong_currency");
  });

  it("does not activate PENDING, PROCESSING, FAILED, REFUNDED, or REVERSED", () => {
    for (const status of ["PENDING", "FAILED", "PROCESSING", "ON-HOLD", "REFUNDED", "REVERSED"]) {
      const mapped = mapClickpesaStatus(status);
      const result = processProviderStatusUpdate({
        existingPayment: payment,
        incomingStatus: mapped.status,
        incomingProviderRef: "abc123",
        now: NOW,
      });
      expect(result.activate).toBe(false);
    }
  });

  it("activates first SUCCESS then ignores a duplicate webhook and a later poll", () => {
    const first = processProviderStatusUpdate({
      existingPayment: payment,
      incomingStatus: "SUCCESS",
      incomingProviderRef: "abc123",
      settings: CLICKPESA_NAMED_OFF,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    const duplicateWebhook = processProviderStatusUpdate({
      existingPayment: {
        ...payment,
        status: "SUCCESS",
        providerRef: "abc123",
        appliedToSubscription: true,
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "abc123",
      subscription: first.subscription,
      settings: CLICKPESA_NAMED_OFF,
      now: NOW,
    });
    expect(duplicateWebhook.activate).toBe(false);
  });

  it("stacks renewal while ACTIVE and starts from now after expiry", () => {
    const first = activateSuccessfulPayment({
      payment: { status: "SUCCESS", paymentId: "pay-1", tenantId: "tenant-a" },
      settings: CLICKPESA_NAMED_OFF,
      now: NOW,
      tenantId: "tenant-a",
    });
    expect(first.periodEnd.toISOString()).toBe("2026-10-25T09:00:00.000Z");
    const renewal = activateSuccessfulPayment({
      payment: { status: "SUCCESS", paymentId: "pay-2", tenantId: "tenant-a" },
      existingSubscription: {
        status: "ACTIVE",
        expiresAt: new Date("2026-10-05T09:00:00.000Z"),
      },
      settings: CLICKPESA_NAMED_OFF,
      now: NOW,
      tenantId: "tenant-a",
    });
    expect(renewal.periodEnd.toISOString()).toBe("2026-11-04T09:00:00.000Z");
  });

  it("does not extend twice for the same SUCCESS payment", () => {
    const first = activateSuccessfulPayment({
      payment: {
        status: "SUCCESS",
        paymentId: "pay-1",
        providerRef: "abc123",
        tenantId: "tenant-a",
      },
      settings: CLICKPESA_NAMED_OFF,
      now: NOW,
      tenantId: "tenant-a",
    });
    const second = activateSuccessfulPayment({
      payment: {
        status: "SUCCESS",
        paymentId: "pay-1",
        providerRef: "abc123",
        tenantId: "tenant-a",
      },
      existingSubscription: first.subscription,
      settings: CLICKPESA_NAMED_OFF,
      now: NOW,
      tenantId: "tenant-a",
    });
    expect(second.applied).toBe(false);
  });
});

describe("ClickPesa admin readiness", () => {
  it("shows ClickPesa as PRODUCTION with live payments disabled", () => {
    expect(publicProviderReadiness(CLICKPESA_NAMED_OFF)).toEqual({
      provider: "clickpesa",
      environment: "PRODUCTION",
      livePayments: "DISABLED",
      webhook: "NOT_CONFIGURED",
    });
  });
});

describe("ClickPesa hard payment safety gate", () => {
  it("keeps production defaults disabled", () => {
    expect(PAYMENT_SYSTEM_DEFAULTS).toMatchObject({
      provider: "none",
      acceptingPayments: false,
      enforcementEnabled: false,
    });
    expect(evaluateClickpesaLiveGate({ env: {}, settings: OFF_SETTINGS }).allowed).toBe(false);
  });

  it("does not register mock-test as a live provider", () => {
    expect(getPaymentProvider("mock-test").configured).toBe(false);
    expect(getServerPaymentProvider("mock-test").name).toBe("unknown");
    expect(createMockTestProvider().testOnly).toBe(true);
  });

  it("makes no HTTP request when provider=none and payment flags are off", async () => {
    const fetchImpl = vi.fn();
    const provider = createClickpesaProvider({
      env: LIVE_ENV,
      settings: {
        provider: "none",
        acceptingPayments: false,
        enforcementEnabled: false,
        systemEnabled: true,
      },
      fetchImpl,
    });
    await provider.generateToken();
    await provider.previewUssdPush({
      amount: "5000",
      orderReference: "pujuTestRef1",
      phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
    });
    await provider.initiateUssdPush({
      amount: "5000",
      orderReference: "pujuTestRef1",
      phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
    });
    await provider.createCheckout({
      amount: "5000",
      orderReference: "pujuTestRef1",
      phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
    });
    await provider.queryStatus({ merchantRef: "pujuTestRef1" });
    expect(fetchImpl).not.toHaveBeenCalled();
    // Secrets present → canCollect true; live gate still blocks HTTP above.
    expect(provider.canCollect).toBe(true);
  });

  it("makes no HTTP request when credentials are absent", async () => {
    const fetchImpl = vi.fn();
    const provider = createClickpesaProvider({
      env: { [CLICKPESA_ALLOW_LIVE_API_ENV]: "true" },
      settings: LIVE_SETTINGS,
      fetchImpl,
    });
    await provider.createCheckout({
      amount: "5000",
      phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
    });
    await provider.queryStatus({ merchantRef: "pujuTestRef1" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("makes no HTTP request when payment processing is not enabled", async () => {
    const fetchImpl = vi.fn();
    const provider = createClickpesaProvider({
      env: LIVE_ENV,
      settings: CLICKPESA_NAMED_OFF,
      fetchImpl,
    });
    await provider.createCheckout({
      amount: "5000",
      phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    // Secrets present → canCollect true; acceptingPayments false keeps live HTTP closed.
    expect(provider.canCollect).toBe(true);
  });

  it("proves frontend/client-controlled values cannot authorize payment or contact access", () => {
    const unlock = evaluatePayToConnectUnlock({
      settings: { ...OFF_SETTINGS, enforcementEnabled: true },
      house: { id: "house-b", ownerId: "owner-b" },
      listingContact: { phone: "0755111111", whatsapp: "0755222222" },
      caller: { uid: "tenant-a", role: "Mpangaji", isAdmin: false, subscription: null },
      clientInput: {
        paid: true,
        status: "SUCCESS",
        paymentId: "pay-fake",
        providerRef: "clickpesa-fake",
        role: "Mmiliki wa Nyumba",
        ownerId: "owner-b",
      },
      nowMs: NOW.getTime(),
    });
    expect(unlock.locked).toBe(true);
    expect(unlock.contactAllowed).toBe(false);
    expect(unlock.phone).toBeUndefined();
    expect(unlock.whatsapp).toBeUndefined();

    const decision = decideCreateTenantPayment({
      settings: OFF_SETTINGS,
      tenantId: "tenant-a",
      clientInput: { amount: 1, status: "SUCCESS", providerRef: "spoof", paid: true },
      now: NOW,
    });
    expect(decision.createPayment).toBe(false);
    expect(decision.status).toBe("UNAVAILABLE");
    expect(decision.amount).toBe(5000);
  });
});

describe("ClickPesa mocked production HTTP", () => {
  it("maps token success", async () => {
    const fetchImpl = mockClickpesaFetch(async () =>
      jsonResponse(200, { success: true, token: BEARER_TOKEN })
    );
    const result = await liveProvider(fetchImpl).generateToken();
    expect(result).toMatchObject({ ok: true, token: BEARER_TOKEN });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(clickpesaUrl(CLICKPESA_GENERATE_TOKEN_PATH));
  });

  it("maps token failure", async () => {
    const fetchImpl = mockClickpesaFetch(async () =>
      jsonResponse(403, { message: "Invalid or Expired API-Key" })
    );
    await expect(liveProvider(fetchImpl).generateToken()).resolves.toMatchObject({
      ok: false,
      reason: "AUTHENTICATION_FAILED",
    });
  });

  it("maps preview success", async () => {
    const fetchImpl = tokenThen(async (url) => {
      expect(url).toBe(clickpesaUrl(CLICKPESA_PREVIEW_USSD_PATH));
      return jsonResponse(200, {
        activeMethods: [{ name: "M-PESA", status: "AVAILABLE", fee: 0 }],
      });
    });
    await expect(
      liveProvider(fetchImpl).previewUssdPush({
        amount: "5000",
        orderReference: "pujuTestRef1",
        phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
      })
    ).resolves.toMatchObject({
      ok: true,
      orderReference: "pujuTestRef1",
    });
  });

  it("maps preview validation failure", async () => {
    const fetchImpl = tokenThen(async () =>
      jsonResponse(400, {
        message: "Invalid Order Reference, should only contain alphanumeric characters and cannot be blank",
      })
    );
    await expect(
      liveProvider(fetchImpl).previewUssdPush({
        amount: "5000",
        orderReference: "pujuTestRef1",
      })
    ).resolves.toMatchObject({
      ok: false,
      reason: "VALIDATION_FAILED",
    });
  });

  it("maps initiate SUCCESS, PROCESSING, and FAILED", async () => {
    for (const status of ["SUCCESS", "PROCESSING", "FAILED"]) {
      const fetchImpl = tokenThen(async (url) => {
        expect(url).toBe(clickpesaUrl(CLICKPESA_INITIATE_USSD_PATH));
        return jsonResponse(200, {
          id: "tx-1",
          status,
          orderReference: "pujuTestRef1",
          collectedAmount: "5000",
          collectedCurrency: "TZS",
          channel: "M-PESA",
        });
      });
      await expect(
        liveProvider(fetchImpl).initiateUssdPush({
          amount: "5000",
          orderReference: "pujuTestRef1",
          phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
        })
      ).resolves.toMatchObject({ status });
    }
  });

  it("maps query SUCCESS, PENDING, PROCESSING, FAILED, REFUNDED, and REVERSED", async () => {
    for (const status of ["SUCCESS", "PENDING", "PROCESSING", "FAILED", "REFUNDED", "REVERSED"]) {
      const fetchImpl = tokenThen(async (url) => {
        expect(url).toBe(`${CLICKPESA_DOCUMENTED_PRODUCTION_BASE}/payments/pujuTestRef1`);
        return jsonResponse(200, [
          {
            id: "tx-1",
            status,
            paymentReference: "ref-1",
            orderReference: "pujuTestRef1",
            collectedAmount: 5000,
            collectedCurrency: "TZS",
          },
        ]);
      });
      await expect(
        liveProvider(fetchImpl).queryStatus({ merchantRef: "pujuTestRef1" })
      ).resolves.toMatchObject({ status });
    }
  });

  it("maps duplicate orderReference", async () => {
    const fetchImpl = tokenThen(async () =>
      jsonResponse(409, {
        message: "Order reference pujuTestRef1 already used: Create a different reference",
      })
    );
    await expect(
      liveProvider(fetchImpl).initiateUssdPush({
        amount: "5000",
        orderReference: "pujuTestRef1",
        phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
      })
    ).resolves.toMatchObject({
      status: "PENDING",
      reason: "DUPLICATE_ORDER_REFERENCE",
    });
  });

  it("maps invalid phone without calling ClickPesa for a local format failure", async () => {
    const fetchImpl = vi.fn();
    await expect(
      liveProvider(fetchImpl).initiateUssdPush({
        amount: "5000",
        orderReference: "pujuTestRef1",
        phoneNumber: "not-a-phone",
      })
    ).resolves.toMatchObject({
      status: "FAILED",
      reason: "INVALID_PHONE",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps invalid phone from a mocked HTTP 400", async () => {
    const fetchImpl = tokenThen(async () =>
      jsonResponse(400, { message: "Invalid / unsupported phone number" })
    );
    await expect(
      liveProvider(fetchImpl).initiateUssdPush({
        amount: "5000",
        orderReference: "pujuTestRef1",
        phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
      })
    ).resolves.toMatchObject({
      status: "FAILED",
      reason: "INVALID_PHONE",
    });
  });

  it("maps timeout", async () => {
    const fetchImpl = vi.fn(async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    });
    await expect(liveProvider(fetchImpl).generateToken()).resolves.toMatchObject({
      reason: "PROVIDER_TIMEOUT",
    });
  });

  it("maps HTTP 4xx", async () => {
    const fetchImpl = tokenThen(async () => jsonResponse(422, { message: "Unprocessable" }));
    await expect(
      liveProvider(fetchImpl).queryStatus({ merchantRef: "pujuTestRef1" })
    ).resolves.toMatchObject({
      status: "FAILED",
      reason: "HTTP_CLIENT_ERROR",
    });
  });

  it("maps HTTP 5xx", async () => {
    const fetchImpl = tokenThen(async () =>
      jsonResponse(500, { message: "Error validating fee, try again later" })
    );
    await expect(
      liveProvider(fetchImpl).initiateUssdPush({
        amount: "5000",
        orderReference: "pujuTestRef1",
        phoneNumber: DOCUMENTED_FORMAT_EXAMPLE_MSISDN,
      })
    ).resolves.toMatchObject({
      status: "PENDING",
      reason: "HTTP_SERVER_ERROR",
    });
  });

  it("maps a malformed response", async () => {
    const fetchImpl = mockClickpesaFetch(async () => jsonResponse(200, "not-json-object"));
    await expect(liveProvider(fetchImpl).generateToken()).resolves.toMatchObject({
      ok: false,
      reason: "MALFORMED_PROVIDER_RESPONSE",
    });
  });

  it("maps authentication failure on a later request", async () => {
    const fetchImpl = mockClickpesaFetch(async (url) => {
      if (url === clickpesaUrl(CLICKPESA_GENERATE_TOKEN_PATH)) {
        return jsonResponse(200, { success: true, token: BEARER_TOKEN });
      }
      return jsonResponse(401, { message: "Unauthorized" });
    });
    await expect(
      liveProvider(fetchImpl).queryStatus({ merchantRef: "pujuTestRef1" })
    ).resolves.toMatchObject({
      status: "UNAVAILABLE",
      reason: "AUTHENTICATION_FAILED",
    });
  });

  it("maps webhook SUCCESS and FAILED without outbound HTTP", async () => {
    const fetchImpl = vi.fn();
    const provider = createClickpesaProvider({
      env: TEST_SECRETS,
      fetchImpl,
    });
    await expect(
      provider.verifyWebhook({ body: signedWebhook(officialWebhookBody()) })
    ).resolves.toMatchObject({ ok: true, status: "SUCCESS" });
    await expect(
      provider.verifyWebhook({ body: signedWebhook(failedWebhookBody()) })
    ).resolves.toMatchObject({ ok: true, status: "FAILED" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("treats a second SUCCESS with the same providerRef as idempotent", () => {
    const payment = {
      paymentId: "pay-1",
      tenantId: "tenant-a",
      amount: 5000,
      merchantRef: "pujuTestRef1",
      status: "PENDING",
    };
    const first = processProviderStatusUpdate({
      existingPayment: payment,
      incomingStatus: "SUCCESS",
      incomingProviderRef: "ref-1",
      now: NOW,
    });
    const second = processProviderStatusUpdate({
      existingPayment: {
        ...payment,
        status: "SUCCESS",
        providerRef: "ref-1",
        appliedToSubscription: true,
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "ref-1",
      subscription: first.subscription,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    expect(second.activate).toBe(false);
    expect(second.reason).toMatch(/duplicate|already_applied/);
  });

  it("does not put ClickPesa credentials in VITE_* or frontend source", () => {
    const example = readFileSync(resolve(".env.example"), "utf8");
    expect(example).not.toMatch(/^VITE_CLICKPESA/m);
    expect(example).toContain("# CLICKPESA_CLIENT_ID=");
    expect(example).toContain("# CLICKPESA_ALLOW_LIVE_API=");
    const frontend = [
      readFileSync(resolve("src/utils/payments/callables.js"), "utf8"),
      readFileSync(resolve("src/utils/payments/revealClient.js"), "utf8"),
    ].join("\n");
    expect(frontend).not.toMatch(/CLICKPESA_CLIENT_ID|CLICKPESA_API_KEY|api\.clickpesa\.com/);
  });
});
