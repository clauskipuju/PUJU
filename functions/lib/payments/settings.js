import {
  DEFAULT_MONTHLY_PRICE,
  DEFAULT_PERIOD_DAYS,
  MIN_MONTHLY_PRICE,
  PAYMENT_CURRENCY,
  PAYMENT_SYSTEM_DEFAULTS,
  PHASE1_PROVIDER,
  ALLOWED_PAYMENT_PROVIDERS,
} from "./constants.js";

export const DEFAULT_PAYMENT_SETTINGS = { ...PAYMENT_SYSTEM_DEFAULTS };

export function asBoolean(value, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

export function asPositiveInt(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number <= 0) {
    return fallback;
  }
  return number;
}

export function sanitizePublicPaymentSettings(raw = {}) {
  const currency = String(raw.currency || PAYMENT_CURRENCY).trim().toUpperCase();
  const provider = String(raw.provider || PHASE1_PROVIDER).trim().toLowerCase();

  return {
    systemEnabled: asBoolean(raw.systemEnabled, DEFAULT_PAYMENT_SETTINGS.systemEnabled),
    enforcementEnabled: asBoolean(
      raw.enforcementEnabled,
      DEFAULT_PAYMENT_SETTINGS.enforcementEnabled
    ),
    acceptingPayments: asBoolean(
      raw.acceptingPayments,
      DEFAULT_PAYMENT_SETTINGS.acceptingPayments
    ),
    monthlyPrice: asPositiveInt(raw.monthlyPrice, DEFAULT_MONTHLY_PRICE),
    currency: currency || PAYMENT_CURRENCY,
    periodDays: asPositiveInt(raw.periodDays, DEFAULT_PERIOD_DAYS),
    provider: provider || PHASE1_PROVIDER,
  };
}

export function formatSubscriptionPrice(settings = DEFAULT_PAYMENT_SETTINGS) {
  const publicSettings = sanitizePublicPaymentSettings(settings);
  return {
    price: publicSettings.monthlyPrice,
    currency: publicSettings.currency,
    periodDays: publicSettings.periodDays,
    label: `${publicSettings.currency} ${publicSettings.monthlyPrice.toLocaleString("en-US")} / ${publicSettings.periodDays}`,
  };
}

export function normalizeAdminProvider(name) {
  const provider = String(name || "").trim().toLowerCase();
  return ALLOWED_PAYMENT_PROVIDERS.includes(provider) ? provider : PHASE1_PROVIDER;
}

export function resolveChargeAmount(settings, clientAmount) {
  const publicSettings = sanitizePublicPaymentSettings(settings);
  void clientAmount;
  return {
    amount: publicSettings.monthlyPrice,
    currency: publicSettings.currency,
    plan: "tenant_monthly",
    periodDays: publicSettings.periodDays,
  };
}

export function validatePaymentSettingsUpdate(input = {}) {
  const monthlyPrice = Number(input.monthlyPrice);
  const periodDays = Number(input.periodDays);
  const currency = String(input.currency || "").trim().toUpperCase();
  const provider = String(input.provider || "").trim().toLowerCase();

  if (typeof input.systemEnabled !== "boolean") {
    return { ok: false, reason: "systemEnabled_required" };
  }
  if (typeof input.enforcementEnabled !== "boolean") {
    return { ok: false, reason: "enforcementEnabled_required" };
  }
  if (typeof input.acceptingPayments !== "boolean") {
    return { ok: false, reason: "acceptingPayments_required" };
  }
  if (
    !Number.isInteger(monthlyPrice) ||
    monthlyPrice < MIN_MONTHLY_PRICE ||
    monthlyPrice > 10_000_000
  ) {
    return { ok: false, reason: "invalid_monthly_price" };
  }
  if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > 366) {
    return { ok: false, reason: "invalid_period_days" };
  }
  if (currency !== PAYMENT_CURRENCY) {
    return { ok: false, reason: "invalid_currency" };
  }
  if (!ALLOWED_PAYMENT_PROVIDERS.includes(provider)) {
    return { ok: false, reason: "invalid_provider" };
  }

  return {
    ok: true,
    reason: null,
    settings: {
      systemEnabled: input.systemEnabled,
      enforcementEnabled: input.enforcementEnabled,
      acceptingPayments: input.acceptingPayments,
      monthlyPrice,
      currency,
      periodDays,
      provider,
    },
  };
}
