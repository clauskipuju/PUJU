export { createNoneProvider } from "./providers/none.js";
export {
  getPaymentProvider,
  isProviderReady,
  normalizeProviderName,
  publicProviderReadiness,
} from "./providers/registry.js";
import { PROVIDER_UNAVAILABLE } from "./constants.js";
import { getPaymentProvider, isProviderReady } from "./providers/registry.js";

export function createTenantPaymentDecision(settings = {}) {
  const provider = getPaymentProvider(settings.provider);
  if (!isProviderReady(settings, provider)) {
    return { ...PROVIDER_UNAVAILABLE };
  }
  return { ...PROVIDER_UNAVAILABLE };
}
