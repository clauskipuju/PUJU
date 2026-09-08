import {
  createPaymentOrderReference,
  PAYMENT_ORDER_REFERENCE_MAX_LENGTH,
} from "../merchant.js";

export const CLICKPESA_DOCUMENTED_PRODUCTION_BASE =
  "https://api.clickpesa.com/third-parties";

export const CLICKPESA_GENERATE_TOKEN_PATH = "/generate-token";
export const CLICKPESA_INITIATE_USSD_PATH = "/payments/initiate-ussd-push-request";
export const CLICKPESA_PREVIEW_USSD_PATH = "/payments/preview-ussd-push-request";
export const CLICKPESA_QUERY_PAYMENT_PATH = "/payments/{orderReference}";
export const CLICKPESA_CHECKOUT_LINK_PATH = "/checkout-link/generate-checkout-url";

export const CLICKPESA_TOKEN_TTL_MS = 60 * 60 * 1000;
export const CLICKPESA_TOKEN_REFRESH_MARGIN_MS = 60 * 1000;
export const CLICKPESA_ORDER_REFERENCE_MAX_LENGTH = PAYMENT_ORDER_REFERENCE_MAX_LENGTH;

export function clickpesaUrl(path) {
  return `${CLICKPESA_DOCUMENTED_PRODUCTION_BASE}${path}`;
}

export function sanitizeClickpesaOrderReference(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, CLICKPESA_ORDER_REFERENCE_MAX_LENGTH);
}

export function createClickpesaOrderReference(input = {}) {
  return createPaymentOrderReference(input);
}

export function buildClickpesaQueryPaymentUrl(orderReference) {
  const ref = String(orderReference || "").trim();
  if (!ref) {
    return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE", url: null };
  }
  return {
    ok: true,
    reason: null,
    url: clickpesaUrl(`/payments/${encodeURIComponent(ref)}`),
  };
}

export function buildClickpesaGenerateTokenHeaders({ clientId, apiKey } = {}) {
  const id = String(clientId || "").trim();
  const key = String(apiKey || "").trim();
  if (!id || !key) {
    return { ok: false, reason: "INVALID_CREDENTIALS", headers: null };
  }
  return {
    ok: true,
    reason: null,
    headers: {
      "client-id": id,
      "api-key": key,
    },
  };
}

export function buildClickpesaAuthorizedHeaders(token) {
  const value = String(token || "").trim();
  if (!value.startsWith("Bearer ")) {
    return { ok: false, reason: "INVALID_CREDENTIALS", headers: null };
  }
  return {
    ok: true,
    reason: null,
    headers: {
      Authorization: value,
    },
  };
}
