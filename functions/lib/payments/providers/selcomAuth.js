import { createSign } from "node:crypto";

export const SELCOM_SANDBOX_HOST = "sandbox.selcom.business";
export const SELCOM_SANDBOX_BASE_URL = "https://sandbox.selcom.business";
export const SELCOM_PRODUCTION_HOST = "api.selcom.business";

export function formatSelcomTimestamp(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  return date.toISOString();
}

export function buildSelcomSigningString(timestamp, fields = {}, signedFieldNames = []) {
  const parts = [`timestamp=${timestamp}`];
  for (const name of signedFieldNames) {
    parts.push(`${name}=${fields[name] ?? ""}`);
  }
  return parts.join("&");
}

export function signSelcomDigest(signingString, privateKeyPem) {
  if (!privateKeyPem) {
    throw new Error("SELCOM_PRIVATE_KEY is required");
  }
  const sign = createSign("RSA-SHA256");
  sign.update(String(signingString), "utf8");
  sign.end();
  return sign.sign(privateKeyPem, "base64");
}

export function buildSelcomAuthHeaders({
  apiKey,
  privateKeyPem,
  fields = {},
  timestamp,
  now = new Date(),
} = {}) {
  const stamped = timestamp || formatSelcomTimestamp(now);
  const signedFieldNames = Object.keys(fields);
  const signingString = buildSelcomSigningString(stamped, fields, signedFieldNames);
  const digest = signSelcomDigest(signingString, privateKeyPem);
  return {
    "api-key": apiKey,
    timestamp: stamped,
    digest,
    "signed-fields": signedFieldNames.join(","),
    "content-type": "application/json",
    Accept: "application/json",
    signingString,
  };
}

export function resolveSelcomBaseUrl(env = {}) {
  const environment = String(env.SELCOM_ENVIRONMENT || "sandbox").trim().toLowerCase();
  if (environment === "production" || environment === "live" || environment === "prod") {
    return { ok: false, reason: "PRODUCTION_FORBIDDEN", baseUrl: "" };
  }

  const requested = String(env.SELCOM_BASE_URL || SELCOM_SANDBOX_BASE_URL).trim();
  let hostname = "";
  try {
    hostname = new URL(requested).hostname;
  } catch {
    return { ok: false, reason: "PRODUCTION_FORBIDDEN", baseUrl: "" };
  }

  if (hostname === SELCOM_PRODUCTION_HOST || hostname !== SELCOM_SANDBOX_HOST) {
    return { ok: false, reason: "PRODUCTION_FORBIDDEN", baseUrl: "" };
  }

  return { ok: true, reason: null, baseUrl: SELCOM_SANDBOX_BASE_URL };
}
