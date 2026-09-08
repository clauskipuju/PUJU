import { displaySubscriptionStatus } from "../../../functions/lib/payments/subscription.js";

export function resolveTenantSubscriptionCopy({
  enforcementEnabled = false,
  subscription = null,
  nowMs = Date.now(),
} = {}) {
  const status = displaySubscriptionStatus(subscription, nowMs);

  if (!enforcementEnabled) {
    return {
      messageKey: "pay.contactFree",
      headlineKey: status === "ACTIVE" ? "pay.subscriptionActive" : "pay.statusFree",
      status,
      showExpires: status === "ACTIVE",
      expired: false,
    };
  }

  if (status === "ACTIVE") {
    return {
      messageKey: "pay.subscriptionActive",
      headlineKey: "pay.subscriptionActive",
      status,
      showExpires: true,
      expired: false,
    };
  }

  if (status === "EXPIRED" || status === "REFUNDED") {
    return {
      messageKey: "pay.renewUnlock",
      headlineKey: "pay.subscriptionExpired",
      status,
      showExpires: false,
      expired: true,
    };
  }

  return {
    messageKey: "pay.subscribeUnlock",
    headlineKey: "pay.subscribeUnlock",
    status,
    showExpires: false,
    expired: false,
  };
}

export function resolveLockedContactCopy({ expiresAt = null, nowMs = Date.now() } = {}) {
  const expiry = Number(expiresAt);
  if (Number.isFinite(expiry) && expiry > 0 && expiry <= nowMs) {
    return "pay.renewUnlock";
  }
  return "pay.subscribeUnlock";
}
