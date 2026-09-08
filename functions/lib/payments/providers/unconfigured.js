import { PROVIDER_UNAVAILABLE } from "../constants.js";

export function createUnconfiguredProvider(name = "unknown") {
  return {
    name: String(name || "unknown"),
    configured: false,
    canCollect: false,
    async createCheckout() {
      return { ...PROVIDER_UNAVAILABLE };
    },
    async verifyWebhook() {
      return { ok: false, ...PROVIDER_UNAVAILABLE };
    },
    async queryStatus() {
      return { ...PROVIDER_UNAVAILABLE };
    },
    async refund() {
      return { ...PROVIDER_UNAVAILABLE };
    },
  };
}
