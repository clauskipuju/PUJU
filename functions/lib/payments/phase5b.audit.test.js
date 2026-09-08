import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PAYMENT_SYSTEM_DEFAULTS } from "./constants.js";
import {
  evaluateProtectedContactAccess,
  isPaidContactEntitlementValid,
} from "./contactAccess.js";
import { evaluatePayToConnectUnlock, runPayToConnectFlow } from "./payToConnect.js";
import { createMockTestProvider } from "./providers/mock.js";
import { getPaymentProvider } from "./providers/registry.js";
import { getServerPaymentProvider } from "./providers/serverRegistry.js";
import {
  assertLockedResponseHasNoContact,
  evaluateListingContactAccess,
} from "./reveal.js";
import { SENSITIVE_LISTING_CONTACT_FIELDS } from "../../../src/utils/payments/listingContacts.js";

const SETTINGS = { ...PAYMENT_SYSTEM_DEFAULTS };
const NOW = Date.parse("2026-09-25T09:00:00.000Z");
const HOUSE_B = { id: "house-b", ownerId: "owner-b" };
const CONTACT = { phone: "0755111111", whatsapp: "0755222222", email: "secret@example.com" };
const OWNER_ROLE = "Mmiliki wa Nyumba";
const AGENT_ROLE = "Dalali";

const CONTACT_ALIASES = [
  ...SENSITIVE_LISTING_CONTACT_FIELDS,
  "email",
  "owner_email",
  "mobile",
  "msisdn",
];

function lockedHasNoContact(result) {
  const json = JSON.stringify(result);
  return (
    assertLockedResponseHasNoContact(result) &&
    CONTACT_ALIASES.every((field) => !(field in result)) &&
    !/0755|0712|secret@|wa\.me|tel:/i.test(json)
  );
}

describe("Phase 5B Pay-to-Connect audit", () => {
  it("keeps production flags and registries free of the mock provider", () => {
    expect(PAYMENT_SYSTEM_DEFAULTS).toMatchObject({
      provider: "none",
      acceptingPayments: false,
      enforcementEnabled: false,
    });
    expect(getPaymentProvider("none").name).toBe("none");
    expect(getPaymentProvider("mock-test").configured).toBe(false);
    expect(getServerPaymentProvider("mock-test").name).toBe("unknown");
    expect(readFileSync(resolve("functions/lib/payments/providers/registry.js"), "utf8")).not.toMatch(
      /mock/i
    );
    expect(
      readFileSync(resolve("functions/lib/payments/providers/serverRegistry.js"), "utf8")
    ).not.toMatch(/mock/i);
    expect(readFileSync(resolve("functions/index.js"), "utf8")).not.toMatch(/createMockTestProvider|payToConnect/);
  });

  it("A/B. allows owners and agents to view their own listing without payment", () => {
    for (const [uid, role] of [
      ["owner-a", OWNER_ROLE],
      ["agent-a", AGENT_ROLE],
    ]) {
      const unlock = evaluatePayToConnectUnlock({
        settings: SETTINGS,
        house: { id: "own", ownerId: uid },
        listingContact: CONTACT,
        caller: { uid, role, isAdmin: false, subscription: null },
        nowMs: NOW,
      });
      expect(unlock.locked).toBe(false);
      expect(unlock.chatAllowed).toBe(true);
      expect(unlock.phone).toBe("0755111111");
    }
  });

  it("C/D. locks foreign listings for owners and agents without entitlement", () => {
    for (const role of [OWNER_ROLE, AGENT_ROLE]) {
      const result = evaluateListingContactAccess({
        settings: SETTINGS,
        house: HOUSE_B,
        listingContact: CONTACT,
        caller: { uid: "owner-a", role, isAdmin: false, subscription: null },
        nowMs: NOW,
      });
      expect(result.locked).toBe(true);
      expect(lockedHasNoContact(result)).toBe(true);
    }
  });

  it("5. valid entitlement unlocks phone, WhatsApp, and chat", async () => {
    const adapter = createMockTestProvider();
    await adapter.createCheckout({ paymentId: "pay-valid", scriptedStatus: "SUCCESS" });
    const result = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-valid",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT,
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
      now: new Date(NOW),
    });
    expect(result.unlock).toMatchObject({
      locked: false,
      chatAllowed: true,
      phone: "0755111111",
      whatsapp: "0755222222",
    });
  });

  it("10. requires ACTIVE, future expiry, non-empty paymentId, and auth uid", () => {
    expect(
      isPaidContactEntitlementValid(
        { status: "ACTIVE", expiresAt: new Date(NOW + 86400000), paymentId: "pay-1" },
        NOW
      )
    ).toBe(true);
    expect(
      isPaidContactEntitlementValid(
        { status: "PENDING", expiresAt: new Date(NOW + 86400000), paymentId: "pay-1" },
        NOW
      )
    ).toBe(false);
    expect(
      isPaidContactEntitlementValid(
        { status: "ACTIVE", expiresAt: new Date(NOW - 1000), paymentId: "pay-1" },
        NOW
      )
    ).toBe(false);
    expect(
      isPaidContactEntitlementValid(
        { status: "ACTIVE", expiresAt: new Date(NOW + 86400000), paymentId: "" },
        NOW
      )
    ).toBe(false);

    const stolen = evaluateProtectedContactAccess({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        subscription: {
          status: "ACTIVE",
          expiresAt: new Date(NOW + 86400000),
          paymentId: "pay-victim",
        },
      },
      house: HOUSE_B,
      listingId: "house-b",
      clientInput: { userId: "owner-b", ownerId: "owner-a" },
      nowMs: NOW,
    });
    expect(stolen.allowed).toBe(false);
    expect(stolen.entitlement.userId).toBe("owner-a");
  });

  it("12. locked reveal responses omit contact aliases", () => {
    const result = evaluateListingContactAccess({
      settings: SETTINGS,
      house: { ...HOUSE_B, phone: "0712000000", ownerEmail: "secret@example.com" },
      listingContact: CONTACT,
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
      nowMs: NOW,
    });
    expect(lockedHasNoContact(result)).toBe(true);
    expect(Object.keys(result).sort()).toEqual([
      "acceptingPayments",
      "currency",
      "expiresAt",
      "locked",
      "periodDays",
      "price",
    ]);
  });
});
