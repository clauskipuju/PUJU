import { TENANT_MONTHLY_PLAN } from "./constants.js";
import { sanitizeClientPaymentInput } from "./checkout.js";

export function requireHouseId(value) {
  const houseId = String(value || "").trim();
  if (!houseId || houseId.length > 128) {
    return { ok: false, reason: "houseId_required" };
  }
  return { ok: true, houseId };
}

export function requireTenantPaymentInput(data = {}) {
  const input = sanitizeClientPaymentInput(data);
  return {
    ok: true,
    method: input.method,
    plan: TENANT_MONTHLY_PLAN,
  };
}

export function requirePaymentId(value) {
  const paymentId = String(value || "").trim();
  if (!paymentId || paymentId.length > 128) {
    return { ok: false, reason: "payment_required" };
  }
  return { ok: true, paymentId };
}
