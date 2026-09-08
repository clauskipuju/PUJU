import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PAYMENT_SYSTEM_DEFAULTS } from "../../../functions/lib/payments/constants.js";
import {
  assertLockedResponseHasNoContact,
  evaluateListingContactAccess,
} from "../../../functions/lib/payments/reveal.js";
import { evaluateClickpesaLiveGate } from "../../../functions/lib/payments/providers/clickpesaLiveGate.js";
import { createClickpesaProvider } from "../../../functions/lib/payments/providers/clickpesa.js";
import { filterAndSortListings } from "../listingDisplay.js";
import { toPublicListings } from "../latestListings.js";
import { selectFeaturedHouses } from "../cms/homeCms.js";
import { loadAccessibleFavoriteHouses } from "../favorites.js";
import { MODERATION_STATUSES } from "../moderation/result.js";
import {
  omitOwnerContactFromOffer,
  omitSensitiveContactFromListing,
  publicHouseOmitsSensitiveContact,
  SENSITIVE_LISTING_CONTACT_FIELDS,
} from "./listingContacts.js";

const NOW = Date.parse("2026-09-25T09:00:00.000Z");
const HOUSE = { id: "house-b", ownerId: "owner-b", title: "Room" };
const CONTACT = { phone: "0755111111", whatsapp: "0755222222" };

