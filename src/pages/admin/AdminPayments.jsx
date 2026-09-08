import { useEffect, useMemo, useState } from "react";
import { getDocs } from "firebase/firestore";
import { useLanguage } from "../../context/LanguageContext";
import { logFirebaseError } from "../../utils/firebaseError";
import {
  DEFAULT_PAYMENT_SETTINGS,
  normalizeAdminProvider,
} from "../../../functions/lib/payments/settings.js";
import { publicProviderReadiness } from "../../../functions/lib/payments/provider.js";
import {
  ADMIN_PAYMENT_PAGE_SIZE,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  buildPaymentListQuery,
  buildSubscriberListQuery,
  formatAdminDate,
  formatAdminDay,
  formatMoney,
  loadAdminPaymentStats,
  loadTenantPayments,
  loadTenantSubscription,
  loadUserLabels,
  mapPaymentDocs,
  statusTone,
} from "../../utils/payments/adminPayments";
import { paymentMatchesFilters } from "../../../functions/lib/payments/dashboard.js";
import { loadPublicPaymentSettings } from "../../utils/payments/settingsClient";
import {
  callAdminExtendSubscription,
  callAdminRefundPayment,
  callAdminUpdatePaymentSettings,
} from "../../utils/payments/callables";

const emptyFilters = {
  status: "all",
  method: "all",
  from: "",
  to: "",
  tenantId: "",
  merchantRef: "",
  providerRef: "",
};

function formatReadinessValue(value, t) {
  if (value === "DISABLED") {
    return t("pay.liveDisabled");
  }
  if (value === "SANDBOX") {
    return t("pay.sandbox");
  }
  if (value === "PRODUCTION") {
    return t("pay.production");
  }
  if (value === "selcom") {
    return t("pay.providerSelcom");
  }
  if (value === "clickpesa") {
    return t("pay.providerClickpesa");
  }
  return t("pay.notConfigured");
}

function SwitchCard({ title, help, on, onChange, t, killSwitch = false }) {
  return (
    <article className={`admin-switch-card${killSwitch ? " admin-switch-card--kill" : ""}`}>
      <div className="admin-switch-card-top">
        <h3>{title}</h3>
        <span className={`admin-switch-state admin-switch-state--${on ? "on" : "off"}`}>
          {on ? t("pay.on") : t("pay.off")}
        </span>
      </div>
      <p>{help}</p>
      <select
        value={on ? "on" : "off"}
        onChange={(event) => onChange(event.target.value === "on")}
      >
        <option value="on">{t("pay.on")}</option>
        <option value="off">{t("pay.off")}</option>
      </select>
    </article>
  );
}

