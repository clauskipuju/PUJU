import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAYMENT_SETTINGS,
  formatSubscriptionPrice,
  normalizeAdminProvider,
  resolveChargeAmount,
  sanitizePublicPaymentSettings,
  validatePaymentSettingsUpdate,
} from "./settings.js";

describe("payment settings", () => {
  it("allows naming ClickPesa without treating azampay as live", () => {
    expect(normalizeAdminProvider("clickpesa")).toBe("clickpesa");
    expect(normalizeAdminProvider("azampay")).toBe("none");
  });

  it("defaults to Phase 1 safe values", () => {
    expect(DEFAULT_PAYMENT_SETTINGS).toEqual({
      systemEnabled: true,
      enforcementEnabled: false,
      acceptingPayments: false,
      monthlyPrice: 5000,
      currency: "TZS",
      periodDays: 30,
      provider: "none",
    });
  });

  it("exposes public configuration without trusting missing fields", () => {
    expect(sanitizePublicPaymentSettings({})).toMatchObject({
      enforcementEnabled: false,
      acceptingPayments: false,
      monthlyPrice: 5000,
      provider: "none",
    });
  });

  it("formats the admin-configured price instead of a hardcoded 5000 in UI helpers", () => {
    expect(formatSubscriptionPrice({ monthlyPrice: 7500, currency: "TZS", periodDays: 30 }).label).toBe(
      "TZS 7,500 / 30"
    );
  });

  it("ignores a client-supplied amount of 1 TZS", () => {
    expect(
      resolveChargeAmount(
        { monthlyPrice: 5000, currency: "TZS", periodDays: 30 },
        1
      )
    ).toEqual({
      amount: 5000,
      currency: "TZS",
      plan: "tenant_monthly",
      periodDays: 30,
    });
  });

  it("rejects a 1 TZS monthly price spoof", () => {
    expect(
      validatePaymentSettingsUpdate({
        systemEnabled: true,
        enforcementEnabled: false,
        acceptingPayments: false,
        monthlyPrice: 1,
        currency: "TZS",
        periodDays: 30,
        provider: "none",
      }).reason
    ).toBe("invalid_monthly_price");
  });

  it("rejects invalid admin updates", () => {
    expect(
      validatePaymentSettingsUpdate({
        systemEnabled: true,
        enforcementEnabled: false,
        acceptingPayments: false,
        monthlyPrice: 5000,
        currency: "USD",
        periodDays: 30,
        provider: "none",
      }).reason
    ).toBe("invalid_currency");
    expect(
      validatePaymentSettingsUpdate({
        systemEnabled: true,
        enforcementEnabled: false,
        acceptingPayments: false,
        monthlyPrice: 5000,
        currency: "TZS",
        periodDays: 30,
        provider: "azampay",
      }).reason
    ).toBe("invalid_provider");
    expect(
      validatePaymentSettingsUpdate({
        systemEnabled: true,
        enforcementEnabled: false,
        acceptingPayments: false,
        monthlyPrice: 5000,
        currency: "TZS",
        periodDays: 30,
        provider: "selcom",
      }).ok
    ).toBe(true);
    expect(
      validatePaymentSettingsUpdate({
        systemEnabled: true,
        enforcementEnabled: false,
        acceptingPayments: false,
        monthlyPrice: 5000,
        currency: "TZS",
        periodDays: 30,
        provider: "clickpesa",
      }).ok
    ).toBe(true);
  });

  it("accepts a valid admin settings payload", () => {
    const parsed = validatePaymentSettingsUpdate({
      systemEnabled: true,
      enforcementEnabled: false,
      acceptingPayments: false,
      monthlyPrice: 5000,
      currency: "TZS",
      periodDays: 30,
      provider: "none",
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.settings.monthlyPrice).toBe(5000);
  });
});