describe("Phase 6G public house contact leak remediation", () => {
  it("treats any sensitive contact key as unsafe on a public house document", () => {
    expect(publicHouseOmitsSensitiveContact({ title: "Room" })).toBe(true);
    for (const field of SENSITIVE_LISTING_CONTACT_FIELDS) {
      expect(publicHouseOmitsSensitiveContact({ title: "Room", [field]: "x" })).toBe(
        false
      );
    }
  });

  it("strips phone, whatsapp, and contact aliases from public listings", () => {
    const cleaned = omitSensitiveContactFromListing({
      id: "h1",
      title: "Room",
      phone: "0712000000",
      whatsapp: "0755000000",
      phoneNumber: "0712000000",
      contactNumber: "0712000000",
      contact: "0712000000",
      mobile: "0712000000",
      email: "secret@example.com",
      msisdn: "255712000000",
      owner_email: "secret@example.com",
      price: 100000,
    });
    expect(cleaned).toEqual({ id: "h1", title: "Room", price: 100000 });
    expect(publicHouseOmitsSensitiveContact(cleaned)).toBe(true);
  });

  it("does not expose contact fields in search, latest, featured, or favorites", async () => {
    const dirty = {
      id: "a1",
      title: "Approved",
      type: "Apartment",
      moderationStatus: MODERATION_STATUSES.APPROVED,
      createdAt: new Date("2026-08-19T08:00:00.000Z"),
      phone: "0712000000",
      whatsapp: "0755000000",
      phoneNumber: "0712000000",
      ownerEmail: "secret@example.com",
    };

    const search = filterAndSortListings({ houses: [dirty], search: "approved" });
    expect(search[0].phone).toBeUndefined();
    expect(search[0].whatsapp).toBeUndefined();
    expect(search[0].phoneNumber).toBeUndefined();

    const latest = toPublicListings([dirty]);
    expect(latest[0].phone).toBeUndefined();
    expect(latest[0].whatsapp).toBeUndefined();

    const featured = selectFeaturedHouses([dirty], ["a1"]);
    expect(featured[0].phone).toBeUndefined();
    expect(featured[0].whatsapp).toBeUndefined();

    const favorites = await loadAccessibleFavoriteHouses(["a1"], async () => dirty);
    expect(favorites[0].phone).toBeUndefined();
    expect(favorites[0].whatsapp).toBeUndefined();
  });

  it("locks unauthorized callers and never returns contact fields", () => {
    const locked = evaluateListingContactAccess({
      settings: { ...PAYMENT_SYSTEM_DEFAULTS, enforcementEnabled: true },
      house: { ...HOUSE, phone: "0712000000" },
      listingContact: CONTACT,
      caller: { uid: "tenant-a", role: "Mpangaji", isAdmin: false, subscription: null },
      clientInput: {
        phone: "0700000000",
        whatsapp: "0700000000",
        paid: true,
        status: "SUCCESS",
      },
      nowMs: NOW,
    });
    expect(locked.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(locked)).toBe(true);
    expect(locked.phone).toBeUndefined();
    expect(locked.whatsapp).toBeUndefined();
  });

  it("does not unlock from client-supplied phone or whatsapp", () => {
    const result = evaluateListingContactAccess({
      settings: { ...PAYMENT_SYSTEM_DEFAULTS, enforcementEnabled: true },
      house: HOUSE,
      listingContact: null,
      caller: { uid: "tenant-a", role: "Mpangaji", isAdmin: false, subscription: null },
      clientInput: {
        phone: CONTACT.phone,
        whatsapp: CONTACT.whatsapp,
        phoneNumber: CONTACT.phone,
        paid: true,
      },
      nowMs: NOW,
    });
    expect(result.locked).toBe(true);
    expect(assertLockedResponseHasNoContact(result)).toBe(true);
  });

  it("still reveals contact for authorized callers through listingContacts", () => {
    const unlocked = evaluateListingContactAccess({
      settings: { ...PAYMENT_SYSTEM_DEFAULTS, enforcementEnabled: true },
      house: HOUSE,
      listingContact: CONTACT,
      caller: {
        uid: "tenant-a",
        role: "Mpangaji",
        isAdmin: false,
        subscription: {
          status: "ACTIVE",
          expiresAt: new Date("2026-10-25T09:00:00.000Z"),
          paymentId: "pay-1",
        },
      },
      nowMs: NOW,
    });
    expect(unlocked).toEqual({
      locked: false,
      phone: CONTACT.phone,
      whatsapp: CONTACT.whatsapp,
    });
  });

  it("lets the listing owner reveal contact without a subscription", () => {
    const owner = evaluateListingContactAccess({
      settings: { ...PAYMENT_SYSTEM_DEFAULTS, enforcementEnabled: true },
      house: HOUSE,
      listingContact: CONTACT,
      caller: { uid: "owner-b", role: "Mmiliki wa Nyumba", isAdmin: false },
      nowMs: NOW,
    });
    expect(owner.locked).toBe(false);
    expect(owner.phone).toBe(CONTACT.phone);
  });

  it("strips listing contact from offer objects including legacy aliases", () => {
    const offer = omitOwnerContactFromOffer({
      id: "offer-1",
      houseId: "house-b",
      message: "Karibu",
      housePhone: "0755000000",
      houseWhatsApp: "0755000000",
      phone: "0712000000",
      whatsapp: "0712000000",
      phoneNumber: "0712000000",
      contact: "0712000000",
      ownerEmail: "secret@example.com",
    });
    expect(offer).toEqual({
      id: "offer-1",
      houseId: "house-b",
      message: "Karibu",
    });
    expect(JSON.stringify(offer)).not.toMatch(/0755|0712|secret@/i);
  });

  it("keeps payment flags disabled and makes no ClickPesa HTTP during these checks", async () => {
    expect(PAYMENT_SYSTEM_DEFAULTS).toMatchObject({
      provider: "none",
      acceptingPayments: false,
      enforcementEnabled: false,
    });
    expect(
      evaluateClickpesaLiveGate({
        env: {},
        settings: PAYMENT_SYSTEM_DEFAULTS,
      }).allowed
    ).toBe(false);

    const fetchImpl = vi.fn();
    const provider = createClickpesaProvider({
      env: {},
      settings: PAYMENT_SYSTEM_DEFAULTS,
      fetchImpl,
    });
    await provider.createCheckout({ amount: "5000", orderReference: "pujuorderref1" });
    await provider.queryStatus({ merchantRef: "pujuorderref1" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not fall back to houses phone fields in the client reveal helper", () => {
    const revealClient = readFileSync(
      resolve("src/utils/payments/revealClient.js"),
      "utf8"
    );
    expect(revealClient).toContain("Do not fall back to houses/{id}");
    expect(revealClient).not.toMatch(/getDoc\(doc\(db,\s*["']houses["']/);
  });
});
