import { FUTURE_PROVIDER_NAMES, PHASE1_PROVIDER } from "../constants.js";
import { createNoneProvider } from "./none.js";
import { createUnconfiguredProvider } from "./unconfigured.js";

export function normalizeProviderName(name) {
  const provider = String(name || PHASE1_PROVIDER).trim().toLowerCase();
  return provider || PHASE1_PROVIDER;
}

export function getPaymentProvider(name = PHASE1_PROVIDER) {
  const provider = normalizeProviderName(name);
  if (provider === PHASE1_PROVIDER) {
    return createNoneProvider();
  }
  if (FUTURE_PROVIDER_NAMES.includes(provider)) {
    return createUnconfiguredProvider(provider);
  }
  return createUnconfiguredProvider("unknown");
}

export function isProviderReady(settings = {}, adapter = null) {
  const provider = adapter || getPaymentProvider(settings.provider);
  return (
    settings.systemEnabled === true &&
    settings.acceptingPayments === true &&
    provider.configured === true &&
    provider.canCollect === true &&
    provider.name !== PHASE1_PROVIDER
  );
}

export function publicProviderReadiness(settings = {}) {
  const name = normalizeProviderName(settings.provider);
  if (name === "selcom") {
    return {
      provider: name,
      environment: "SANDBOX",
      livePayments: "DISABLED",
      webhook: "NOT_CONFIGURED",
    };
  }
  if (name === "clickpesa") {
    return {
      provider: name,
      environment: "PRODUCTION",
      livePayments: "DISABLED",
      webhook: "NOT_CONFIGURED",
    };
  }
  const provider = getPaymentProvider(name);
  const ready = isProviderReady(settings, provider);
  return {
    provider: provider.configured ? provider.name : "NOT_CONFIGURED",
    environment: provider.configured ? "CONFIGURED" : "NOT_CONFIGURED",
    livePayments: ready ? "ENABLED" : "DISABLED",
    webhook: provider.configured ? "CONFIGURED" : "NOT_CONFIGURED",
  };
}
