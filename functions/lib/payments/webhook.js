import { createHmac, timingSafeEqual } from "node:crypto";
import { PROVIDER_UNAVAILABLE } from "./constants.js";
import { getPaymentProvider, isProviderReady } from "./providers/registry.js";
import { processProviderStatusUpdate } from "./reconciliation.js";

export function verifySharedSecretSignature({
  secret = "",
  signature = "",
  payload = "",
} = {}) {
  if (!secret) {
    return { ok: false, reason: "PAYMENT_PROVIDER_NOT_CONFIGURED" };
  }
  if (!signature) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }
  const expected = createHmac("sha256", secret)
    .update(String(payload || ""), "utf8")
    .digest("hex");
  const given = String(signature).trim();
  const expectedBuf = Buffer.from(expected);
  const givenBuf = Buffer.from(given);
  if (expectedBuf.length !== givenBuf.length || !timingSafeEqual(expectedBuf, givenBuf)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }
  return { ok: true, reason: null };
}

export function webhookMatchesPayment(payment, incoming = {}) {
  if (!payment) {
    return { ok: false, reason: "wrong_merchantRef" };
  }
  const expectedRef = String(
    payment.orderReference || payment.merchantRef || payment.paymentId || ""
  ).trim();
  const incomingRef = String(incoming.merchantRef || "").trim();
  if (incomingRef && expectedRef && incomingRef !== expectedRef) {
    return { ok: false, reason: "wrong_merchantRef" };
  }
  if (
    incoming.amount != null &&
    Number(payment.amount) > 0 &&
    Number(incoming.amount) !== Number(payment.amount)
  ) {
    return { ok: false, reason: "wrong_amount" };
  }
  if (
    incoming.currency &&
    payment.currency &&
    String(incoming.currency).toUpperCase() !== String(payment.currency).toUpperCase()
  ) {
    return { ok: false, reason: "wrong_currency" };
  }
  return { ok: true, reason: null };
}

export function decideWebhookProcessing({
  settings = {},
  httpMethod = "POST",
  verification = { ok: false, reason: "PAYMENT_PROVIDER_NOT_CONFIGURED" },
  existingPayment = null,
  subscription = null,
  incomingStatus = "",
  incomingProviderRef = "",
  adapter = null,
  now = new Date(),
} = {}) {
  if (String(httpMethod || "").toUpperCase() !== "POST") {
    return { action: "reject", httpStatus: 405, reason: "METHOD_NOT_ALLOWED", write: false };
  }

  if (!verification?.ok) {
    const reason = verification?.reason || "INVALID_SIGNATURE";
    const httpStatus =
      reason === "PAYMENT_PROVIDER_NOT_CONFIGURED"
        ? 503
        : reason === "MALFORMED_PROVIDER_RESPONSE" ||
            reason === "UNSUPPORTED_WEBHOOK_EVENT"
          ? 400
          : 401;
    return {
      action: "reject",
      httpStatus,
      reason,
      write: false,
    };
  }

  if (!existingPayment) {
    return {
      action: "reject",
      httpStatus: 404,
      reason: "unknown_payment",
      write: false,
    };
  }

  const matched = webhookMatchesPayment(existingPayment, {
    merchantRef: verification.merchantRef,
    amount: verification.amount,
    currency: verification.currency,
  });
  if (!matched.ok) {
    return {
      action: "reject",
      httpStatus: 400,
      reason: matched.reason,
      write: false,
    };
  }

  const provider = adapter || getPaymentProvider(settings.provider);
  if (!isProviderReady(settings, provider)) {
    return {
      action: "reject",
      httpStatus: 503,
      reason: PROVIDER_UNAVAILABLE.reason,
      write: false,
    };
  }

  const update = processProviderStatusUpdate({
    existingPayment,
    incomingStatus,
    incomingProviderRef,
    subscription,
    settings,
    now,
  });

  return {
    action: update.activate ? "activate" : update.writePayment ? "update" : "ignore",
    httpStatus: 200,
    reason: update.reason,
    write: update.writePayment || update.activate,
    ...update,
  };
}
