import { CLICKPESA_ALLOW_LIVE_API_ENV } from "../constants.js";
import { inspectClickpesaSecrets } from "../secrets.js";

export { CLICKPESA_ALLOW_LIVE_API_ENV };

export function isClickpesaLiveApiExplicitlyEnabled(env = {}) {
  return String(env[CLICKPESA_ALLOW_LIVE_API_ENV] || "").trim() === "true";
}

export function evaluateClickpesaLiveGate({ env = {}, settings = {} } = {}) {
  const secrets = inspectClickpesaSecrets(env);
  const reasons = [];

  if (!secrets.configured) {
    reasons.push("CLICKPESA_CREDENTIALS_MISSING");
  }
  if (!isClickpesaLiveApiExplicitlyEnabled(env)) {
    reasons.push("CLICKPESA_LIVE_API_DISABLED");
  }
  if (String(settings.provider || "").trim().toLowerCase() !== "clickpesa") {
    reasons.push("CLICKPESA_PROVIDER_NOT_SELECTED");
  }
  if (settings.acceptingPayments !== true) {
    reasons.push("CLICKPESA_PAYMENTS_NOT_ACCEPTING");
  }
  if (settings.systemEnabled !== true) {
    reasons.push("CLICKPESA_SYSTEM_DISABLED");
  }

  return {
    allowed: reasons.length === 0,
    reasons,
  };
}
