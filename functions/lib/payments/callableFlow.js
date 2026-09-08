import { PROVIDER_UNAVAILABLE } from "./constants.js";
import {
  decideCreateTenantPayment,
  sanitizeCreatePaymentResponse,
} from "./checkout.js";
import { resolveServerCheckoutMsisdn } from "./checkoutMsisdn.js";
import { createPaymentOrderReference } from "./merchant.js";
import {
  applyCheckoutProviderResult,
  buildPendingPaymentRecord,
} from "./paymentRecord.js";
import { logSafePaymentServerEvent } from "./paymentObservability.js";
import { isProviderReady } from "./providers/registry.js";
import { decideRefreshPaymentStatus, processProviderStatusUpdate } from "./reconciliation.js";
import { decideWebhookProcessing } from "./webhook.js";

function failedCheckoutStatus(checkout) {
  const status = String(checkout?.status || "").trim().toUpperCase();
  if (status === "UNAVAILABLE") {
    return "FAILED";
  }
  if (status === "SUCCESS" || status === "PENDING" || status === "PROCESSING") {
    return status;
  }
  if (status) {
    return status;
  }
  return "FAILED";
}

/**
 * Create a tenant payment with persist-before-initiate and server MSISDN.
 *
 * @param {object} options
 * @param {Function} [options.persistPendingPayment] async (record) => void
 *   Must successfully persist the PENDING payment before any provider HTTP.
 */
export async function executeCreateTenantPayment({
  settings = {},
  tenantId = "",
  clientInput = {},
  recentPending = null,
  adapter = null,
  now = new Date(),
  tenantProfile = null,
  persistPendingPayment = null,
} = {}) {
  const decision = decideCreateTenantPayment({
    settings,
    tenantId,
    clientInput,
    recentPending,
    now,
    adapter,
    merchantRefFactory: createPaymentOrderReference,
  });

  if (!decision.createPayment) {
    logSafePaymentServerEvent("create_tenant_payment", {
      action: decision.action || "reject",
      status: decision.status || PROVIDER_UNAVAILABLE.status,
      reason: decision.reason || "",
      httpAttempted: false,
      persist: false,
    });
    return {
      ...decision,
      persist: false,
      persistUpdate: false,
      record: null,
      httpAttempted: false,
    };
  }

  if (!isProviderReady(settings, adapter)) {
    return finalizeCreateResult({
      action: "reject",
      createPayment: false,
      persist: false,
      persistUpdate: false,
      record: null,
      httpAttempted: false,
      ...PROVIDER_UNAVAILABLE,
      amount: decision.amount,
      currency: decision.currency,
      plan: decision.plan,
      periodDays: decision.periodDays,
      method: decision.method,
      provider: "none",
    });
  }

  const msisdn = resolveServerCheckoutMsisdn({
    tenantProfile,
    clientInput,
  });
  if (!msisdn.ok) {
    logSafePaymentServerEvent("create_tenant_payment", {
      action: "reject",
      status: "FAILED",
      reason: msisdn.reason,
      httpAttempted: false,
      persist: false,
    });
    return {
      action: "reject",
      createPayment: false,
      persist: false,
      persistUpdate: false,
      record: null,
      httpAttempted: false,
      status: "FAILED",
      reason: msisdn.reason,
      amount: decision.amount,
      currency: decision.currency,
      plan: decision.plan,
      periodDays: decision.periodDays,
      method: decision.method,
      provider: adapter?.name || decision.provider,
    };
  }

  const record = buildPendingPaymentRecord({
    tenantId,
    settings,
    providerName: adapter.name,
    method: decision.method,
    now,
    orderReference: decision.merchantRef,
    clientInput,
  });

  if (typeof persistPendingPayment !== "function") {
    return finalizeCreateResult({
      action: "reject",
      createPayment: false,
      persist: false,
      persistUpdate: false,
      record: null,
      httpAttempted: false,
      status: "FAILED",
      reason: "PAYMENT_PERSIST_REQUIRED",
      amount: record.amount,
      currency: record.currency,
      plan: record.plan,
      periodDays: record.periodDays,
      method: record.method,
      provider: adapter.name,
    });
  }

  try {
    await persistPendingPayment(record);
  } catch {
    logSafePaymentServerEvent("create_tenant_payment", {
      action: "reject",
      status: "FAILED",
      reason: "PAYMENT_PERSIST_FAILED",
      paymentId: record.paymentId,
      orderReference: record.orderReference,
      httpAttempted: false,
      persist: false,
    });
    return {
      action: "reject",
      createPayment: false,
      persist: false,
      persistUpdate: false,
      record: null,
      httpAttempted: false,
      status: "FAILED",
      reason: "PAYMENT_PERSIST_FAILED",
      amount: record.amount,
      currency: record.currency,
      plan: record.plan,
      periodDays: record.periodDays,
      method: record.method,
      provider: adapter.name,
      paymentId: record.paymentId,
      merchantRef: record.merchantRef,
      orderReference: record.orderReference,
    };
  }

  const checkout = await adapter.createCheckout({
    amount: record.amount,
    currency: record.currency,
    orderReference: record.orderReference,
    paymentId: record.paymentId,
    phoneNumber: msisdn.msisdn,
  });
  const httpAttempted = true;

  let merged = applyCheckoutProviderResult(record, checkout);
  if (String(checkout?.status || "") === "UNAVAILABLE") {
    merged = {
      ...merged,
      status: "FAILED",
      rawStatus: String(checkout.rawStatus || ""),
      updatedAt: now,
    };
    return finalizeCreateResult({
      action: "reject",
      createPayment: true,
      persist: true,
      persistUpdate: true,
      record: merged,
      httpAttempted,
      status: merged.status,
      reason: checkout.reason || PROVIDER_UNAVAILABLE.reason,
      paymentId: merged.paymentId,
      merchantRef: merged.merchantRef,
      orderReference: merged.orderReference,
      amount: merged.amount,
      currency: merged.currency,
      plan: merged.plan,
      periodDays: merged.periodDays,
      method: merged.method,
      provider: adapter.name,
      subscription: null,
    });
  }

  let activation = null;
  const checkoutStatus = String(checkout?.status || "").trim().toUpperCase();
  if (checkoutStatus === "SUCCESS") {
    // Activate from the PENDING persisted record + provider result. Do not
    // pre-mark the payment SUCCESS or reconciliation treats it as a duplicate.
    activation = processProviderStatusUpdate({
      existingPayment: record,
      incomingStatus: "SUCCESS",
      incomingProviderRef: String(checkout.providerRef || "").trim(),
      settings,
      now,
    });
    merged = {
      ...merged,
      ...activation.paymentPatch,
      providerRef:
        String(checkout.providerRef || activation.paymentPatch?.providerRef || "").trim(),
      updatedAt: now,
    };
  } else if (checkoutStatus && checkoutStatus !== "PENDING" && checkoutStatus !== "PROCESSING") {
    merged = {
      ...merged,
      status: failedCheckoutStatus(checkout),
      updatedAt: now,
    };
  }

  return finalizeCreateResult({
    action: "create",
    createPayment: true,
    persist: true,
    persistUpdate: true,
    record: merged,
    httpAttempted,
    status: merged.status,
    reason: checkout.reason || activation?.reason || null,
    paymentId: merged.paymentId,
    merchantRef: merged.merchantRef,
    orderReference: merged.orderReference,
    amount: merged.amount,
    currency: merged.currency,
    plan: merged.plan,
    periodDays: merged.periodDays,
    method: merged.method,
    provider: merged.provider,
    subscription: activation?.subscription || null,
  });
}

