import { normalizePaymentStatus, normalizeProviderResult } from "../status.js";

const CLICKPESA_STATUS_MAP = {
  SUCCESS: "SUCCESS",
  SETTLED: "SUCCESS",
  PROCESSING: "PROCESSING",
  PENDING: "PENDING",
  FAILED: "FAILED",
  "ON-HOLD": "PENDING",
  REFUNDED: "REFUNDED",
  REVERSED: "REVERSED",
};

export function mapClickpesaStatus(rawStatus) {
  const raw = String(rawStatus || "").trim();
  if (!raw) {
    return {
      status: "PENDING",
      rawStatus: "",
      reason: "MALFORMED_PROVIDER_RESPONSE",
    };
  }
  const mapped = CLICKPESA_STATUS_MAP[raw] || CLICKPESA_STATUS_MAP[raw.toUpperCase()];
  if (mapped) {
    return { status: mapped, rawStatus: raw, reason: null };
  }
  return normalizePaymentStatus(raw);
}

export function mapClickpesaQueryResult(payload) {
  if (!Array.isArray(payload)) {
    return normalizeProviderResult(null);
  }
  if (payload.length === 0) {
    return {
      status: "PENDING",
      reason: "MALFORMED_PROVIDER_RESPONSE",
      rawStatus: "",
    };
  }
  if (payload.length !== 1) {
    return {
      status: "PENDING",
      reason: "AMBIGUOUS_QUERY_RESULT",
      rawStatus: "",
    };
  }
  const item = payload[0] && typeof payload[0] === "object" ? payload[0] : null;
  if (!item) {
    return normalizeProviderResult(null);
  }
  const mapped = mapClickpesaStatus(item.status);
  return {
    ...mapped,
    providerRef: String(item.paymentReference || item.id || "").trim(),
    merchantRef: String(item.orderReference || "").trim(),
    amount: item.collectedAmount,
    currency: item.collectedCurrency || "",
  };
}

export function mapClickpesaTokenResponse(payload, httpStatus = 200) {
  if (httpStatus === 401 || httpStatus === 403) {
    return { ok: false, reason: "AUTHENTICATION_FAILED", token: "" };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE", token: "" };
  }
  const token = String(payload.token || "").trim();
  if (payload.success !== true || !token.startsWith("Bearer ")) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE", token: "" };
  }
  return { ok: true, reason: null, token };
}

export function mapClickpesaPreviewResult(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }
  if (!Array.isArray(payload.activeMethods)) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }
  return {
    ok: true,
    reason: null,
    activeMethods: payload.activeMethods,
    sender: payload.sender && typeof payload.sender === "object" ? payload.sender : null,
  };
}

export function mapClickpesaInitiateResult(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return normalizeProviderResult(null);
  }
  const mapped = mapClickpesaStatus(payload.status);
  return {
    ...mapped,
    providerRef: String(payload.id || "").trim(),
    merchantRef: String(payload.orderReference || "").trim(),
    amount: payload.collectedAmount,
    currency: payload.collectedCurrency || "",
    channel: String(payload.channel || "").trim(),
  };
}

export function mapClickpesaHttpError({ httpStatus = 0, payload = null } = {}) {
  const message = String(payload?.message || "");
  if (httpStatus === 401 || httpStatus === 403) {
    return {
      status: "UNAVAILABLE",
      reason: "AUTHENTICATION_FAILED",
      rawStatus: String(httpStatus),
    };
  }
  if (httpStatus === 409 || /already used/i.test(message)) {
    return {
      status: "PENDING",
      reason: "DUPLICATE_ORDER_REFERENCE",
      rawStatus: String(httpStatus),
    };
  }
  if (httpStatus === 400 && /unsupported phone/i.test(message)) {
    return {
      status: "FAILED",
      reason: "INVALID_PHONE",
      rawStatus: String(httpStatus),
    };
  }
  if (httpStatus === 400) {
    return {
      status: "FAILED",
      reason: "VALIDATION_FAILED",
      rawStatus: String(httpStatus),
    };
  }
  if (httpStatus === 404) {
    return {
      status: "PENDING",
      reason: "PAYMENT_NOT_FOUND",
      rawStatus: String(httpStatus),
    };
  }
  if (httpStatus >= 500) {
    return {
      status: "PENDING",
      reason: "HTTP_SERVER_ERROR",
      rawStatus: String(httpStatus),
    };
  }
  if (httpStatus >= 400) {
    return {
      status: "FAILED",
      reason: "HTTP_CLIENT_ERROR",
      rawStatus: String(httpStatus),
    };
  }
  return {
    status: "PENDING",
    reason: "MALFORMED_PROVIDER_RESPONSE",
    rawStatus: String(httpStatus || ""),
  };
}

/** Documented ClickPesa collection application webhook events. */
export const CLICKPESA_COLLECTION_WEBHOOK_EVENTS = Object.freeze([
  "PAYMENT RECEIVED",
  "PAYMENT FAILED",
]);

export function isAllowedClickpesaCollectionWebhookEvent(event) {
  const name = String(event || "").trim();
  return CLICKPESA_COLLECTION_WEBHOOK_EVENTS.includes(name);
}

export function sanitizeClickpesaWebhookPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }
  const event = String(body.event || "").trim();
  if (!isAllowedClickpesaCollectionWebhookEvent(event)) {
    return { ok: false, reason: "UNSUPPORTED_WEBHOOK_EVENT" };
  }
  const data = body.data && typeof body.data === "object" ? body.data : null;
  if (!data) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }
  const merchantRef = String(data.orderReference || "").trim();
  if (!merchantRef) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
  }
  const mapped = mapClickpesaStatus(data.status);
  const amountRaw = data.collectedAmount;
  const amount =
    amountRaw == null || amountRaw === ""
      ? null
      : Number(amountRaw);
  return {
    ok: true,
    reason: null,
    event,
    merchantRef,
    providerRef: String(data.paymentReference || data.id || "").trim(),
    status: mapped.status,
    rawStatus: mapped.rawStatus || data.status,
    amount: Number.isFinite(amount) ? amount : null,
    currency: String(data.collectedCurrency || "").trim().toUpperCase(),
  };
}
