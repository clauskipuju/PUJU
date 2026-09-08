import { sanitizeClientPaymentInput } from "../../../functions/lib/payments/checkout.js";
import { createTenantPayment } from "./callables.js";
import { logSafePaymentClientEvent } from "./paymentClientObservability.js";

/**
 * Subscribe UI may start a checkout only when payments are accepting.
 * Live ClickPesa HTTP still requires the server live gate (credentials,
 * CLICKPESA_ALLOW_LIVE_API, provider, etc.) — this does not open that gate.
 */
export function canStartTenantCheckout({
  acceptingPayments = false,
  signedIn = false,
} = {}) {
  return acceptingPayments === true && signedIn === true;
}

/**
 * Client may only suggest a payment method. Amount, currency, period, IDs,
 * owner, listing, status, and entitlement remain server-controlled.
 */
export function buildTenantCheckoutClientInput(input = {}) {
  return sanitizeClientPaymentInput({
    method: input.method,
  });
}

export async function startTenantCheckout({
  method,
  acceptingPayments = false,
  signedIn = false,
  createPayment = createTenantPayment,
} = {}) {
  if (!canStartTenantCheckout({ acceptingPayments, signedIn })) {
    logSafePaymentClientEvent("tenant_checkout_blocked", {
      reason: acceptingPayments ? "sign_in_required" : "payments_not_accepting",
    });
    return {
      ok: false,
      blocked: true,
      error: acceptingPayments
        ? "Sign in required."
        : "PAYMENT_PROVIDER_NOT_CONFIGURED",
      data: null,
    };
  }

  const payload = buildTenantCheckoutClientInput({ method });
  logSafePaymentClientEvent("tenant_checkout_requested", {
    method: payload.method,
  });

  const result = await createPayment(payload);
  if (!result.ok) {
    logSafePaymentClientEvent("tenant_checkout_failed", {
      reason: "callable_error",
    });
    return result;
  }

  const status = String(result.data?.status || "").toUpperCase();
  logSafePaymentClientEvent("tenant_checkout_result", {
    status: status || "UNKNOWN",
    reason: String(result.data?.reason || "").slice(0, 80),
  });

  return result;
}
