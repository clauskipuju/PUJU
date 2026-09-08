import { describe, expect, it } from "vitest";
import {
  buildContactAccessEntitlement,
  evaluateProtectedContactAccess,
  isListingPublisherRole,
} from "./contactAccess.js";
import {
  assertLockedResponseHasNoContact,
  evaluateListingContactAccess,
} from "./reveal.js";
import { omitSensitiveContactFromListing } from "../../../src/utils/payments/listingContacts.js";

const SETTINGS = {
  systemEnabled: true,
  enforcementEnabled: false,
  acceptingPayments: false,
  monthlyPrice: 5000,
  currency: "TZS",
  periodDays: 30,
  provider: "none",
};

const OWNER_ROLE = "Mmiliki wa Nyumba";
const AGENT_ROLE = "Dalali";
const TENANT_ROLE = "Mpangaji";
const NOW = Date.parse("2026-09-25T09:00:00.000Z");
const FUTURE = new Date("2026-10-05T09:00:00.000Z");
const PAST = new Date("2026-09-01T09:00:00.000Z");

const HOUSE_A = {
  id: "house-a",
  ownerId: "owner-a",
  phone: "0712000000",
  whatsapp: "0712000000",
};
const HOUSE_B = {
  id: "house-b",
  ownerId: "owner-b",
  phone: "0755000000",
  whatsapp: "0755000000",
};

function activeSubscription(overrides = {}) {
  return {
    status: "ACTIVE",
    expiresAt: FUTURE,
    paymentId: "pay-owner-a",
    startedAt: new Date("2026-09-05T09:00:00.000Z"),
    ...overrides,
  };
}

function reveal(overrides = {}) {
  return evaluateListingContactAccess({
    settings: SETTINGS,
    house: HOUSE_B,
    listingContact: { phone: "0755111111", whatsapp: "0755222222" },
    nowMs: NOW,
    ...overrides,
  });
}

