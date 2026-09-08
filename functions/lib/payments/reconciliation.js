import { paymentAlreadyApplied, applyRefundToSubscription, applyReversedToSubscription } from "./subscription.js";
import { activateSuccessfulPayment } from "./activation.js";
import { normalizePaymentStatus, normalizeProviderResult } from "./status.js";
import { PROVIDER_UNAVAILABLE } from "./constants.js";
import { getPaymentProvider, isProviderReady } from "./providers/registry.js";

export function shouldIgnoreDuplicateProviderEvent({
  existingPayment = null,
  providerRef = "",
  incomingStatus = "",
} = {}) {
  if (!existingPayment) {
    return false;
  }
  if (
    existingPayment.status === "SUCCESS" &&
    incomingStatus === "SUCCESS" &&
    String(existingPayment.providerRef || "") === String(providerRef || "")
  ) {
    return true;
  }
  return false;
}

export function shouldSkipSubscriptionExtension({ subscription, payment }) {
  return paymentAlreadyApplied(subscription, payment);
}

export function isTerminalRefundPaymentStatus(status) {
  const value = String(status || "").trim().toUpperCase();
  return value === "REFUNDED" || value === "REVERSED";
}

export function processProviderStatusUpdate({
  existingPayment = null,
  incomingStatus = "",
  incomingProviderRef = "",
  subscription = null,
  settings = {},
  now = new Date(),
} = {}) {
  const normalized = normalizePaymentStatus(incomingStatus);
  const providerRef = String(incomingProviderRef || "").trim();
  const existingStatus = String(existingPayment?.status || "").trim().toUpperCase();

  if (
    shouldIgnoreDuplicateProviderEvent({
      existingPayment,
      providerRef,
      incomingStatus: normalized.status,
    })
  ) {
    return {
      writePayment: false,
      activate: false,
      reason: "duplicate_event",
    };
  }

  // Once REFUNDED or REVERSED, never rewrite the payment back to SUCCESS
  // (or any other status). Entitlement must stay revoked.
  if (isTerminalRefundPaymentStatus(existingStatus)) {
    if (normalized.status === existingStatus) {
      return {
        writePayment: false,
        activate: false,
        reason: "duplicate_event",
      };
    }
    return {
      writePayment: false,
      activate: false,
      reason: "terminal_refund_state",
    };
  }

  if (
    existingPayment?.appliedToSubscription === true &&
    normalized.status === "SUCCESS"
  ) {
    return {
      writePayment: false,
      activate: false,
      reason: "already_applied",
    };
  }

  if (normalized.status === "REFUNDED" || normalized.status === "REVERSED") {
    const revoked =
      normalized.status === "REVERSED"
        ? applyReversedToSubscription({ subscription, now })
        : applyRefundToSubscription({ subscription, now });
    return {
      writePayment: true,
      activate: false,
      revoke: revoked.applied,
      reason: `${normalized.status.toLowerCase()}_does_not_activate`,
      subscription: revoked.subscription || subscription,
      paymentPatch: {
        status: normalized.status,
        rawStatus: normalized.rawStatus,
        providerRef: providerRef || existingPayment?.providerRef || "",
        appliedToSubscription: false,
      },
    };
  }

  if (normalized.status !== "SUCCESS") {
    return {
      writePayment: true,
      activate: false,
      reason: `${normalized.status.toLowerCase()}_does_not_activate`,
      paymentPatch: {
        status: normalized.status,
        rawStatus: normalized.rawStatus,
        providerRef: providerRef || existingPayment?.providerRef || "",
      },
    };
  }

  const payment = {
    ...existingPayment,
    status: "SUCCESS",
    providerRef: providerRef || existingPayment?.providerRef || "",
  };
  if (shouldSkipSubscriptionExtension({ subscription, payment })) {
    return {
      writePayment: true,
      activate: false,
      reason: "already_applied",
      paymentPatch: {
        status: "SUCCESS",
        rawStatus: normalized.rawStatus,
        providerRef: payment.providerRef,
        appliedToSubscription: true,
      },
    };
  }

  const activation = activateSuccessfulPayment({
    payment,
    existingSubscription: subscription,
    settings,
    now,
  });

  return {
    writePayment: true,
    activate: activation.applied,
    reason: activation.reason,
    subscription: activation.subscription,
    paymentPatch: {
      status: "SUCCESS",
      rawStatus: normalized.rawStatus,
      providerRef: payment.providerRef,
      periodStart: activation.periodStart,
      periodEnd: activation.periodEnd,
      appliedToSubscription: activation.applied,
    },
  };
}

export function decideRefreshPaymentStatus({
  settings = {},
  callerUid = "",
  payment = null,
  providerResult = null,
  subscription = null,
  adapter = null,
  now = new Date(),
} = {}) {
  if (!payment || String(payment.tenantId || "") !== String(callerUid || "")) {
    return {
      action: "deny",
      reason: "not_found",
      ...PROVIDER_UNAVAILABLE,
    };
  }

  const provider = adapter || getPaymentProvider(settings.provider);
  if (!isProviderReady(settings, provider)) {
    return {
      action: "unavailable",
      paymentId: payment.paymentId || payment.id || "",
      ...PROVIDER_UNAVAILABLE,
    };
  }

  const normalized = normalizeProviderResult(providerResult);
  if (normalized.status === "UNAVAILABLE") {
    return {
      action: "unavailable",
      paymentId: payment.paymentId || payment.id || "",
      ...PROVIDER_UNAVAILABLE,
    };
  }

  const update = processProviderStatusUpdate({
    existingPayment: payment,
    incomingStatus: normalized.status,
    incomingProviderRef: normalized.providerRef,
    subscription,
    settings,
    now,
  });

  return {
    action: update.activate ? "activate" : "update",
    paymentId: payment.paymentId || payment.id || "",
    status: update.paymentPatch?.status || payment.status,
    ...update,
  };
}
