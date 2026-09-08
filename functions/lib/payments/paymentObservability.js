/**
 * Server payment observability. Structured logs only — never credentials,
 * Authorization headers, checksum keys, MSISDN/phone, or raw provider bodies.
 */

const FORBIDDEN =
  /CLICKPESA_|Authorization|Bearer|checksum|api[_-]?key|api[_-]?secret|phone|msisdn|whatsapp|password|rawBody|headers/i;

const ALLOWED_KEYS = new Set([
  "event",
  "action",
  "reason",
  "status",
  "httpStatus",
  "provider",
  "paymentId",
  "orderReference",
  "httpAttempted",
  "persist",
  "activate",
  "write",
]);

export function buildSafePaymentServerLog(event, fields = {}) {
  const out = {
    source: "puju.payments.server",
    event: String(event || "unknown"),
  };
  for (const [key, value] of Object.entries(fields || {})) {
    if (!ALLOWED_KEYS.has(key) || key === "event") {
      continue;
    }
    if (typeof value === "boolean" || typeof value === "number") {
      out[key] = value;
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

export function logSafePaymentServerEvent(event, fields = {}) {
  const payload = buildSafePaymentServerLog(event, fields);
  console.info(JSON.stringify(payload));
  return payload;
}
