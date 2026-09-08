import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decideCreateTenantPayment } from "../checkout.js";
import { resolveChargeAmount } from "../settings.js";
import { normalizeTanzaniaMsisdn } from "../tanzaniaPhone.js";
import { decideWebhookProcessing, webhookMatchesPayment } from "../webhook.js";
import { processProviderStatusUpdate } from "../reconciliation.js";
import { activateSuccessfulPayment } from "../activation.js";
import { publicProviderReadiness } from "./registry.js";
import {
  buildSelcomAuthHeaders,
  buildSelcomSigningString,
  formatSelcomTimestamp,
  resolveSelcomBaseUrl,
  SELCOM_SANDBOX_BASE_URL,
} from "./selcomAuth.js";
import {
  createSelcomProvider,
  listSelcomCollectionMethods,
  SELCOM_COLLECTION_UNAVAILABLE,
} from "./selcom.js";
import { mapSelcomStatus, sanitizeSelcomWebhookPayload } from "./selcomStatus.js";

const NOW = new Date("2026-09-25T09:00:00.000Z");
const SETTINGS = {
  systemEnabled: true,
  enforcementEnabled: false,
  acceptingPayments: false,
  monthlyPrice: 5000,
  currency: "TZS",
  periodDays: 30,
  provider: "selcom",
};

