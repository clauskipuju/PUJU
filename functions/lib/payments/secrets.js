import { PAYMENT_SECRET_NAMES } from "./constants.js";

/**
 * Server-only Secret Manager names:
 * - PAYMENT_API_KEY / PAYMENT_API_SECRET / PAYMENT_WEBHOOK_SECRET / PAYMENT_MERCHANT_ID
 * - SELCOM_API_KEY / SELCOM_PRIVATE_KEY / SELCOM_BASE_URL / SELCOM_ENVIRONMENT
 * - CLICKPESA_CLIENT_ID / CLICKPESA_API_KEY / CLICKPESA_CHECKSUM_KEY
 *
 * Never put these in VITE_*, React, Firestore, appConfig, or Git.
 * Do not invent placeholder values at runtime.
 */
const PLACEHOLDER = /^(changeme|xxx+|your[-_]?secret|todo|placeholder|test[-_]?key)?$/i;

function secretIsPresent(value) {
  const trimmed = String(value || "").trim();
  return Boolean(trimmed) && !PLACEHOLDER.test(trimmed);
}

export function inspectPaymentSecrets(env = {}) {
  const present = {};
  let configured = true;
  for (const key of PAYMENT_SECRET_NAMES) {
    const isPresent = secretIsPresent(env[key]);
    present[key] = isPresent;
    if (!isPresent) {
      configured = false;
    }
  }
  return { configured, present };
}

export function inspectSelcomSecrets(env = {}) {
  const apiKey = String(env.SELCOM_API_KEY || "").trim();
  const privateKey = String(env.SELCOM_PRIVATE_KEY || "").trim();
  const present = {
    SELCOM_API_KEY: secretIsPresent(apiKey),
    SELCOM_PRIVATE_KEY: secretIsPresent(privateKey),
    SELCOM_BASE_URL: secretIsPresent(env.SELCOM_BASE_URL),
    SELCOM_ENVIRONMENT: secretIsPresent(env.SELCOM_ENVIRONMENT),
  };
  const configured = present.SELCOM_API_KEY && present.SELCOM_PRIVATE_KEY;
  return {
    configured,
    present,
    values: {
      SELCOM_API_KEY: configured ? apiKey : "",
      SELCOM_PRIVATE_KEY: configured ? privateKey : "",
    },
  };
}

export function inspectClickpesaSecrets(env = {}) {
  const clientId = String(env.CLICKPESA_CLIENT_ID || "").trim();
  const apiKey = String(env.CLICKPESA_API_KEY || "").trim();
  const checksumKey = String(env.CLICKPESA_CHECKSUM_KEY || "").trim();
  const present = {
    CLICKPESA_CLIENT_ID: secretIsPresent(clientId),
    CLICKPESA_API_KEY: secretIsPresent(apiKey),
    CLICKPESA_CHECKSUM_KEY: secretIsPresent(checksumKey),
  };
  const configured =
    present.CLICKPESA_CLIENT_ID &&
    present.CLICKPESA_API_KEY &&
    present.CLICKPESA_CHECKSUM_KEY;
  return {
    configured,
    present,
    values: {
      CLICKPESA_CLIENT_ID: configured ? clientId : "",
      CLICKPESA_API_KEY: configured ? apiKey : "",
      CLICKPESA_CHECKSUM_KEY: configured ? checksumKey : "",
    },
  };
}

export function paymentSecretsReachFrontend(payload) {
  const json = JSON.stringify(payload || {});
  return /PAYMENT_API_KEY|PAYMENT_API_SECRET|PAYMENT_WEBHOOK_SECRET|PAYMENT_MERCHANT_ID|SELCOM_API_KEY|SELCOM_PRIVATE_KEY|CLICKPESA_CLIENT_ID|CLICKPESA_API_KEY|CLICKPESA_CHECKSUM_KEY|webhookSecret|apiSecret|BEGIN RSA PRIVATE KEY/i.test(
    json
  );
}
