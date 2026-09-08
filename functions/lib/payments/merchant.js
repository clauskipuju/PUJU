import { randomBytes } from "node:crypto";

export const PAYMENT_ORDER_REFERENCE_MAX_LENGTH = 20;

export function createMerchantRef({
  tenantId = "",
  now = new Date(),
  entropy = "",
} = {}) {
  const safeTenant = String(tenantId || "tenant")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 12) || "tenant";
  const stamp = Number(now instanceof Date ? now.getTime() : Date.now()).toString(36);
  const rand = String(entropy || randomBytes(6).toString("hex"));
  return `puju_${safeTenant}_${stamp}_${rand}`;
}

export function createPaymentOrderReference({ now = new Date(), entropy = "" } = {}) {
  const stamp = Number(now instanceof Date ? now.getTime() : Date.now()).toString(36);
  const rand = String(entropy || randomBytes(4).toString("hex"));
  return `puju${stamp}${rand}`.replace(/[^a-zA-Z0-9]/g, "").slice(
    0,
    PAYMENT_ORDER_REFERENCE_MAX_LENGTH
  );
}
