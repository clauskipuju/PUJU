import { TENANT_MONTHLY_PLAN } from "./constants.js";
import { createPaymentOrderReference } from "./merchant.js";
import { normalizePaymentMethod } from "./methods.js";
import { resolveChargeAmount } from "./settings.js";

export function buildPendingPaymentRecord({
  tenantId = "",
  settings = {},
  providerName = "none",
  method = "unknown",
  now = new Date(),
  orderReference = "",
  clientInput = {},
} = {}) {
  void clientInput;
  const charge = resolveChargeAmount(settings);
  const ref = String(orderReference || createPaymentOrderReference({ now })).trim();
  const uid = String(tenantId || "").trim();
  return {
    paymentId: ref,
    tenantId: uid,
    userId: uid,
    listingId: "",
    provider: String(providerName || "none").trim() || "none",
    orderReference: ref,
    merchantRef: ref,
    providerRef: "",
    status: "PENDING",
    amount: charge.amount,
    currency: charge.currency,
    periodDays: charge.periodDays,
    plan: charge.plan || TENANT_MONTHLY_PLAN,
    method: normalizePaymentMethod(method),
    appliedToSubscription: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function applyCheckoutProviderResult(record = {}, providerResult = {}) {
  const status = String(providerResult.status || record.status || "PENDING").trim();
  if (status === "UNAVAILABLE") {
    return record;
  }
  return {
    ...record,
    status: status || "PENDING",
    providerRef: String(providerResult.providerRef || record.providerRef || "").trim(),
    rawStatus: String(providerResult.rawStatus || "").trim(),
    updatedAt: record.updatedAt,
  };
}
