import { describe, expect, it } from "vitest";
import { ADMIN_AUDIT_ACTIONS, authorizeAdminCallable } from "../policy.js";
import {
  buildPaymentSettingsAuditMetadata,
  paymentCountsAsRevenue,
  paymentMatchesFilters,
  sanitizeAdminPayment,
  summarizePaymentRevenue,
} from "./dashboard.js";
import { validatePaymentSettingsUpdate } from "./settings.js";

const NOW = new Date("2026-09-25T12:00:00.000+03:00");

describe("admin payment settings policy", () => {
  it("requires an admin claim to update settings", () => {
    expect(
      authorizeAdminCallable({
        auth: { uid: "t1", token: { admin: false, email_verified: true } },
      }).ok
    ).toBe(false);
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: true } },
      }).ok
    ).toBe(true);
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: false } },
      }).ok
    ).toBe(false);
  });

  it("rejects invalid price, period, and provider", () => {
    const base = {
      systemEnabled: true,
      enforcementEnabled: false,
      acceptingPayments: false,
      currency: "TZS",
      provider: "none",
    };
    expect(validatePaymentSettingsUpdate({ ...base, monthlyPrice: 1, periodDays: 30 }).reason).toBe(
      "invalid_monthly_price"
    );
    expect(validatePaymentSettingsUpdate({ ...base, monthlyPrice: 0, periodDays: 30 }).reason).toBe(
      "invalid_monthly_price"
    );
    expect(validatePaymentSettingsUpdate({ ...base, monthlyPrice: -5000, periodDays: 30 }).reason).toBe(
      "invalid_monthly_price"
    );
    expect(validatePaymentSettingsUpdate({ ...base, monthlyPrice: 5000, periodDays: 0 }).reason).toBe(
      "invalid_period_days"
    );
    expect(
      validatePaymentSettingsUpdate({
        ...base,
        monthlyPrice: 5000,
        periodDays: 30,
        provider: "mpesa",
      }).reason
    ).toBe("invalid_provider");
  });

  it("defines payment audit actions", () => {
    expect(ADMIN_AUDIT_ACTIONS.PAYMENT_SETTINGS_CHANGED).toBe(
      "PAYMENT_SETTINGS_CHANGED"
    );
    expect(ADMIN_AUDIT_ACTIONS.PAYMENT_REFUNDED).toBe("PAYMENT_REFUNDED");
    expect(ADMIN_AUDIT_ACTIONS.SUBSCRIPTION_MANUAL_EXTENSION).toBe(
      "SUBSCRIPTION_MANUAL_EXTENSION"
    );
  });

  it("builds an audit metadata snapshot without secrets", () => {
    const metadata = buildPaymentSettingsAuditMetadata(
      { enforcementEnabled: false, monthlyPrice: 5000 },
      {
        systemEnabled: true,
        enforcementEnabled: true,
        acceptingPayments: false,
        monthlyPrice: 6000,
        currency: "TZS",
        periodDays: 30,
        provider: "none",
      }
    );
    expect(metadata.previousEnforcementEnabled).toBe(false);
    expect(metadata.monthlyPrice).toBe(6000);
    expect(JSON.stringify(metadata)).not.toMatch(/secret|token|api[_-]?key/i);
  });
});

describe("revenue", () => {
  const payments = [
    { status: "SUCCESS", amount: 5000, paidAt: "2026-09-25T08:00:00.000+03:00" },
    { status: "SUCCESS", amount: 5000, paidAt: "2026-09-22T08:00:00.000+03:00" },
    { status: "SUCCESS", amount: 5000, paidAt: "2026-09-01T08:00:00.000+03:00" },
    { status: "PENDING", amount: 5000, paidAt: "2026-09-25T08:00:00.000+03:00" },
    { status: "FAILED", amount: 5000, paidAt: "2026-09-25T08:00:00.000+03:00" },
    { status: "CANCELLED", amount: 5000, paidAt: "2026-09-25T08:00:00.000+03:00" },
    { status: "EXPIRED", amount: 5000, paidAt: "2026-09-25T08:00:00.000+03:00" },
    { status: "REFUNDED", amount: 5000, paidAt: "2026-09-25T08:00:00.000+03:00" },
  ];

  it("counts only SUCCESS payments as revenue", () => {
    expect(paymentCountsAsRevenue({ status: "SUCCESS" })).toBe(true);
    expect(paymentCountsAsRevenue({ status: "REFUNDED" })).toBe(false);
    expect(paymentCountsAsRevenue({ status: "PENDING" })).toBe(false);
    const summary = summarizePaymentRevenue(payments, NOW);
    expect(summary.today).toBe(5000);
    expect(summary.week).toBe(10000);
    expect(summary.month).toBe(15000);
    expect(summary.allTime).toBe(15000);
  });

  it("strips raw webhook fields from admin payment views", () => {
    expect(
      sanitizeAdminPayment({
        paymentId: "p1",
        tenantId: "t1",
        amount: 5000,
        rawStatus: "ok",
        webhookSecret: "secret",
        status: "SUCCESS",
      })
    ).toMatchObject({ paymentId: "p1", amount: 5000 });
    expect(
      JSON.stringify(
        sanitizeAdminPayment({
          paymentId: "p1",
          webhookSecret: "secret",
          rawPayload: { key: "x" },
        })
      )
    ).not.toContain("secret");
  });

  it("filters payments by status, method, tenant, and references", () => {
    const payment = {
      status: "SUCCESS",
      method: "mpesa",
      tenantId: "tenant-a",
      merchantRef: "mer-1",
      providerRef: "prov-9",
      createdAt: "2026-09-25T08:00:00.000Z",
    };
    expect(paymentMatchesFilters(payment, { status: "SUCCESS", method: "mpesa" })).toBe(true);
    expect(paymentMatchesFilters(payment, { status: "FAILED" })).toBe(false);
    expect(paymentMatchesFilters(payment, { tenantId: "tenant-a" })).toBe(true);
    expect(paymentMatchesFilters(payment, { providerRef: "prov-9" })).toBe(true);
  });
});
