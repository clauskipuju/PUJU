import { createHmac, timingSafeEqual } from "node:crypto";

function canonicalize(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  return Object.keys(value)
    .sort()
    .reduce((acc, key) => {
      acc[key] = canonicalize(value[key]);
      return acc;
    }, {});
}

export function stripClickpesaChecksumFields(payload = {}) {
  const copy = { ...payload };
  delete copy.checksum;
  delete copy.checksumMethod;
  return copy;
}

export function createClickpesaPayloadChecksum(checksumKey, payload) {
  const key = String(checksumKey || "");
  const canonicalPayload = canonicalize(payload);
  const payloadString = JSON.stringify(canonicalPayload);
  return createHmac("sha256", key).update(payloadString, "utf8").digest("hex");
}

export function validateClickpesaChecksum({
  checksumKey = "",
  payload = {},
  receivedChecksum = "",
} = {}) {
  const key = String(checksumKey || "").trim();
  const given = String(receivedChecksum || payload?.checksum || "").trim();
  if (!key) {
    return { ok: false, reason: "PAYMENT_PROVIDER_NOT_CONFIGURED" };
  }
  if (!given) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }
  const payloadForValidation = stripClickpesaChecksumFields(payload);
  const expected = createClickpesaPayloadChecksum(key, payloadForValidation);
  const expectedBuf = Buffer.from(expected, "utf8");
  const givenBuf = Buffer.from(given, "utf8");
  if (expectedBuf.length !== givenBuf.length || !timingSafeEqual(expectedBuf, givenBuf)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }
  return { ok: true, reason: null };
}