function testKeyPair() {
  return generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

describe("Selcom sandbox auth", () => {
  it("builds timestamp, signed-fields order, and an RSA-SHA256 digest", () => {
    const { privateKey, publicKey } = testKeyPair();
    const timestamp = formatSelcomTimestamp(NOW);
    const fields = {
      transId: "puju_ref_1",
      amount: 5000,
    };
    const headers = buildSelcomAuthHeaders({
      apiKey: "test-api-key",
      privateKeyPem: privateKey,
      fields,
      timestamp,
    });
    expect(timestamp).toBe("2026-09-25T09:00:00.000Z");
    expect(headers["signed-fields"]).toBe("transId,amount");
    expect(headers["api-key"]).toBe("test-api-key");
    expect(headers.timestamp).toBe(timestamp);
    const signingString = buildSelcomSigningString(timestamp, fields, ["transId", "amount"]);
    expect(signingString).toBe(
      "timestamp=2026-09-25T09:00:00.000Z&transId=puju_ref_1&amount=5000"
    );
    const verify = createVerify("RSA-SHA256");
    verify.update(signingString);
    verify.end();
    expect(verify.verify(publicKey, headers.digest, "base64")).toBe(true);
  });

  it("changes the digest when signed-fields order changes", () => {
    const { privateKey } = testKeyPair();
    const timestamp = formatSelcomTimestamp(NOW);
    const first = buildSelcomAuthHeaders({
      apiKey: "k",
      privateKeyPem: privateKey,
      fields: { transId: "A", amount: 1 },
      timestamp,
    });
    const second = buildSelcomAuthHeaders({
      apiKey: "k",
      privateKeyPem: privateKey,
      fields: { amount: 1, transId: "A" },
      timestamp,
    });
    expect(first["signed-fields"]).toBe("transId,amount");
    expect(second["signed-fields"]).toBe("amount,transId");
    expect(first.digest).not.toBe(second.digest);
  });

  it("rejects production URLs and live environment", () => {
    expect(
      resolveSelcomBaseUrl({
        SELCOM_ENVIRONMENT: "production",
        SELCOM_BASE_URL: "https://sandbox.selcom.business",
      }).reason
    ).toBe("PRODUCTION_FORBIDDEN");
    expect(
      resolveSelcomBaseUrl({
        SELCOM_ENVIRONMENT: "sandbox",
        SELCOM_BASE_URL: "https://api.selcom.business/v1",
      }).reason
    ).toBe("PRODUCTION_FORBIDDEN");
    expect(resolveSelcomBaseUrl({ SELCOM_ENVIRONMENT: "sandbox" })).toEqual({
      ok: true,
      reason: null,
      baseUrl: SELCOM_SANDBOX_BASE_URL,
    });
  });
});

describe("Selcom adapter safety", () => {
  it("does not collect money or invent a checkout call", async () => {
    const { privateKey } = testKeyPair();
    let fetched = 0;
    const provider = createSelcomProvider({
      env: {
        SELCOM_API_KEY: "sandbox-key",
        SELCOM_PRIVATE_KEY: privateKey,
        SELCOM_ENVIRONMENT: "sandbox",
        SELCOM_BASE_URL: SELCOM_SANDBOX_BASE_URL,
      },
      fetchImpl: async () => {
        fetched += 1;
        throw new Error("should not fetch");
      },
    });
    expect(provider.configured).toBe(true);
    expect(provider.canCollect).toBe(false);
    expect(provider.environment).toBe("sandbox");
    await expect(provider.createCheckout()).resolves.toEqual(SELCOM_COLLECTION_UNAVAILABLE);
    await expect(provider.refund()).resolves.toMatchObject({
      reason: "SELCOM_REFUND_NOT_DOCUMENTED",
    });
    expect(listSelcomCollectionMethods()).toEqual([]);
    expect(fetched).toBe(0);
  });

  it("stays unavailable without credentials and ignores client amounts", async () => {
    const provider = createSelcomProvider({ env: {} });
    expect(provider.configured).toBe(false);
    await expect(provider.createCheckout()).resolves.toEqual(SELCOM_COLLECTION_UNAVAILABLE);
    await expect(provider.queryStatus({ merchantRef: "x" })).resolves.toMatchObject({
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });
    expect(resolveChargeAmount(SETTINGS, 1).amount).toBe(5000);
    expect(resolveChargeAmount(SETTINGS, 999999).amount).toBe(5000);
    expect(
      decideCreateTenantPayment({
        settings: SETTINGS,
        tenantId: "t1",
        clientInput: { amount: 100 },
        adapter: provider,
      }).createPayment
    ).toBe(false);
  });

  it("maps official Selcom statuses and treats timeout as PENDING", async () => {
    expect(mapSelcomStatus({ result: "INPROGRESS", resultcode: "111", dataStatus: "ACCEPTED" })).toEqual({
      status: "PENDING",
      rawStatus: "ACCEPTED",
    });
    expect(mapSelcomStatus({ result: "SUCCESS", resultcode: "000", dataStatus: "COMPLETED" })).toEqual({
      status: "SUCCESS",
      rawStatus: "COMPLETED",
    });
    expect(mapSelcomStatus({ result: "FAIL", dataStatus: "FAILED" }).status).toBe("FAILED");
    expect(mapSelcomStatus({ result: "CANCELLED" }).status).toBe("CANCELLED");
    expect(mapSelcomStatus({ result: "REFUNDED" }).status).toBe("REFUNDED");
    expect(mapSelcomStatus({ result: "EXPIRED" }).status).toBe("EXPIRED");

    const { privateKey } = testKeyPair();
    const provider = createSelcomProvider({
      env: {
        SELCOM_API_KEY: "sandbox-key",
        SELCOM_PRIVATE_KEY: privateKey,
        SELCOM_ENVIRONMENT: "sandbox",
      },
      fetchImpl: async () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      },
    });
    await expect(provider.queryStatus({ merchantRef: "puju_1" })).resolves.toMatchObject({
      status: "PENDING",
      reason: "PROVIDER_TIMEOUT",
    });
  });

  it("rejects invalid credentials, malformed webhooks, and production fetch", async () => {
    const provider = createSelcomProvider({
      env: {
        SELCOM_API_KEY: "changeme",
        SELCOM_PRIVATE_KEY: "todo",
        SELCOM_ENVIRONMENT: "production",
      },
    });
    expect(provider.configured).toBe(false);
    await expect(provider.verifyWebhook({ body: { status: "SUCCESS" } })).resolves.toMatchObject({
      ok: false,
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });

    const { privateKey } = testKeyPair();
    const ready = createSelcomProvider({
      env: {
        SELCOM_API_KEY: "sandbox-key",
        SELCOM_PRIVATE_KEY: privateKey,
        SELCOM_ENVIRONMENT: "sandbox",
      },
    });
    await expect(ready.verifyWebhook({ body: { status: "SUCCESS" } })).resolves.toMatchObject({
      ok: false,
      reason: "MALFORMED_PROVIDER_RESPONSE",
    });
    await expect(
      ready.verifyWebhook({
        body: { reference_id: "puju_1", status: "SUCCESS", selcom_receipt: "SLK-1", amount: 5000 },
      })
    ).resolves.toMatchObject({
      ok: true,
      merchantRef: "puju_1",
      status: "SUCCESS",
    });
  });
});

