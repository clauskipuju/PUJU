export const PAYMENT_SETTINGS_COLLECTION = "appConfig";
export const PAYMENT_SETTINGS_DOC = "paymentSettings";
export const SUBSCRIPTIONS_COLLECTION = "subscriptions";
export const PAYMENTS_COLLECTION = "payments";
export const LISTING_CONTACTS_COLLECTION = "listingContacts";

export const TENANT_MONTHLY_PLAN = "tenant_monthly";
export const CONTACT_ACCESS_TYPE = "subscription";
export const PAYMENT_CURRENCY = "TZS";
export const DEFAULT_PERIOD_DAYS = 30;
export const DEFAULT_MONTHLY_PRICE = 5000;
export const MIN_MONTHLY_PRICE = 100;
export const PHASE1_PROVIDER = "none";
export const FUTURE_PROVIDER_NAMES = ["clickpesa", "azampay", "selcom"];

export const PAYMENT_SECRET_NAMES = [
  "PAYMENT_API_KEY",
  "PAYMENT_API_SECRET",
  "PAYMENT_WEBHOOK_SECRET",
  "PAYMENT_MERCHANT_ID",
];

export const SELCOM_SECRET_NAMES = [
  "SELCOM_API_KEY",
  "SELCOM_PRIVATE_KEY",
  "SELCOM_BASE_URL",
  "SELCOM_ENVIRONMENT",
];

export const CLICKPESA_SECRET_NAMES = [
  "CLICKPESA_CLIENT_ID",
  "CLICKPESA_API_KEY",
  "CLICKPESA_CHECKSUM_KEY",
];

export const CLICKPESA_ALLOW_LIVE_API_ENV = "CLICKPESA_ALLOW_LIVE_API";

export const ALLOWED_PAYMENT_PROVIDERS = ["none", "selcom", "clickpesa"];

export const PENDING_PAYMENT_WINDOW_MS = 30 * 60 * 1000;

export const REFUND_KINDS = {
  PROVIDER_REFUND: "PROVIDER_REFUND",
  MANUAL_SUPPORT_ACTION: "MANUAL_SUPPORT_ACTION",
};

export const PAYMENT_SYSTEM_DEFAULTS = {
  systemEnabled: true,
  enforcementEnabled: false,
  acceptingPayments: false,
  monthlyPrice: DEFAULT_MONTHLY_PRICE,
  currency: PAYMENT_CURRENCY,
  periodDays: DEFAULT_PERIOD_DAYS,
  provider: PHASE1_PROVIDER,
};

export const SUBSCRIPTION_STATUSES = [
  "PENDING",
  "ACTIVE",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
  "REFUNDED",
  "REVERSED",
];

export const PAYMENT_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SUCCESS",
  "FAILED",
  "CANCELLED",
  "REFUNDED",
  "REVERSED",
  "EXPIRED",
];

export const PAYMENT_METHODS = [
  "mpesa",
  "airtel",
  "mixx",
  "halopesa",
  "card",
  "unknown",
];

export const PROVIDER_UNAVAILABLE = {
  status: "UNAVAILABLE",
  reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
};

export const MS_PER_DAY = 24 * 60 * 60 * 1000;