export default function AdminPayments() {
  const { t } = useLanguage();
  const [settings, setSettings] = useState(DEFAULT_PAYMENT_SETTINGS);
  const [stats, setStats] = useState(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState(emptyFilters);
  const [payments, setPayments] = useState([]);
  const [paymentCursor, setPaymentCursor] = useState(null);
  const [paymentStack, setPaymentStack] = useState([]);
  const [paymentHasMore, setPaymentHasMore] = useState(false);
  const [subscriberStatus, setSubscriberStatus] = useState("all");
  const [subscribers, setSubscribers] = useState([]);
  const [subscriberCursor, setSubscriberCursor] = useState(null);
  const [subscriberStack, setSubscriberStack] = useState([]);
  const [subscriberHasMore, setSubscriberHasMore] = useState(false);
  const [labels, setLabels] = useState({});
  const [detail, setDetail] = useState(null);
  const [detailPayments, setDetailPayments] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState("");
  const [extendDays, setExtendDays] = useState(30);

  const loadDashboard = async () => {
    const [nextSettings, nextStats] = await Promise.all([
      loadPublicPaymentSettings(),
      loadAdminPaymentStats(),
    ]);
    setSettings(nextSettings);
    setStats(nextStats);
  };

  const loadPayments = async ({ reset = false, direction = "next" } = {}) => {
    const cursor = reset
      ? null
      : direction === "next"
        ? paymentCursor
        : paymentStack.at(-1);
    const snap = await getDocs(
      buildPaymentListQuery({
        ...filters,
        cursor,
      })
    );
    const docs = snap.docs;
    const hasExtra = docs.length > ADMIN_PAYMENT_PAGE_SIZE;
    const pageDocs = hasExtra ? docs.slice(0, ADMIN_PAYMENT_PAGE_SIZE) : docs;
    setPaymentHasMore(hasExtra);
    setPaymentCursor(pageDocs.at(-1) || null);
    if (reset) {
      setPaymentStack([]);
    } else if (direction === "next" && pageDocs[0]) {
      setPaymentStack((prev) => [...prev, pageDocs[0]]);
    }
    const mapped = mapPaymentDocs(pageDocs).filter((payment) =>
      paymentMatchesFilters(payment, filters)
    );
    setPayments(mapped);
    const nextLabels = await loadUserLabels(mapped.map((payment) => payment.tenantId));
    setLabels((prev) => ({ ...prev, ...nextLabels }));
  };

  const loadSubscribers = async ({ reset = false, direction = "next" } = {}) => {
    const cursor = reset
      ? null
      : direction === "next"
        ? subscriberCursor
        : subscriberStack.at(-1);
    const snap = await getDocs(
      buildSubscriberListQuery({
        status: subscriberStatus,
        cursor,
      })
    );
    const docs = snap.docs;
    const hasExtra = docs.length > ADMIN_PAYMENT_PAGE_SIZE;
    const pageDocs = hasExtra ? docs.slice(0, ADMIN_PAYMENT_PAGE_SIZE) : docs;
    setSubscriberHasMore(hasExtra);
    setSubscriberCursor(pageDocs.at(-1) || null);
    if (reset) {
      setSubscriberStack([]);
    } else if (direction === "next" && pageDocs[0]) {
      setSubscriberStack((prev) => [...prev, pageDocs[0]]);
    }
    const mapped = pageDocs.map(mapSubscriptionDoc);
    setSubscribers(mapped);
    const nextLabels = await loadUserLabels(mapped.map((item) => item.tenantId));
    setLabels((prev) => ({ ...prev, ...nextLabels }));
  };

  useEffect(() => {
    const load = async () => {
      try {
        await loadDashboard();
        await Promise.all([
          loadPayments({ reset: true }),
          loadSubscribers({ reset: true }),
        ]);
      } catch (error) {
        logFirebaseError("admin.payments", error);
        setMessage(t("admin.loadFail"));
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateField = (field, value) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const result = await callAdminUpdatePaymentSettings({
      systemEnabled: Boolean(settings.systemEnabled),
      enforcementEnabled: Boolean(settings.enforcementEnabled),
      acceptingPayments: Boolean(settings.acceptingPayments),
      monthlyPrice: Number(settings.monthlyPrice),
      currency: "TZS",
      periodDays: Number(settings.periodDays),
      provider: normalizeAdminProvider(settings.provider),
    });
    setSaving(false);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setSettings((prev) => ({ ...prev, ...result.data.settings }));
    setMessage(t("pay.settingsSaved"));
  };

  const openTenant = async (tenantId) => {
    try {
      const subscriber = await loadTenantSubscription(tenantId);
      const history = await loadTenantPayments(tenantId);
      setDetail(subscriber);
      setDetailPayments(history);
      const nextLabels = await loadUserLabels([tenantId]);
      setLabels((prev) => ({ ...prev, ...nextLabels }));
    } catch (error) {
      logFirebaseError("admin.payments.detail", error);
      setMessage(t("admin.loadFail"));
    }
  };

  const runDialog = async () => {
    if (!dialog) {
      return;
    }
    setSaving(true);
    setMessage("");
    const result =
      dialog.type === "refund"
        ? await callAdminRefundPayment({
            paymentId: dialog.paymentId,
            reason,
          })
        : await callAdminExtendSubscription({
            tenantId: dialog.tenantId,
            periodDays: Number(extendDays),
            reason,
          });
    setSaving(false);
    if (!result.ok) {
      setMessage(result.error || t("pay.actionFail"));
      return;
    }
    setDialog(null);
    setReason("");
    setMessage(dialog.type === "refund" ? t("pay.refundedOk") : t("pay.extendedOk"));
    try {
      await Promise.all([
        loadDashboard(),
        loadPayments({ reset: true }),
        loadSubscribers({ reset: true }),
      ]);
      if (detail?.tenantId) {
        await openTenant(detail.tenantId);
      }
    } catch (error) {
      logFirebaseError("admin.payments.refresh", error);
    }
  };

  const selectedPayment = useMemo(
    () => (dialog?.type === "viewPayment" ? dialog.payment : null),
    [dialog]
  );

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("pay.payments")}</h1>
      <p className="admin-payment-banner">{t("pay.providerUnavailableLong")}</p>
      <p className="admin-payment-status">{t("pay.providerStatus")}</p>
      {message ? <p className="admin-payment-message">{message}</p> : null}
      <section className="admin-payment-section">
        <h2>{t("pay.readinessTitle")}</h2>
        <div className="admin-detail-grid">
          {[
            ["pay.readinessProvider", "provider"],
            ["pay.readinessEnvironment", "environment"],
            ["pay.readinessLive", "livePayments"],
            ["pay.readinessWebhook", "webhook"],
          ].map(([label, field]) => (
            <article key={field} className="admin-stat">
              <h3>{t(label)}</h3>
              <p>{formatReadinessValue(publicProviderReadiness(settings)[field], t)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="admin-payment-section">
        <h2>{t("pay.controlTitle")}</h2>
        <div className="admin-switch-grid">
          <SwitchCard
            title={t("pay.system")}
            help={t("pay.systemHelp")}
            on={Boolean(settings.systemEnabled)}
            onChange={(value) => updateField("systemEnabled", value)}
            t={t}
          />
          <SwitchCard
            title={t("pay.enforcement")}
            help={t("pay.enforcementHelp")}
            on={Boolean(settings.enforcementEnabled)}
            onChange={(value) => updateField("enforcementEnabled", value)}
            t={t}
            killSwitch
          />
          <SwitchCard
            title={t("pay.accepting")}
            help={t("pay.acceptingHelp")}
            on={Boolean(settings.acceptingPayments)}
            onChange={(value) => updateField("acceptingPayments", value)}
            t={t}
          />
        </div>
      </section>

      <section className="admin-payment-section">
        <h2>{t("pay.configTitle")}</h2>
        <form className="admin-payment-form" onSubmit={handleSave}>
          <label className="admin-payment-toggle">
            <span>{t("pay.monthlyPrice")}</span>
            <input
              type="number"
              min="100"
              step="1"
              value={settings.monthlyPrice}
              onChange={(event) =>
                updateField("monthlyPrice", Number(event.target.value))
              }
            />
          </label>
          <label className="admin-payment-toggle">
            <span>{t("pay.currency")}</span>
            <input value="TZS" readOnly />
          </label>
          <label className="admin-payment-toggle">
            <span>{t("pay.periodDays")}</span>
            <input
              type="number"
              min="1"
              max="366"
              value={settings.periodDays}
              onChange={(event) =>
                updateField("periodDays", Number(event.target.value))
              }
            />
          </label>
          <label className="admin-payment-toggle">
            <span>{t("pay.provider")}</span>
            <select
              value={normalizeAdminProvider(settings.provider)}
              onChange={(event) => updateField("provider", event.target.value)}
            >
              <option value="none">{t("pay.providerNone")}</option>
              <option value="selcom">{t("pay.providerSelcom")}</option>
              <option value="clickpesa">{t("pay.providerClickpesa")}</option>
            </select>
          </label>
          <button type="submit" className="admin-payment-save" disabled={saving}>
            {t("pay.saveSettings")}
          </button>
        </form>
      </section>

      <section className="admin-payment-section">
        <h2>{t("pay.statsTitle")}</h2>
        <div className="admin-grid">
          {[
            ["pay.statActive", stats?.active],
            ["pay.statExpired", stats?.expired],
            ["pay.statPending", stats?.pending],
            ["pay.statSuccess", stats?.success],
            ["pay.statFailed", stats?.failed],
            ["pay.statRefunded", stats?.refunded],
            ["pay.statRevenueToday", stats ? formatMoney(stats.revenue.today) : null],
            ["pay.statRevenueWeek", stats ? formatMoney(stats.revenue.week) : null],
            ["pay.statRevenueMonth", stats ? formatMoney(stats.revenue.month) : null],
            ["pay.statRevenueAll", stats ? formatMoney(stats.revenue.allTime) : null],
          ].map(([key, value]) => (
            <article key={key} className="admin-stat">
              <h3>{t(key)}</h3>
              <p>{stats ? value : "…"}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="admin-payment-section">
        <h2>{t("pay.transactionsTitle")}</h2>
        <div className="admin-toolbar">
          <select
            value={filters.status}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, status: event.target.value }))
            }
          >
            <option value="all">{t("pay.filterAll")}</option>
            {PAYMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            value={filters.method}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, method: event.target.value }))
            }
          >
            <option value="all">{t("pay.filterAll")}</option>
            {PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {method}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={filters.from}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, from: event.target.value }))
            }
            aria-label={t("pay.filterFrom")}
          />
          <input
            type="date"
            value={filters.to}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, to: event.target.value }))
            }
            aria-label={t("pay.filterTo")}
          />
          <input
            value={filters.tenantId}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, tenantId: event.target.value }))
            }
            placeholder={t("pay.filterTenant")}
          />
          <input
            value={filters.merchantRef}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, merchantRef: event.target.value }))
            }
            placeholder={t("pay.filterMerchant")}
          />
          <input
            value={filters.providerRef}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, providerRef: event.target.value }))
            }
            placeholder={t("pay.filterProviderRef")}
          />
          <button
            type="button"
            className="puju-btn puju-btn--primary"
            onClick={() =>
              loadPayments({ reset: true }).catch((error) => {
                logFirebaseError("admin.payments.table", error);
                setMessage(t("admin.loadFail"));
              })
            }
          >
            {t("admin.search")}
          </button>
        </div>

        <div className="admin-table-card admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("pay.colDate")}</th>
                <th>{t("pay.colTenant")}</th>
                <th>{t("pay.colAmount")}</th>
                <th>{t("pay.colCurrency")}</th>
                <th>{t("pay.colMethod")}</th>
                <th>{t("pay.colProvider")}</th>
                <th>{t("pay.colMerchantRef")}</th>
                <th>{t("pay.colProviderRef")}</th>
                <th>{t("pay.colStatus")}</th>
                <th>{t("pay.colPeriod")}</th>
                <th>{t("pay.colCreatedAt")}</th>
                <th>{t("pay.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={12}>{t("pay.noTransactions")}</td>
                </tr>
              ) : (
                payments.map((payment) => (
                  <tr key={payment.paymentId}>
                    <td>{formatAdminDay(payment.paidAt || payment.createdAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="admin-link-btn"
                        onClick={() => openTenant(payment.tenantId)}
                      >
                        {labels[payment.tenantId] || payment.tenantId || "—"}
                      </button>
                    </td>
                    <td>{formatMoney(payment.amount, payment.currency)}</td>
                    <td>{payment.currency}</td>
                    <td>{payment.method}</td>
                    <td>{payment.provider}</td>
                    <td>{payment.merchantRef || "—"}</td>
                    <td>{payment.providerRef || "—"}</td>
                    <td>
                      <span className={`admin-status-pill admin-status-pill--${statusTone(payment.status)}`}>
                        {payment.status || "—"}
                      </span>
                    </td>
                    <td>
                      {payment.periodStart || payment.periodEnd
                        ? `${formatAdminDay(payment.periodStart)} – ${formatAdminDay(payment.periodEnd)}`
                        : "—"}
                    </td>
                    <td>{formatAdminDate(payment.createdAt)}</td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          type="button"
                          className="puju-btn puju-btn--outline"
                          onClick={() => setDialog({ type: "viewPayment", payment })}
                        >
                          {t("pay.viewPayment")}
                        </button>
                        {payment.status === "SUCCESS" ? (
                          <button
                            type="button"
                            className="puju-btn puju-btn--outline"
                            onClick={() => {
                              setReason("");
                              setDialog({
                                type: "refund",
                                paymentId: payment.paymentId,
                              });
                            }}
                          >
                            {t("pay.markRefunded")}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="admin-pager">
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            disabled={paymentStack.length === 0}
            onClick={() =>
              loadPayments({ direction: "prev" }).catch((error) => {
                logFirebaseError("admin.payments.prev", error);
              })
            }
          >
            {t("admin.prev")}
          </button>
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            disabled={!paymentHasMore}
            onClick={() =>
              loadPayments({ direction: "next" }).catch((error) => {
                logFirebaseError("admin.payments.next", error);
              })
            }
          >
            {t("admin.next")}
          </button>
        </div>
      </section>

      <section className="admin-payment-section">
        <h2>{t("pay.subscribersTitle")}</h2>
        <div className="admin-toolbar">
          <select
            value={subscriberStatus}
            onChange={(event) => setSubscriberStatus(event.target.value)}
          >
            <option value="all">{t("pay.filterAll")}</option>
            {["ACTIVE", "EXPIRED", "PENDING", "REFUNDED", "CANCELLED", "FAILED"].map(
              (status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              )
            )}
          </select>
          <button
            type="button"
            className="puju-btn puju-btn--primary"
            onClick={() =>
              loadSubscribers({ reset: true }).catch((error) => {
                logFirebaseError("admin.payments.subscribers", error);
                setMessage(t("admin.loadFail"));
              })
            }
          >
            {t("admin.search")}
          </button>
        </div>

        <div className="admin-table-card admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("pay.colTenant")}</th>
                <th>{t("pay.colStatus")}</th>
                <th>{t("pay.colStart")}</th>
                <th>{t("pay.colExpiry")}</th>
                <th>{t("pay.colLastPayment")}</th>
                <th>{t("pay.colRenewals")}</th>
                <th>{t("pay.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {subscribers.length === 0 ? (
                <tr>
                  <td colSpan={7}>{t("pay.noSubscribers")}</td>
                </tr>
              ) : (
                subscribers.map((subscriber) => (
                  <tr key={subscriber.tenantId}>
                    <td>{labels[subscriber.tenantId] || subscriber.tenantId}</td>
                    <td>
                      <span
                        className={`admin-status-pill admin-status-pill--${statusTone(subscriber.displayStatus)}`}
                      >
                        {subscriber.displayStatus || subscriber.status || "—"}
                      </span>
                    </td>
                    <td>{formatAdminDay(subscriber.startedAt)}</td>
                    <td>{formatAdminDay(subscriber.expiresAt)}</td>
                    <td>{subscriber.paymentId || subscriber.lastProviderRef || "—"}</td>
                    <td>{subscriber.renewalCount}</td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          type="button"
                          className="puju-btn puju-btn--outline"
                          onClick={() => openTenant(subscriber.tenantId)}
                        >
                          {t("pay.viewSubscription")}
                        </button>
                        <button
                          type="button"
                          className="puju-btn puju-btn--outline"
                          onClick={() => {
                            setReason("");
                            setExtendDays(settings.periodDays || 30);
                            setDialog({
                              type: "extend",
                              tenantId: subscriber.tenantId,
                            });
                          }}
                        >
                          {t("pay.extendSubscription")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="admin-pager">
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            disabled={subscriberStack.length === 0}
            onClick={() => loadSubscribers({ direction: "prev" })}
          >
            {t("admin.prev")}
          </button>
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            disabled={!subscriberHasMore}
            onClick={() => loadSubscribers({ direction: "next" })}
          >
            {t("admin.next")}
          </button>
        </div>
      </section>

      {detail ? (
        <section className="admin-payment-section admin-table-card">
          <div className="admin-switch-card-top">
            <h2>{t("pay.tenantDetailTitle")}</h2>
            <button
              type="button"
              className="puju-btn puju-btn--outline"
              onClick={() => {
                setDetail(null);
                setDetailPayments([]);
              }}
            >
              {t("pay.closeDetail")}
            </button>
          </div>
          <p>
            <strong>{t("pay.colTenant")}:</strong>{" "}
            {labels[detail.tenantId] || detail.tenantId}
          </p>
          <div className="admin-detail-grid">
            <p>
              <strong>{t("pay.status")}:</strong> {detail.displayStatus || detail.status}
            </p>
            <p>
              <strong>{t("pay.colPlan")}:</strong> {t("pay.planMonthly")}
            </p>
            <p>
              <strong>{t("pay.colPrice")}:</strong>{" "}
              {formatMoney(detail.price || settings.monthlyPrice, detail.currency)}
            </p>
            <p>
              <strong>{t("pay.colStart")}:</strong> {formatAdminDay(detail.startedAt)}
            </p>
            <p>
              <strong>{t("pay.colExpiry")}:</strong> {formatAdminDay(detail.expiresAt)}
            </p>
            <p>
              <strong>{t("pay.colRenewals")}:</strong> {detail.renewalCount}
            </p>
          </div>
          {detail.lastActionType === "SUPPORT_EXTENSION" ? (
            <p className="admin-payment-note">{t("pay.actionTypeGrant")}</p>
          ) : null}
          <h3>{t("pay.paymentHistory")}</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t("pay.colPaymentId")}</th>
                  <th>{t("pay.colAmount")}</th>
                  <th>{t("pay.colMethod")}</th>
                  <th>{t("pay.colStatus")}</th>
                  <th>{t("pay.colProviderRef")}</th>
                  <th>{t("pay.colDate")}</th>
                </tr>
              </thead>
              <tbody>
                {detailPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6}>{t("pay.noTransactions")}</td>
                  </tr>
                ) : (
                  detailPayments.map((payment) => (
                    <tr key={payment.paymentId}>
                      <td>{payment.paymentId}</td>
                      <td>{formatMoney(payment.amount, payment.currency)}</td>
                      <td>{payment.method}</td>
                      <td>
                        <span
                          className={`admin-status-pill admin-status-pill--${statusTone(payment.status)}`}
                        >
                          {payment.status}
                        </span>
                      </td>
                      <td>{payment.providerRef || "—"}</td>
                      <td>{formatAdminDate(payment.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {dialog?.type === "viewPayment" && selectedPayment ? (
        <div className="admin-confirm">
          <article className="admin-confirm-card admin-table-card">
            <h2>{t("pay.viewPayment")}</h2>
            <p>
              {t("pay.colAmount")}:{" "}
              {formatMoney(selectedPayment.amount, selectedPayment.currency)}
            </p>
            <p>
              {t("pay.colStatus")}: {selectedPayment.status}
            </p>
            <p>
              {t("pay.colMerchantRef")}: {selectedPayment.merchantRef || "—"}
            </p>
            <p>
              {t("pay.colProviderRef")}: {selectedPayment.providerRef || "—"}
            </p>
            <p>
              {t("pay.colCreatedAt")}: {formatAdminDate(selectedPayment.createdAt)}
            </p>
            <button
              type="button"
              className="puju-btn puju-btn--primary"
              onClick={() => setDialog(null)}
            >
              {t("pay.closeDetail")}
            </button>
          </article>
        </div>
      ) : null}

      {dialog?.type === "refund" || dialog?.type === "extend" ? (
        <div className="admin-confirm">
          <article className="admin-confirm-card admin-table-card">
            <h2>
              {dialog.type === "refund"
                ? t("pay.markRefunded")
                : t("pay.extendSubscription")}
            </h2>
            <p>
              {dialog.type === "refund"
                ? t("pay.confirmRefund")
                : t("pay.confirmExtend")}
            </p>
            {dialog.type === "extend" ? (
              <label className="admin-payment-toggle">
                <span>{t("pay.extendDays")}</span>
                <input
                  type="number"
                  min="1"
                  max="366"
                  value={extendDays}
                  onChange={(event) => setExtendDays(Number(event.target.value))}
                />
              </label>
            ) : null}
            <textarea
              className="admin-payment-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={
                dialog.type === "refund" ? t("pay.refundReason") : t("pay.extendReason")
              }
              rows={4}
            />
            <div className="admin-pager">
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                onClick={() => setDialog(null)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--primary"
                disabled={saving || !reason.trim()}
                onClick={runDialog}
              >
                {t("common.save")}
              </button>
            </div>
          </article>
        </div>
      ) : null}
    </div>
  );
}
