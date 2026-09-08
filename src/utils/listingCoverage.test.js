import { describe, expect, it } from "vitest";
import {
  FIRESTORE_IN_QUERY_LIMIT,
  chunkListingRegions,
  listingCoverageDocId,
  listingCoverageFields,
  uniqueListingRegions,
} from "./listingCoverage.js";

describe("listingCoverage helpers", () => {
  it("builds a coverage id from uid and region", () => {
    expect(listingCoverageDocId("owner-a", "Dar es Salaam")).toBe(
      "owner-a__Dar es Salaam"
    );
  });

  it("collects unique regions from approved listings only", () => {
    expect(
      uniqueListingRegions([
        { region: "Dar es Salaam" },
        { region: "Dar es Salaam" },
        { region: "Arusha", moderationStatus: "pending" },
        { region: "Mbeya", moderationStatus: "approved" },
        { region: "  " },
      ])
    ).toEqual(["Dar es Salaam", "Mbeya"]);
  });

  it("chunks regions for Firestore in-queries", () => {
    expect(FIRESTORE_IN_QUERY_LIMIT).toBe(30);
    expect(chunkListingRegions(["a", "b", "c"], 2)).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  it("rejects incomplete coverage fields", () => {
    expect(listingCoverageFields({ uid: "o", region: "Dar es Salaam" })).toEqual(
      { ok: false, reason: "invalid_coverage" }
    );
    expect(
      listingCoverageFields({
        uid: "owner-a",
        region: "Dar es Salaam",
        houseId: "h1",
      })
    ).toMatchObject({
      ok: true,
      id: "owner-a__Dar es Salaam",
      data: {
        ownerId: "owner-a",
        region: "Dar es Salaam",
        houseId: "h1",
      },
    });
  });

  it("skips coverage writes for unapproved listings", async () => {
    const { ensureListingCoverage } = await import("./listingCoverage.js");
    const result = await ensureListingCoverage(null, {
      uid: "owner-a",
      region: "Dar es Salaam",
      houseId: "h1",
      house: { moderationStatus: "pending" },
    });
    expect(result).toEqual({ ok: false, reason: "listing_not_approved" });
  });
});
