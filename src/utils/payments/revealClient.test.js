import { describe, expect, it } from "vitest";
import { evaluateListingContactAccess } from "../../../functions/lib/payments/reveal.js";
import { isListingPublisherRole } from "../../../functions/lib/policy.js";

describe("display contact fallback", () => {
  it("does not unlock from a frontend paid flag when enforcement is on", () => {
    const result = evaluateListingContactAccess({
      settings: {
        enforcementEnabled: true,
        monthlyPrice: 5000,
        currency: "TZS",
        periodDays: 30,
        acceptingPayments: false,
      },
      house: { ownerId: "owner-a", phone: "0712" },
      caller: {
        uid: "tenant-a",
        isAdmin: false,
        paid: true,
        subscription: null,
      },
      nowMs: Date.now(),
    });
    expect(result.locked).toBe(true);
    expect(result.phone).toBeUndefined();
  });

  it("does not treat a publisher as entitled from a client paid flag", () => {
    expect(isListingPublisherRole("Mmiliki wa Nyumba")).toBe(true);
    const result = evaluateListingContactAccess({
      settings: {
        enforcementEnabled: false,
        monthlyPrice: 5000,
        currency: "TZS",
        periodDays: 30,
        acceptingPayments: false,
      },
      house: { id: "house-b", ownerId: "owner-b", phone: "0712" },
      caller: {
        uid: "owner-a",
        role: "Mmiliki wa Nyumba",
        isAdmin: false,
        paid: true,
        subscription: null,
      },
      clientInput: { userId: "owner-b", listingId: "house-b", paid: true },
      nowMs: Date.now(),
    });
    expect(result.locked).toBe(true);
    expect(result.phone).toBeUndefined();
  });
});
