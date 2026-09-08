import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import {
  ADMIN_PAYMENT_PAGE_SIZE,
  sanitizeAdminPayment,
  summarizePaymentRevenue,
} from "../../../functions/lib/payments/dashboard.js";
import { PAYMENT_METHODS, PAYMENT_STATUSES } from "../../../functions/lib/payments/constants.js";
import { displaySubscriptionStatus, toMillis } from "../../../functions/lib/payments/subscription.js";
import { countQuery } from "../admin/adminData";

export { ADMIN_PAYMENT_PAGE_SIZE, PAYMENT_METHODS, PAYMENT_STATUSES };

const SUCCESS_REVENUE_LIMIT = 1000;

export function formatAdminDate(value) {
  const ms = toMillis(value);
  if (!ms) {
    return "—";
  }
  return new Date(ms).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatAdminDay(value) {
  const ms = toMillis(value);
  if (!ms) {
    return "—";
  }
  return new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatMoney(amount, currency = "TZS") {
  return `${currency} ${Number(amount || 0).toLocaleString("en-US")}`;
}

export function statusTone(status) {
  const value = String(status || "").toUpperCase();
  if (value === "SUCCESS" || value === "ACTIVE") {
    return "ok";
  }
  if (value === "PENDING") {
    return "warn";
  }
  if (value === "REFUNDED" || value === "CANCELLED" || value === "EXPIRED") {
    return "muted";
  }
  if (value === "FAILED") {
    return "bad";
  }
  return "neutral";
}

function startOfInputDay(value) {
  if (!value) {
    return null;
  }
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function endOfInputDay(value) {
  if (!value) {
    return null;
  }
  const date = new Date(`${value}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function buildPaymentListQuery({
  status = "all",
  tenantId = "",
  from = "",
  to = "",
  cursor = null,
} = {}) {
  const payments = collection(db, "payments");
  const constraints = [];
  const tenant = String(tenantId || "").trim();

  if (tenant) {
    constraints.push(where("tenantId", "==", tenant));
  } else if (status && status !== "all") {
    constraints.push(where("status", "==", status));
  }

  const fromDate = startOfInputDay(from);
  const toDate = endOfInputDay(to);
  if (fromDate) {
    constraints.push(where("createdAt", ">=", fromDate));
  }
  if (toDate) {
    constraints.push(where("createdAt", "<=", toDate));
  }

  constraints.push(orderBy("createdAt", "desc"));
  if (cursor) {
    constraints.push(startAfter(cursor));
  }
  constraints.push(limit(ADMIN_PAYMENT_PAGE_SIZE + 1));
  return query(payments, ...constraints);
}

export function buildSubscriberListQuery({
  status = "all",
  cursor = null,
} = {}) {
  const subscriptions = collection(db, "subscriptions");
  const constraints = [];
  if (status && status !== "all") {
    constraints.push(where("status", "==", status));
  }
  constraints.push(orderBy("expiresAt", "desc"));
  if (cursor) {
    constraints.push(startAfter(cursor));
  }
  constraints.push(limit(ADMIN_PAYMENT_PAGE_SIZE + 1));
  return query(subscriptions, ...constraints);
}

export async function loadAdminPaymentStats() {
  const payments = collection(db, "payments");
  const subscriptions = collection(db, "subscriptions");
  const [
    active,
    expired,
    pending,
    success,
    failed,
    refunded,
    successSnap,
  ] = await Promise.all([
    countQuery(query(subscriptions, where("status", "==", "ACTIVE"))),
    countQuery(query(subscriptions, where("status", "==", "EXPIRED"))),
    countQuery(query(payments, where("status", "==", "PENDING"))),
    countQuery(query(payments, where("status", "==", "SUCCESS"))),
    countQuery(query(payments, where("status", "==", "FAILED"))),
    countQuery(query(payments, where("status", "==", "REFUNDED"))),
    getDocs(
      query(
        payments,
        where("status", "==", "SUCCESS"),
        orderBy("createdAt", "desc"),
        limit(SUCCESS_REVENUE_LIMIT)
      )
    ),
  ]);

  const successPayments = successSnap.docs.map((snap) => ({
    id: snap.id,
    ...snap.data(),
  }));

  return {
    active,
    expired,
    pending,
    success,
    failed,
    refunded,
    revenue: summarizePaymentRevenue(successPayments),
  };
}

export async function loadUserLabels(ids = []) {
  const unique = [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
  const entries = await Promise.all(
    unique.map(async (id) => {
      const snap = await getDoc(doc(db, "users", id));
      const data = snap.exists() ? snap.data() : {};
      return [id, data.fullName || data.email || id];
    })
  );
  return Object.fromEntries(entries);
}

export function mapPaymentDocs(docs) {
  return docs.map((snap) =>
    sanitizeAdminPayment({
      id: snap.id,
      paymentId: snap.id,
      ...snap.data(),
    })
  );
}

export function mapSubscriptionDoc(snap) {
  const data = snap.data() || {};
  return {
    tenantId: snap.id,
    status: data.status || "",
    displayStatus: displaySubscriptionStatus(data, Date.now()),
    plan: data.plan || "tenant_monthly",
    price: Number(data.price || 0),
    currency: data.currency || "TZS",
    startedAt: data.startedAt || null,
    expiresAt: data.expiresAt || null,
    paymentId: data.paymentId || "",
    lastProviderRef: data.lastProviderRef || "",
    renewalCount: Number(data.renewalCount || 0),
    lastActionType: data.lastActionType || "",
    updatedBy: data.updatedBy || "",
    periodDays: Number(data.periodDays || 0),
  };
}

export async function loadTenantSubscription(tenantId) {
  const snap = await getDoc(doc(db, "subscriptions", tenantId));
  if (!snap.exists()) {
    return {
      tenantId,
      status: "",
      displayStatus: displaySubscriptionStatus(null, Date.now()),
      plan: "tenant_monthly",
      price: 0,
      currency: "TZS",
      startedAt: null,
      expiresAt: null,
      paymentId: "",
      lastProviderRef: "",
      renewalCount: 0,
      lastActionType: "",
      updatedBy: "",
      periodDays: 0,
    };
  }
  return mapSubscriptionDoc(snap);
}

export async function loadTenantPayments(tenantId) {
  const snap = await getDocs(
    query(
      collection(db, "payments"),
      where("tenantId", "==", tenantId),
      orderBy("createdAt", "desc"),
      limit(50)
    )
  );
  return mapPaymentDocs(snap.docs);
}