describe("publisher contact access", () => {
  it("A. allows an owner viewing their own listing", () => {
    const result = reveal({
      house: HOUSE_A,
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.locked).toBe(false);
    expect(result.phone).toBe("0755111111");
    expect(evaluateProtectedContactAccess({
      caller: { uid: "owner-a", role: OWNER_ROLE },
      house: HOUSE_A,
      listingId: "house-a",
      nowMs: NOW,
    }).allowed).toBe(true);
  });

  it("B. allows an agent viewing their own listing", () => {
    const result = reveal({
      house: { ...HOUSE_A, ownerId: "agent-a" },
      caller: { uid: "agent-a", role: AGENT_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.locked).toBe(false);
    expect(result.whatsapp).toBe("0755222222");
  });

  it("C. denies an owner viewing another owner's listing without payment", () => {
    const result = reveal({
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("D. denies an agent viewing another owner's listing without payment", () => {
    const result = reveal({
      caller: { uid: "agent-a", role: AGENT_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("E. allows an owner with a valid paid entitlement", () => {
    const result = reveal({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        isAdmin: false,
        subscription: activeSubscription(),
      },
    });
    expect(result).toEqual({
      locked: false,
      phone: "0755111111",
      whatsapp: "0755222222",
    });
  });

  it("F. allows an agent with a valid paid entitlement", () => {
    const result = reveal({
      caller: {
        uid: "agent-a",
        role: AGENT_ROLE,
        isAdmin: false,
        subscription: activeSubscription({ paymentId: "pay-agent-a" }),
      },
    });
    expect(result.locked).toBe(false);
    expect(result.phone).toBe("0755111111");
  });

  it("G. denies an expired entitlement", () => {
    const result = reveal({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        isAdmin: false,
        subscription: activeSubscription({ expiresAt: PAST }),
      },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("H. denies cancelled or invalid entitlements", () => {
    for (const status of ["CANCELLED", "PENDING", "REFUNDED", "EXPIRED", "FAILED"]) {
      const result = reveal({
        caller: {
          uid: "agent-a",
          role: AGENT_ROLE,
          isAdmin: false,
          subscription: activeSubscription({ status }),
        },
      });
      expect(result.locked).toBe(true);
      expect(assertLockedResponseHasNoContact(result)).toBe(true);
    }
  });

  it("I. denies unauthenticated users for protected contact access", () => {
    const decision = evaluateProtectedContactAccess({
      caller: null,
      house: HOUSE_B,
      listingId: "house-b",
      nowMs: NOW,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("unauthenticated");
    expect(isListingPublisherRole(TENANT_ROLE)).toBe(false);
  });

  it("J. denies a listingId swap onto a listing the caller does not own", () => {
    const decision = evaluateProtectedContactAccess({
      caller: { uid: "owner-a", role: OWNER_ROLE, subscription: null },
      house: HOUSE_B,
      listingId: "house-b",
      clientInput: { listingId: "house-a", ownerId: "owner-a" },
      nowMs: NOW,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("listing_mismatch");

    const result = reveal({
      house: HOUSE_B,
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
      clientInput: { listingId: "house-a", houseId: "house-a" },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("K. denies a client-supplied userId that does not match auth", () => {
    const decision = evaluateProtectedContactAccess({
      caller: { uid: "owner-b", role: OWNER_ROLE, subscription: null },
      house: HOUSE_A,
      listingId: "house-a",
      clientInput: { userId: "owner-a" },
      nowMs: NOW,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("user_mismatch");
  });

  it("L. ignores client-provided payment status", () => {
    const decision = evaluateProtectedContactAccess({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        subscription: { status: "EXPIRED", expiresAt: PAST },
      },
      house: HOUSE_B,
      listingId: "house-b",
      clientInput: { paid: true, status: "ACTIVE", paymentId: "pay-fake" },
      nowMs: NOW,
    });
    expect(decision.allowed).toBe(false);

    const result = reveal({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        isAdmin: false,
        paid: true,
        subscription: { status: "CANCELLED", expiresAt: FUTURE },
      },
      clientInput: { status: "ACTIVE", paid: true },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("M. strips phone and WhatsApp from bulk/search listing objects", () => {
    const leaked = omitSensitiveContactFromListing({
      id: "house-b",
      title: "Room",
      ownerId: "owner-b",
      phone: "0755000000",
      whatsapp: "0755000000",
      ownerPhone: "0712",
      ownerWhatsApp: "0712",
      housePhone: "0712",
      houseWhatsApp: "0712",
      ownerEmail: "secret@example.com",
    });
    expect(leaked).toEqual({
      id: "house-b",
      title: "Room",
      ownerId: "owner-b",
    });
    expect(leaked.phone).toBeUndefined();
    expect(leaked.whatsapp).toBeUndefined();
  });

  it("I. denies PENDING and FAILED payments for foreign listings", () => {
    for (const status of ["PENDING", "FAILED"]) {
      const result = reveal({
        caller: {
          uid: "owner-a",
          role: OWNER_ROLE,
          isAdmin: false,
          subscription: activeSubscription({ status }),
        },
      });
      expect(result.locked).toBe(true);
      expect(assertLockedResponseHasNoContact(result)).toBe(true);
    }
  });

  it("K. denies paid=true without a server subscription", () => {
    const result = reveal({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        isAdmin: false,
        paid: true,
        subscription: null,
      },
      clientInput: { paid: true, paymentStatus: "SUCCESS" },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("L. ignores a client-supplied Owner or Agent role", () => {
    const result = reveal({
      caller: {
        uid: "owner-a",
        role: TENANT_ROLE,
        isAdmin: false,
        subscription: null,
      },
      clientInput: { role: OWNER_ROLE },
    });
    expect(result.locked).toBe(false);
    expect(
      evaluateProtectedContactAccess({
        caller: { uid: "owner-a", role: TENANT_ROLE, subscription: null },
        house: HOUSE_B,
        listingId: "house-b",
        clientInput: { role: OWNER_ROLE, isOwner: true, isAgent: true },
        nowMs: NOW,
      }).allowed
    ).toBe(false);
  });

  it("M. ignores a client-supplied ownerId", () => {
    const decision = evaluateProtectedContactAccess({
      caller: { uid: "owner-a", role: OWNER_ROLE, subscription: null },
      house: HOUSE_B,
      listingId: "house-b",
      clientInput: { ownerId: "owner-a" },
      nowMs: NOW,
    });
    expect(decision.allowed).toBe(false);
  });

  it("N. ignores a client-supplied userId that matches the victim", () => {
    const result = reveal({
      house: HOUSE_B,
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
      clientInput: { userId: "owner-a" },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("O. ignores a client-supplied paymentId and denies a missing server paymentId", () => {
    const missing = evaluateProtectedContactAccess({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        subscription: { status: "ACTIVE", expiresAt: FUTURE, paymentId: "" },
      },
      house: HOUSE_B,
      listingId: "house-b",
      clientInput: { paymentId: "pay-owner-a" },
      nowMs: NOW,
    });
    expect(missing.allowed).toBe(false);

    const fake = reveal({
      caller: {
        uid: "owner-a",
        role: OWNER_ROLE,
        isAdmin: false,
        subscription: { status: "ACTIVE", expiresAt: FUTURE, paymentId: "" },
      },
      clientInput: { paymentId: "pay-fake", providerRef: "SELCOM-FAKE" },
    });
    expect(fake.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(fake)).toBe(true);
  });

  it("S. keeps unauthorized HouseDetails reveal responses free of contact fields", () => {
    const result = reveal({
      caller: { uid: "owner-a", role: OWNER_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/0755|0712|phone|whatsapp/i);
  });

  it("V. does not return a WhatsApp number when access is denied", () => {
    const result = reveal({
      caller: { uid: "agent-a", role: AGENT_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.whatsapp).toBeUndefined();
    expect("whatsapp" in result).toBe(false);
  });

  it("keeps tenant free access when enforcement is off", () => {
    const result = reveal({
      caller: { uid: "tenant-a", role: TENANT_ROLE, isAdmin: false, subscription: null },
    });
    expect(result.locked).toBe(false);
    expect(result.phone).toBe("0755111111");
  });

  it("builds a server-authoritative entitlement from the existing subscription", () => {
    expect(
      buildContactAccessEntitlement({
        userId: "owner-a",
        listingId: "house-b",
        subscription: activeSubscription(),
        nowMs: NOW,
      })
    ).toMatchObject({
      userId: "owner-a",
      listingId: "house-b",
      accessType: "subscription",
      paymentId: "pay-owner-a",
      status: "ACTIVE",
      active: true,
    });
  });
});
