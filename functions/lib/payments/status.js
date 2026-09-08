import { PAYMENT_STATUSES } from "./constants.js";

const STATUS_ALIASES = {
  success: "SUCCESS",
  completed: "SUCCESS",
  paid: "SUCCESS",
  settled: "SUCCESS",
  pending: "PENDING",
  processing: "PROCESSING",
  initiated: "PENDING",
  queued: "PENDING",
  failed: "FAILED",
  failure: "FAILED",
  declined: "FAILED",
  error: "FAILED",
  cancelled: "CANCELLED",
  canceled: "CANCELLED",
  refunded: "REFUNDED",
  refund: "REFUNDED",
  reversed: "REVERSED",
  reversal: "REVERSED",
  expired: "EXPIRED",
  timeout: "EXPIRED",
};

export function sanitizeRawStatus(value) {
  return String(value || "")
    .trim()
    .slice(0, 64);
}

export function normalizePaymentStatus(rawStatus) {
  const raw = sanitizeRawStatus(rawStatus);
  if (PAYMENT_STATUSES.includes(raw)) {
    return { status: raw, rawStatus: raw, mapped: true };
  }
  const mapped = STATUS_ALIASES[raw.toLowerCase()];
  if (mapped) {
    return { status: mapped, rawStatus: raw, mapped: true };
  }
  return {
    status: "PENDING",
    rawStatus: raw,
    mapped: false,
    reason: "UNMAPPED_PROVIDER_STATUS",
  };
}

export function normalizeProviderResult(raw) {
  if (raw == null || typeof raw !== "object") {
    return {
      status: "PENDING",
      reason: "MALFORMED_PROVIDER_RESPONSE",
      rawStatus: "",
    };
  }
  if (raw.status === "UNAVAILABLE") {
    return {
      status: "UNAVAILABLE",
      reason: raw.reason || "PAYMENT_PROVIDER_NOT_CONFIGURED",
      rawStatus: sanitizeRawStatus(raw.rawStatus),
    };
  }
  const normalized = normalizePaymentStatus(raw.status || raw.rawStatus);
  return {
    status: normalized.status,
    reason: raw.reason || normalized.reason || null,
    rawStatus: normalized.rawStatus,
    providerRef: String(raw.providerRef || raw.reference || "").trim().slice(0, 128),
  };
}

export function providerTimeoutResult() {
  return {
    status: "PENDING",
    reason: "PROVIDER_TIMEOUT",
    rawStatus: "timeout",
  };
}
