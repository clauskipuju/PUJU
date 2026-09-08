import { toMillis } from "./subscription.js";

const TANZANIA_OFFSET_MS = 3 * 60 * 60 * 1000;
const REVENUE_COUNTED_STATUS = "SUCCESS";
const SECRET_KEYS = /password|token|secret|credential|api[_-]?key|webhook|raw/i;

export const ADMIN_PAYMENT_PAGE_SIZE = 20;

export function paymentCountsAsRevenue(payment) {
  return payment?.status === REVENUE_COUNTED_STATUS;
}

export function paymentAmount(payment) {
  const amount = Number(payment?.amount);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function paymentTimeMs(payment) {
  return toMillis(payment?.paidAt || payment?.createdAt);
}

export function tanzaniaYmd(date, timeZone = "Africa/Dar_es_Salaam") {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) {
    return null;
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
  };
}

export function tanzaniaDayBounds(ymd) {
  if (!ymd) {
    return null;
  }
  return {
    fromMs: Date.UTC(ymd.year, ymd.month - 1, ymd.day, 0, 0, 0, 0) - TANZANIA_OFFSET_MS,
    toMs:
      Date.UTC(ymd.year, ymd.month - 1, ymd.day, 23, 59, 59, 999) - TANZANIA_OFFSET_MS,
  };
}

function addDays(ymd, days) {
  const utc = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day, 12));
  utc.setUTCDate(utc.getUTCDate() + days);
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

function weekdayMondayZero(ymd) {
  const utc = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day, 12));
  return (utc.getUTCDay() + 6) % 7;
}

export function revenueWindows(now = new Date()) {
  const today = tanzaniaYmd(now);
  if (!today) {
    return { today: null, week: null, month: null };
  }
  const weekStart = addDays(today, -weekdayMondayZero(today));
  return {
    today: tanzaniaDayBounds(today),
    week: {
      fromMs: tanzaniaDayBounds(weekStart).fromMs,
      toMs: tanzaniaDayBounds(addDays(weekStart, 6)).toMs,
    },
    month: {
      fromMs: tanzaniaDayBounds({ year: today.year, month: today.month, day: 1 }).fromMs,
      toMs: tanzaniaDayBounds(today).toMs,
    },
  };
}

export function sumRevenue(payments = [], fromMs = null, toMs = null) {
  return (payments || []).reduce((total, payment) => {
    if (!paymentCountsAsRevenue(payment)) {
      return total;
    }
    const time = paymentTimeMs(payment);
    if (fromMs != null && time < fromMs) {
      return total;
    }
    if (toMs != null && time > toMs) {
      return total;
    }
    return total + paymentAmount(payment);
  }, 0);
}

export function summarizePaymentRevenue(payments = [], now = new Date()) {
  const windows = revenueWindows(now);
  return {
    today: sumRevenue(payments, windows.today?.fromMs, windows.today?.toMs),
    week: sumRevenue(payments, windows.week?.fromMs, windows.week?.toMs),
    month: sumRevenue(payments, windows.month?.fromMs, windows.month?.toMs),
    allTime: sumRevenue(payments),
  };
}

export function sanitizeAdminPayment(payment = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(payment || {})) {
    if (SECRET_KEYS.test(key)) {
      continue;
    }
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value == null
    ) {
      clean[key] = value;
    }
  }
  return {
    paymentId: String(clean.paymentId || payment.id || ""),
    tenantId: String(clean.tenantId || ""),
    amount: paymentAmount(payment),
    currency: String(clean.currency || "TZS"),
    method: String(clean.method || "unknown"),
    provider: String(clean.provider || "none"),
    merchantRef: String(clean.merchantRef || ""),
    providerRef: String(clean.providerRef || ""),
    status: String(clean.status || ""),
    plan: String(clean.plan || ""),
    periodStart: payment.periodStart || null,
    periodEnd: payment.periodEnd || null,
    createdAt: payment.createdAt || null,
    paidAt: payment.paidAt || null,
    subscriptionId: String(clean.subscriptionId || ""),
  };
}

export function paymentMatchesFilters(payment, filters = {}) {
  const status = String(filters.status || "").trim();
  if (status && status !== "all" && payment.status !== status) {
    return false;
  }
  const method = String(filters.method || "").trim();
  if (method && method !== "all" && payment.method !== method) {
    return false;
  }
  const tenant = String(filters.tenantId || "").trim().toLowerCase();
  if (tenant && !String(payment.tenantId || "").toLowerCase().includes(tenant)) {
    return false;
  }
  const merchant = String(filters.merchantRef || "").trim().toLowerCase();
  if (
    merchant &&
    !String(payment.merchantRef || "").toLowerCase().includes(merchant)
  ) {
    return false;
  }
  const provider = String(filters.providerRef || "").trim().toLowerCase();
  if (
    provider &&
    !String(payment.providerRef || "").toLowerCase().includes(provider)
  ) {
    return false;
  }
  const fromMs = filters.fromMs == null ? null : Number(filters.fromMs);
  const toMs = filters.toMs == null ? null : Number(filters.toMs);
  const time = paymentTimeMs(payment);
  if (fromMs && time < fromMs) {
    return false;
  }
  if (toMs && time > toMs) {
    return false;
  }
  return true;
}

export function buildPaymentSettingsAuditMetadata(previous = {}, next = {}) {
  return {
    systemEnabled: next.systemEnabled,
    enforcementEnabled: next.enforcementEnabled,
    acceptingPayments: next.acceptingPayments,
    monthlyPrice: next.monthlyPrice,
    currency: next.currency,
    periodDays: next.periodDays,
    provider: next.provider,
    previousSystemEnabled: previous.systemEnabled,
    previousEnforcementEnabled: previous.enforcementEnabled,
    previousAcceptingPayments: previous.acceptingPayments,
    previousMonthlyPrice: previous.monthlyPrice,
  };
}