describe("Selcom webhook and phones", () => {
  it("sanitizes official callback fields and rejects malformed payloads", () => {
    expect(sanitizeSelcomWebhookPayload(null).reason).toBe("MALFORMED_PROVIDER_RESPONSE");
    expect(
      sanitizeSelcomWebhookPayload({
        reference_id: "puju_1",
        status: "SUCCESS",
        selcom_receipt: "SLK-1",
        amount: 5000,
      })
    ).toMatchObject({
      ok: true,
      merchantRef: "puju_1",
      incomingStatus: "SUCCESS",
    });
    expect(
      decideWebhookProcessing({
        settings: SETTINGS,
        verification: { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" },
      }).httpStatus
    ).toBe(400);
    expect(
      decideWebhookProcessing({
        settings: SETTINGS,
        verification: { ok: false, reason: "INVALID_SIGNATURE" },
      }).httpStatus
    ).toBe(401);
  });

  it("normalizes and rejects Tanzania payment numbers", () => {
    expect(normalizeTanzaniaMsisdn("0712345678")).toEqual({
      ok: true,
      reason: null,
      msisdn: "255712345678",
    });
    expect(normalizeTanzaniaMsisdn("+255712345678").msisdn).toBe("255712345678");
    expect(normalizeTanzaniaMsisdn("255712345678").msisdn).toBe("255712345678");
    expect(normalizeTanzaniaMsisdn("12345").ok).toBe(false);
    expect(normalizeTanzaniaMsisdn("").ok).toBe(false);
  });

  it("does not extend twice for the same SUCCESS reference", () => {
    const first = processProviderStatusUpdate({
      existingPayment: { paymentId: "pay-1", tenantId: "t1", status: "PENDING", amount: 5000 },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "SLK-1",
      subscription: null,
      settings: SETTINGS,
      now: NOW,
    });
    expect(first.activate).toBe(true);
    const second = processProviderStatusUpdate({
      existingPayment: {
        paymentId: "pay-1",
        tenantId: "t1",
        status: "SUCCESS",
        providerRef: "SLK-1",
        appliedToSubscription: true,
      },
      incomingStatus: "SUCCESS",
      incomingProviderRef: "SLK-1",
      subscription: first.subscription,
      settings: SETTINGS,
      now: NOW,
    });
    expect(second.activate).toBe(false);
    expect(
      activateSuccessfulPayment({
        payment: { status: "SUCCESS", paymentId: "pay-1", providerRef: "SLK-1" },
        existingSubscription: first.subscription,
        settings: SETTINGS,
        now: NOW,
      }).reason
    ).toBe("already_applied");
  });

  it("rejects webhook amount, currency, or merchant reference mismatches", () => {
    const payment = {
      paymentId: "pay-1",
      merchantRef: "puju_1",
      amount: 5000,
      currency: "TZS",
    };
    expect(webhookMatchesPayment(payment, { merchantRef: "other" }).reason).toBe(
      "wrong_merchantRef"
    );
    expect(webhookMatchesPayment(payment, { merchantRef: "puju_1", amount: 1 }).reason).toBe(
      "wrong_amount"
    );
    expect(
      webhookMatchesPayment(payment, { merchantRef: "puju_1", currency: "USD" }).reason
    ).toBe("wrong_currency");
    expect(webhookMatchesPayment(payment, { merchantRef: "puju_1", amount: 5000 }).ok).toBe(
      true
    );
  });

  it("shows Selcom as sandbox-only and live payments disabled", () => {
    expect(publicProviderReadiness(SETTINGS)).toEqual({
      provider: "selcom",
      environment: "SANDBOX",
      livePayments: "DISABLED",
      webhook: "NOT_CONFIGURED",
    });
  });
});
