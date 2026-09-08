import { describe, expect, it } from "vitest";
import {
  LEGACY_CLASS,
  classifyLegacyHouse,
  isLegacyUnmoderatedListing,
  migrationCandidatesFromLegacy,
  summarizeHouseModeration,
  toLegacyAuditRecord,
} from "./legacyHouses.js";
import { listingStatusMessageKey } from "./listingModeration.js";

describe("legacy house classification", () => {
  it("treats missing moderationStatus as legacy", () => {
    expect(isLegacyUnmoderatedListing({ title: "Room" })).toBe(true);
    expect(isLegacyUnmoderatedListing({ moderationStatus: "approved" })).toBe(false);
    expect(listingStatusMessageKey({ title: "Room" })).toBe("houses.statusLegacy");
  });

  it("classifies a complete property as legitimate", () => {
    expect(
      classifyLegacyHouse({
        id: "h1",
        title: "Apartment in Mikocheni",
        type: "Apartment",
        price: 500000,
        rooms: 2,
        bathrooms: 1,
        description: "Two bedroom apartment near a school.",
        images: ["https://example.com/a.jpg"],
        ownerId: "owner-1",
        ownerName: "Asha",
        createdAt: new Date("2026-07-16T17:09:00.000Z"),
      })
    ).toEqual({ class: LEGACY_CLASS.LEGITIMATE, reason: "legitimate_property" });
  });

  it("flags disallowed text for manual review and incomplete listings separately", () => {
    expect(
      classifyLegacyHouse({
        title: "Political campaign office for the ruling party",
        ownerId: "o1",
        type: "Apartment",
        price: 1,
      }).class
    ).toBe(LEGACY_CLASS.NEEDS_REVIEW);
    expect(
      classifyLegacyHouse({
        title: "",
        ownerId: "o1",
      }).class
    ).toBe(LEGACY_CLASS.INCOMPLETE);
  });

  it("summarizes counts and only migrates legitimate candidates", () => {
    const houses = [
      { id: "a", moderationStatus: "approved" },
      { id: "p", moderationStatus: "pending" },
      { id: "l1", title: "Quiet room", type: "Single Room", price: 100, ownerId: "o1", description: "Near shop" },
      { id: "l2", title: "", ownerId: "o2" },
    ];
    expect(summarizeHouseModeration(houses)).toMatchObject({
      total: 4,
      withModerationStatus: 2,
      withoutModerationStatus: 2,
      approved: 1,
      pending: 1,
    });
    const records = houses.filter(isLegacyUnmoderatedListing).map((house) =>
      toLegacyAuditRecord(house)
    );
    expect(migrationCandidatesFromLegacy(records).map((row) => row.id)).toEqual(["l1"]);
    expect(records[0].currentStatus).toBe("legacy_missing_moderationStatus");
    expect(records[0].ownerName).toBe("N/A");
  });
});
