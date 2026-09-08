import { defineSecret } from "firebase-functions/params";
import { CLICKPESA_SECRET_NAMES } from "./constants.js";

/**
 * Firebase Secret Manager bindings for ClickPesa.
 * Declares secret names only — does not create or populate credential values.
 * CLICKPESA_ALLOW_LIVE_API stays a non-secret env kill switch.
 */
export const clickpesaClientIdSecret = defineSecret("CLICKPESA_CLIENT_ID");
export const clickpesaApiKeySecret = defineSecret("CLICKPESA_API_KEY");
export const clickpesaChecksumKeySecret = defineSecret("CLICKPESA_CHECKSUM_KEY");

export const CLICKPESA_FUNCTION_SECRETS = [
  clickpesaClientIdSecret,
  clickpesaApiKeySecret,
  clickpesaChecksumKeySecret,
];

export function clickpesaSecretParamNames() {
  return CLICKPESA_SECRET_NAMES.slice();
}

export function clickpesaSecretsAreFrontendSafe() {
  return !CLICKPESA_SECRET_NAMES.some((name) => name.startsWith("VITE_"));
}

/**
 * Runtime env for ClickPesa adapters. Prefer process.env (Functions injects
 * bound secrets there). Never invent values; never log values.
 */
export function resolveClickpesaRuntimeEnv(env = process.env) {
  return { ...env };
}
