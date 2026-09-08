import { applySuccessfulPayment, computePeriodBounds } from "./subscription.js";

export function activateSuccessfulPayment({
  payment = {},
  existingSubscription = null,
  settings = {},
  now = new Date(),
  tenantId = "",
} = {}) {
  const applied = applySuccessfulPayment({
    existingSubscription,
    payment,
    settings,
    now,
    tenantId: tenantId || payment.tenantId || "",
  });

  if (!applied.applied) {
    return {
      ...applied,
      periodStart: null,
      periodEnd: null,
      paymentUpdate: null,
    };
  }

  const bounds = computePeriodBounds({
    now,
    currentExpiresAt: existingSubscription?.expiresAt,
    currentStatus: existingSubscription?.status,
    periodDays: applied.subscription.periodDays,
  });

  return {
    ...applied,
    periodStart: bounds.periodStart,
    periodEnd: bounds.periodEnd,
    paymentUpdate: {
      status: "SUCCESS",
      periodStart: bounds.periodStart,
      periodEnd: bounds.periodEnd,
      appliedToSubscription: true,
      paymentId: payment.paymentId || "",
    },
  };
}
