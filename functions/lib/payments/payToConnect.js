import { evaluateProtectedContactAccess, isListingPublisherRole } from "./contactAccess.js";
import { activateSuccessfulPayment } from "./activation.js";
import {
  assertLockedResponseHasNoContact,
  evaluateListingContactAccess,
} from "./reveal.js";
import { normalizeProviderResult } from "./status.js";
import { applyRefundToSubscription, applyReversedToSubscription } from "./subscription.js";

export function verifyPayToConnectPayment({
  providerResult = null,
  clientInput = {},
} = {}) {
  void clientInput;
  return normalizeProviderResult(providerResult);
}

export function applyPayToConnectEntitlement({
  verifiedPayment = {},
  existingSubscription = null,
  settings = {},
  now = new Date(),
  userId = "",
} = {}) {
  const status = String(verifiedPayment.status || "").trim();
  if (status === "REFUNDED" || status === "REVERSED") {
    const revoked =
      status === "REVERSED"
        ? applyReversedToSubscription({
            subscription: existingSubscription,
            now,
          })
        : applyRefundToSubscription({
            subscription: existingSubscription,
            now,
          });
    return {
      applied: false,
      reason:
        status === "REVERSED"
          ? "reversed_does_not_activate"
          : "refunded_does_not_activate",
      subscription: revoked.subscription,
      periodStart: null,
      periodEnd: null,
      paymentUpdate: null,
    };
  }

  return activateSuccessfulPayment({
    payment: {
      status,
      paymentId: String(verifiedPayment.paymentId || "").trim(),
      providerRef: String(verifiedPayment.providerRef || "").trim(),
      tenantId: userId,
      provider: verifiedPayment.provider || "mock-test",
    },
    existingSubscription,
    settings,
    now,
    tenantId: userId,
  });
}

export function evaluatePayToConnectChat({
  caller = null,
  house = null,
  clientInput = {},
  nowMs = Date.now(),
} = {}) {
  const access = evaluateProtectedContactAccess({
    caller,
    house,
    listingId: house?.id || "",
    clientInput,
    nowMs,
  });

  if (!isListingPublisherRole(caller?.role)) {
    return {
      allowed: Boolean(String(caller?.uid || "").trim()),
      reason: "tenant_existing_chat",
    };
  }

  return {
    allowed: access.allowed,
    reason: access.reason,
  };
}

export function evaluatePayToConnectUnlock({
  settings,
  house = null,
  listingContact = null,
  caller = null,
  clientInput = {},
  nowMs = Date.now(),
} = {}) {
  const access = evaluateProtectedContactAccess({
    caller,
    house,
    listingId: house?.id || "",
    clientInput,
    nowMs,
  });
  const reveal = evaluateListingContactAccess({
    settings,
    house,
    listingContact,
    caller,
    clientInput,
    nowMs,
  });
  const chat = evaluatePayToConnectChat({
    caller,
    house,
    clientInput,
    nowMs,
  });

  return {
    locked: reveal.locked,
    contactAllowed: access.allowed && reveal.locked === false,
    chatAllowed: chat.allowed,
    ...(reveal.locked
      ? {}
      : {
          phone: reveal.phone,
          whatsapp: reveal.whatsapp,
        }),
    reason: access.reason,
    leakFree: reveal.locked ? assertLockedResponseHasNoContact(reveal) : true,
  };
}

export async function runPayToConnectFlow({
  adapter,
  paymentId = "",
  settings = {},
  house = null,
  listingContact = null,
  caller = null,
  clientInput = {},
  existingSubscription = null,
  now = new Date(),
} = {}) {
  const serverPaymentId = String(paymentId || "").trim();
  const queried = await adapter.queryStatus({ paymentId: serverPaymentId });
  const verified = verifyPayToConnectPayment({
    providerResult: queried,
    clientInput,
  });

  const grant = applyPayToConnectEntitlement({
    verifiedPayment: {
      status: verified.status,
      paymentId: serverPaymentId,
      providerRef: verified.providerRef,
      provider: adapter?.name,
    },
    existingSubscription,
    settings,
    now,
    userId: String(caller?.uid || "").trim(),
  });

  const nextCaller = {
    uid: caller?.uid,
    role: caller?.role,
    isAdmin: caller?.isAdmin === true,
    subscription: grant.subscription || existingSubscription || null,
  };

  const unlock = evaluatePayToConnectUnlock({
    settings,
    house,
    listingContact,
    caller: nextCaller,
    clientInput,
    nowMs: now.getTime(),
  });

  return {
    verified,
    grant,
    unlock,
    caller: nextCaller,
  };
}
