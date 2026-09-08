import {
  DEFAULT_PERIOD_DAYS,
  MS_PER_DAY,
  PHASE1_PROVIDER,
  TENANT_MONTHLY_PLAN,
} from "./constants.js";

export function toMillis(value) {
  if (!value) {
    return 0;
  }
  if (typeof value.toMillis === "function") {
    return value.toMillis();
  }
  if (typeof value.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 0 : value.getTime();
  }
  if (typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

export function isSubscriptionCurrentlyActive(subscription, nowMs) {
  if (!subscription || subscription.status !== "ACTIVE") {
    return false;
  }
  return toMillis(subscription.expiresAt) > nowMs;
}

export function computePeriodBounds({
  now,
  currentExpiresAt = null,
  currentStatus = "",
  periodDays = DEFAULT_PERIOD_DAYS,
} = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  const days = Number(periodDays);
  const safeDays = Number.isInteger(days) && days > 0 ? days : DEFAULT_PERIOD_DAYS;
  const currentMs = toMillis(currentExpiresAt);
  const stackFromMs =
    currentStatus === "ACTIVE" && currentMs > nowMs ? currentMs : nowMs;
  return {
    periodStart: new Date(stackFromMs),
    periodEnd: new Date(stackFromMs + safeDays * MS_PER_DAY),
  };
}

export function computeNewExpiresAt(input = {}) {
  return computePeriodBounds(input).periodEnd;
}

export function paymentAlreadyApplied(subscription, payment) {
  if (!subscription || !payment) {
    return false;
  }
  if (payment.paymentId && subscription.paymentId === payment.paymentId) {
    return true;
  }
  const providerRef = String(payment.providerRef || "").trim();
  return Boolean(providerRef && subscription.lastProviderRef === providerRef);
}

export function applySuccessfulPayment({
  existingSubscription = null,
  payment = {},
  settings = {},
  now = new Date(),
  tenantId = "",
} = {}) {
  if (payment.status !== "SUCCESS") {
    const reasons = {
      PENDING: "pending_does_not_activate",
      PROCESSING: "processing_does_not_activate",
      FAILED: "failed_does_not_activate",
      CANCELLED: "cancelled_does_not_activate",
      REFUNDED: "refunded_does_not_activate",
      REVERSED: "reversed_does_not_activate",
      EXPIRED: "expired_does_not_activate",
    };
    return {
      applied: false,
      reason: reasons[payment.status] || "not_success",
      subscription: existingSubscription,
    };
  }

  if (!String(payment.paymentId || "").trim()) {
    return {
      applied: false,
      reason: "invalid_payment_id",
      subscription: existingSubscription,
    };
  }

  if (paymentAlreadyApplied(existingSubscription, payment)) {
    return {
      applied: false,
      reason: "already_applied",
      subscription: existingSubscription,
    };
  }

  const periodDays = Number(settings.periodDays) || DEFAULT_PERIOD_DAYS;
  const bounds = computePeriodBounds({
    now,
    currentExpiresAt: existingSubscription?.expiresAt,
    currentStatus: existingSubscription?.status,
    periodDays,
  });
  const expiresAt = bounds.periodEnd;
  const startedAt =
    isSubscriptionCurrentlyActive(existingSubscription, now.getTime()) &&
    existingSubscription?.startedAt
      ? existingSubscription.startedAt
      : now;

  return {
    applied: true,
    reason: null,
    subscription: {
      tenantId: tenantId || existingSubscription?.tenantId || payment.tenantId || "",
      plan: TENANT_MONTHLY_PLAN,
      price: Number(settings.monthlyPrice) || Number(payment.amount) || 0,
      currency: settings.currency || payment.currency || "TZS",
      status: "ACTIVE",
      startedAt,
      expiresAt,
      graceExpiresAt: existingSubscription?.graceExpiresAt || null,
      paymentId: payment.paymentId || "",
      lastProviderRef: String(payment.providerRef || ""),
      provider: payment.provider || settings.provider || PHASE1_PROVIDER,
      periodDays,
      renewalCount:
        Number(existingSubscription?.renewalCount || 0) +
        (existingSubscription?.status === "ACTIVE" ? 1 : 0),
      updatedAt: now,
      updatedBy: "system",
    },
  };
}

export function applyRefundToSubscription({
  subscription = null,
  now = new Date(),
} = {}) {
  return revokeSubscriptionEntitlement({
    subscription,
    now,
    status: "REFUNDED",
  });
}

export function applyReversedToSubscription({
  subscription = null,
  now = new Date(),
} = {}) {
  return revokeSubscriptionEntitlement({
    subscription,
    now,
    status: "REVERSED",
  });
}

export function revokeSubscriptionEntitlement({
  subscription = null,
  now = new Date(),
  status = "REFUNDED",
} = {}) {
  if (!subscription) {
    return {
      applied: false,
      reason: "missing_subscription",
      subscription: null,
    };
  }

  return {
    applied: true,
    reason: null,
    subscription: {
      ...subscription,
      status,
      expiresAt: now,
      updatedAt: now,
      updatedBy: "system",
    },
  };
}

export function displaySubscriptionStatus(subscription, nowMs) {
  if (!subscription) {
    return "FREE";
  }
  if (subscription.status === "ACTIVE") {
    return toMillis(subscription.expiresAt) > nowMs ? "ACTIVE" : "EXPIRED";
  }
  if (subscription.status === "PENDING") {
    return "PENDING";
  }
  if (
    subscription.status === "EXPIRED" ||
    subscription.status === "REFUNDED" ||
    subscription.status === "REVERSED"
  ) {
    return subscription.status;
  }
  return subscription.status || "FREE";
}
