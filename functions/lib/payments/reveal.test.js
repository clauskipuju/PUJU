import { describe, expect, it } from "vitest";
import {
  assertLockedResponseHasNoContact,
  evaluateListingContactAccess,
} from "./reveal.js";
import { createTenantPaymentDecision } from "./provider.js";

const SETTINGS = {
  systemEnabled: true,
  enforcementEnabled: false,
  acceptingPayments: false,
  monthlyPrice: 5000,
  currency: "TZS",
  periodDays: 30,
  provider: "none",
};

const HOUSE = { ownerId: "owner-a", phone: "0712000000", whatsapp: "0712000000" };
const NOW = Date.parse("2026-09-25T09:00:00.000Z");

describe("revealListingContact access", () => {
  it("allows existing free behavior when enforcement is OFF", () => {
    const result = evaluateListingContactAccess({
      settings: SETTINGS,
      house: HOUSE,
      caller: null,
      nowMs: NOW,
    });
    expect(result).toEqual({
      locked: false,
      phone: "0712000000",
      whatsapp: "0712000000",
    });
  });

  it("locks a tenant without a subscription when enforcement is ON", () => {
    const result = evaluateListingContactAccess({
      settings: { ...SETTINGS, enforcementEnabled: true },
      house: HOUSE,
      caller: { uid: "tenant-a", isAdmin: false, subscription: null },
      nowMs: NOW,
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
    expect(result).toEqual({
      locked: true,
      price: 5000,
      currency: "TZS",
      periodDays: 30,
      acceptingPayments: false,
      expiresAt: null,
    });
  });

  it("unlocks an ACTIVE subscription with a future expiry", () => {
    const result = evaluateListingContactAccess({
      settings: { ...SETTINGS, enforcementEnabled: true },
      house: HOUSE,
      listingContact: { phone: "0755000000", whatsapp: "0755000000" },
      caller: {
        uid: "tenant-a",
        isAdmin: false,
        subscription: {
          status: "ACTIVE",
          expiresAt: new Date("2026-10-05T09:00:00.000Z"),
          paymentId: "pay-tenant-a",
        },
      },
      nowMs: NOW,
    });
    expect(result).toEqual({
      locked: false,
      phone: "0755000000",
      whatsapp: "0755000000",
    });
  });

  it("locks an ACTIVE subscription that has already expired", () => {
    const result = evaluateListingContactAccess({
      settings: { ...SETTINGS, enforcementEnabled: true },
      house: HOUSE,
      caller: {
        uid: "tenant-a",
        isAdmin: false,
        subscription: {
          status: "ACTIVE",
          expiresAt: new Date("2026-09-01T09:00:00.000Z"),
        },
      },
      nowMs: NOW,
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("locks PENDING, EXPIRED, and REFUNDED subscriptions when enforcement is ON", () => {
    for (const status of ["PENDING", "EXPIRED", "REFUNDED"]) {
      const result = evaluateListingContactAccess({
        settings: { ...SETTINGS, enforcementEnabled: true },
        house: HOUSE,
        caller: {
          uid: "tenant-a",
          isAdmin: false,
          subscription: {
            status,
            expiresAt: new Date("2026-10-05T09:00:00.000Z"),
          },
        },
        nowMs: NOW,
      });
      expect(result.locked).toBe(true);
      expect(assertLockedResponseHasNoContact(result)).toBe(true);
    }
  });

  it("lets the listing owner and an admin access contact when enforcement is ON", () => {
    const owner = evaluateListingContactAccess({
      settings: { ...SETTINGS, enforcementEnabled: true },
      house: HOUSE,
      caller: { uid: "owner-a", isAdmin: false, subscription: null },
      nowMs: NOW,
    });
    const admin = evaluateListingContactAccess({
      settings: { ...SETTINGS, enforcementEnabled: true },
      house: HOUSE,
      caller: { uid: "admin-a", isAdmin: true, subscription: null },
      nowMs: NOW,
    });
    expect(owner.locked).toBe(false);
    expect(admin.locked).toBe(false);
  });
});

describe("createTenantPayment foundation", () => {
  it("does not create a fake SUCCESS charge while provider is none", () => {
    expect(createTenantPaymentDecision(SETTINGS)).toEqual({
      status: "UNAVAILABLE",
      reason: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    });
  });
});
