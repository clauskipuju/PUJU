import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase";
import { logFirebaseError } from "../firebaseError";
import { PROVIDER_UNAVAILABLE } from "../../../functions/lib/payments/constants.js";

function callableError(error, fallback) {
  logFirebaseError("payments.callable", error);
  const code = String(error?.code || "");
  if (code.includes("unauthenticated")) {
    return "Sign in required.";
  }
  if (code.includes("not-found")) {
    return "Listing was not found.";
  }
  if (code.includes("permission-denied")) {
    return "This action is not allowed.";
  }
  if (code.includes("invalid-argument")) {
    return error?.message || "Invalid request.";
  }
  return error?.message || fallback;
}

async function callPaymentFunction(name, payload) {
  const fn = httpsCallable(functions, name);
  const result = await fn(payload);
  return result.data;
}

export async function revealListingContact({ houseId }) {
  try {
    return {
      ok: true,
      data: await callPaymentFunction("revealListingContact", { houseId }),
    };
  } catch (error) {
    return {
      ok: false,
      error: callableError(error, "Could not load contact details."),
    };
  }
}

export async function createTenantPayment(payload = {}) {
  try {
    return {
      ok: true,
      data: await callPaymentFunction("createTenantPayment", payload),
    };
  } catch (error) {
    return {
      ok: false,
      error: callableError(error, PROVIDER_UNAVAILABLE.reason),
    };
  }
}

export async function refreshPaymentStatus(payload = {}) {
  try {
    return {
      ok: true,
      data: await callPaymentFunction("refreshPaymentStatus", payload),
    };
  } catch (error) {
    return {
      ok: false,
      error: callableError(error, PROVIDER_UNAVAILABLE.reason),
    };
  }
}

export async function callAdminUpdatePaymentSettings(payload) {
  try {
    return {
      ok: true,
      data: await callPaymentFunction("adminUpdatePaymentSettings", payload),
    };
  } catch (error) {
    return {
      ok: false,
      error: callableError(error, "Could not update payment settings."),
    };
  }
}

export async function callAdminRefundPayment(payload) {
  try {
    return {
      ok: true,
      data: await callPaymentFunction("adminRefundPayment", payload),
    };
  } catch (error) {
    return {
      ok: false,
      error: callableError(error, "Could not mark this payment as refunded."),
    };
  }
}

export async function callAdminExtendSubscription(payload) {
  try {
    return {
      ok: true,
      data: await callPaymentFunction("adminExtendSubscription", payload),
    };
  } catch (error) {
    return {
      ok: false,
      error: callableError(error, "Could not extend this subscription."),
    };
  }
}
