import { sanitizeAdminText } from "../policy.js";
import { computeNewExpiresAt } from "./subscription.js";
import {
  DEFAULT_PERIOD_DAYS,
  PHASE1_PROVIDER,
  REFUND_KINDS,
  TENANT_MONTHLY_PLAN,
} from "./constants.js";

export const ADMIN_GRANT_ACTION = "ADMIN_GRANT";
export const SUPPORT_EXTENSION_ACTION = "SUPPORT_EXTENSION";
const REASON_MAX = 240;

export function validateAdminRefundInput({ paymentId, reason } = {}) {
  const id = String(paymentId || "").trim();
  const cleanedReason = sanitizeAdminText(reason, REASON_MAX);
  if (!id) {
    return { ok: false, reason: "payment_required" };
  }
  if (!cleanedReason) {
    return { ok: false, reason: "reason_required" };
  }
  return { ok: true, paymentId: id, reason: cleanedReason };
}

export function resolveAdminRefundKind({
  provider = PHASE1_PROVIDER,
  providerRefundConfirmed = false,
} = {}) {
  if (String(provider || PHASE1_PROVIDER).toLowerCase() === PHASE1_PROVIDER) {
    return REFUND_KINDS.MANUAL_SUPPORT_ACTION;
  }
  if (providerRefundConfirmed === true) {
    return REFUND_KINDS.PROVIDER_REFUND;
  }
  return REFUND_KINDS.MANUAL_SUPPORT_ACTION;
}

export function canMarkPaymentRefunded(payment) {
  if (!payment) {
    return { ok: false, reason: "payment_not_found" };
  }
  if (payment.status === "REFUNDED") {
    return { ok: false, reason: "already_refunded" };
  }
  if (payment.status !== "SUCCESS") {
    return { ok: false, reason: "not_success" };
  }
  return { ok: true, reason: null };
}

export function validateAdminExtensionInput({
  tenantId,
  periodDays,
  reason,
} = {}) {
  const uid = String(tenantId || "").trim();
  const days = Number(periodDays);
  const cleanedReason = sanitizeAdminText(reason, REASON_MAX);
  if (!uid) {
    return { ok: false, reason: "tenant_required" };
  }
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    return { ok: false, reason: "invalid_period_days" };
  }
  if (!cleanedReason) {
    return { ok: false, reason: "reason_required" };
  }
  return { ok: true, tenantId: uid, periodDays: days, reason: cleanedReason };
}

export function applyAdminSubscriptionExtension({
  subscription = null,
  tenantId,
  periodDays = DEFAULT_PERIOD_DAYS,
  adminUid,
  reason,
  now = new Date(),
} = {}) {
  const previousExpiresAt = subscription?.expiresAt || null;
  const expiresAt = computeNewExpiresAt({
    now,
    currentExpiresAt: previousExpiresAt,
    currentStatus: subscription?.status,
    periodDays,
  });
  const startedAt =
    subscription?.status === "ACTIVE" && subscription?.startedAt
      ? subscription.startedAt
      : now;

  return {
    previousExpiresAt,
    newExpiresAt: expiresAt,
    actionType: SUPPORT_EXTENSION_ACTION,
    subscription: {
      tenantId: tenantId || subscription?.tenantId || "",
      plan: subscription?.plan || TENANT_MONTHLY_PLAN,
      price: Number(subscription?.price || 0),
      currency: subscription?.currency || "TZS",
      status: "ACTIVE",
      startedAt,
      expiresAt,
      graceExpiresAt: subscription?.graceExpiresAt || null,
      paymentId: subscription?.paymentId || "",
      lastProviderRef: subscription?.lastProviderRef || "",
      provider: subscription?.provider || PHASE1_PROVIDER,
      periodDays,
      renewalCount: Number(subscription?.renewalCount || 0),
      updatedAt: now,
      updatedBy: adminUid,
      lastActionType: SUPPORT_EXTENSION_ACTION,
      lastActionReason: reason,
      previousExpiresAt,
    },
  };
}
