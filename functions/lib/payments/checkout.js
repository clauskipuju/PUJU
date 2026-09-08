import {
  PENDING_PAYMENT_WINDOW_MS,
  PROVIDER_UNAVAILABLE,
  TENANT_MONTHLY_PLAN,
} from "./constants.js";
import { normalizePaymentMethod } from "./methods.js";
import { createPaymentOrderReference } from "./merchant.js";
import { getPaymentProvider, isProviderReady } from "./providers/registry.js";
import { resolveChargeAmount } from "./settings.js";
import { toMillis } from "./subscription.js";

export function sanitizeClientPaymentInput(data = {}) {
  return {
    method: normalizePaymentMethod(data.method),
    plan: TENANT_MONTHLY_PLAN,
  };
}

export function isReusablePendingPayment(
  existing,
  { tenantId, plan = TENANT_MONTHLY_PLAN, nowMs = Date.now() } = {}
) {
  if (!existing || existing.status !== "PENDING") {
    return false;
  }
  if (String(existing.tenantId || "") !== String(tenantId || "")) {
    return false;
  }
  if ((existing.plan || TENANT_MONTHLY_PLAN) !== plan) {
    return false;
  }
  const created = toMillis(existing.createdAt);
  return created > 0 && nowMs - created < PENDING_PAYMENT_WINDOW_MS;
}

export function decideCreateTenantPayment({
  settings = {},
  tenantId = "",
  clientInput = {},
  recentPending = null,
  now = new Date(),
  merchantRefFactory = createPaymentOrderReference,
  adapter = null,
} = {}) {
  const input = sanitizeClientPaymentInput(clientInput);
  const charge = resolveChargeAmount(settings, clientInput.amount);
  const provider = adapter || getPaymentProvider(settings.provider);
  const base = {
    amount: charge.amount,
    currency: charge.currency,
    plan: charge.plan,
    periodDays: charge.periodDays,
    method: input.method,
    provider: provider.name,
  };

  if (!isProviderReady(settings, provider)) {
    return {
      action: "reject",
      createPayment: false,
      ...PROVIDER_UNAVAILABLE,
      ...base,
      provider: "none",
    };
  }

  if (isReusablePendingPayment(recentPending, { tenantId, plan: charge.plan, nowMs: now.getTime() })) {
    return {
      action: "reuse",
      createPayment: false,
      status: "PENDING",
      reason: "EXISTING_PENDING_PAYMENT",
      paymentId: recentPending.paymentId || recentPending.id || "",
      merchantRef: recentPending.merchantRef || "",
      ...base,
    };
  }

  return {
    action: "create",
    createPayment: true,
    status: "PENDING",
    reason: null,
    merchantRef: merchantRefFactory({ tenantId, now }),
    ...base,
  };
}

export function sanitizeCreatePaymentResponse(decision = {}) {
  return {
    status: decision.status || PROVIDER_UNAVAILABLE.status,
    reason: decision.reason || PROVIDER_UNAVAILABLE.reason,
    amount: Number(decision.amount || 0),
    currency: decision.currency || "TZS",
    plan: decision.plan || TENANT_MONTHLY_PLAN,
    periodDays: Number(decision.periodDays || 0),
    method: decision.method || "unknown",
    paymentId: decision.paymentId || "",
    merchantRef: decision.merchantRef || "",
    orderReference: decision.orderReference || decision.merchantRef || "",
  };
}
