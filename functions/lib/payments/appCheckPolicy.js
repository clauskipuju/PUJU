/**
 * App Check enforcement policy for Cloud Functions.
 * Production should set ENFORCE_APPCHECK=true. This module does not deploy
 * or mutate runtime env — it only resolves and documents readiness.
 */

export const ENFORCE_APPCHECK_ENV = "ENFORCE_APPCHECK";

export function resolveEnforceAppCheck(env = process.env) {
  return String(env[ENFORCE_APPCHECK_ENV] || "").trim() === "true";
}

export function appCheckFunctionsOptions(env = process.env) {
  return {
    enforceAppCheck: resolveEnforceAppCheck(env),
    consumeAppCheckToken: false,
  };
}

export function appCheckProductionChecklist() {
  return [
    "Set ENFORCE_APPCHECK=true on Cloud Functions runtime (Secret/config or env).",
    "Keep VITE_RECAPTCHA_ENTERPRISE_SITE_KEY set for production clients (public site key only).",
    "Use VITE_APPCHECK_DEBUG_TOKEN only for local development.",
    "Verify createTenantPayment, refreshPaymentStatus, and revealListingContact reject missing App Check when enforced.",
    "Do not enable App Check enforcement in this phase without a separate deploy approval.",
  ];
}
