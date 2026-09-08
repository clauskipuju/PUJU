import { PAYMENT_SYSTEM_DEFAULTS } from "../constants.js";
import { normalizeProviderName, getPaymentProvider } from "./registry.js";
import { createClickpesaProvider } from "./clickpesa.js";
import { createSelcomProvider } from "./selcom.js";

export function getServerPaymentProvider(
  name,
  env = process.env,
  settings = PAYMENT_SYSTEM_DEFAULTS,
  fetchImpl
) {
  const provider = normalizeProviderName(name);
  const fetchFn = fetchImpl || globalThis.fetch;
  if (provider === "selcom") {
    return createSelcomProvider({ env, fetchImpl: fetchFn });
  }
  if (provider === "clickpesa") {
    return createClickpesaProvider({
      env,
      settings,
      fetchImpl: fetchFn,
    });
  }
  return getPaymentProvider(name);
}