function finalizeCreateResult(result) {
  logSafePaymentServerEvent("create_tenant_payment", {
    action: result.action || "create",
    status: result.status || "",
    reason: result.reason || "",
    provider: result.provider || "",
    paymentId: result.paymentId || result.record?.paymentId || "",
    orderReference: result.orderReference || result.record?.orderReference || "",
    httpAttempted: Boolean(result.httpAttempted),
    persist: Boolean(result.persist),
    activate: Boolean(result.subscription?.status === "ACTIVE"),
  });
  return result;
}

export function executeWebhookProcessing({
  settings = {},
  adapter = null,
  httpMethod = "POST",
  verification = { ok: false },
  existingPayment = null,
  subscription = null,
  now = new Date(),
} = {}) {
  const decision = decideWebhookProcessing({
    settings,
    adapter,
    httpMethod,
    verification,
    existingPayment,
    subscription,
    incomingStatus: verification.status,
    incomingProviderRef: verification.providerRef,
    now,
  });
  const result = {
    ...decision,
    persist: Boolean(decision.write && existingPayment),
    tenantId: existingPayment?.tenantId || "",
    paymentId: existingPayment?.paymentId || existingPayment?.id || "",
  };
  logSafePaymentServerEvent("payment_webhook", {
    action: result.action || "reject",
    reason: result.reason || "",
    status: verification?.status || result.paymentPatch?.status || "",
    httpStatus: result.httpStatus || 0,
    paymentId: result.paymentId || "",
    write: Boolean(result.write),
    activate: Boolean(result.activate),
    persist: Boolean(result.persist),
  });
  return result;
}

export function executeRefreshPaymentStatus({
  settings = {},
  adapter = null,
  callerUid = "",
  payment = null,
  providerResult = null,
  subscription = null,
  now = new Date(),
} = {}) {
  const decision = decideRefreshPaymentStatus({
    settings,
    adapter,
    callerUid,
    payment,
    providerResult,
    subscription,
    now,
  });
  return {
    ...decision,
    persist: Boolean(
      (decision.action === "activate" || decision.action === "update") &&
        decision.writePayment
    ),
  };
}

export function publicCreatePaymentResponse(result = {}) {
  return sanitizeCreatePaymentResponse(result);
}
