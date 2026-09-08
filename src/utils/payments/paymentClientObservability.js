/**
 * Client-side payment observability. Never log secrets, Authorization,
 * checksums, MSISDN/phone, or full payment payloads.
 */

const FORBIDDEN =
  /CLICKPESA_|Authorization|Bearer|checksum|api[_-]?key|api[_-]?secret|phone|msisdn|whatsapp|password|token/i;

const ALLOWED_KEYS = new Set([
  "event",
  "reason",
  "status",
  "method",
  "httpStatus",
  "action",
]);

export function buildSafePaymentClientLog(event, fields = {}) {
  const out = {
    source: "puju.payments.client",
    event: String(event || "unknown"),
  };
  for (const [key, value] of Object.entries(fields || {})) {
    if (!ALLOWED_KEYS.has(key) || key === "event") {
      continue;
    }
    const text = String(value ?? "");
    if (FORBIDDEN.test(key) || FORBIDDEN.test(text)) {
      continue;
    }
    out[key] = text.slice(0, 120);
  }
  return out;
}

export function logSafePaymentClientEvent(event, fields = {}) {
  const payload = buildSafePaymentClientLog(event, fields);
  console.info(JSON.stringify(payload));
  return payload;
}
