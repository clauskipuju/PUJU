import { describe, expect, it } from "vitest";
import {
  TANZANIA_LOCATION_SOURCE,
  TANZANIA_LOCATIONS,
  countLocationDataset,
  getDistrictsForRegion,
  getRegionNames,
  getWardsForDistrict,
  isValidDistrict,
  isValidLocation,
  isValidRegion,
  listingMatchesLocation,
  nextLocationAfterRegionChange,
} from "./tanzaniaLocations.js";

describe("Tanzania location dataset", () => {
  const { regions, districts } = countLocationDataset();

  it("loads the complete region → district dataset", () => {
    expect(TANZANIA_LOCATION_SOURCE.country).toBe("Tanzania");
    expect(getRegionNames().length).toBe(31);
    expect(regions).toBe(31);
    expect(districts).toBe(195);
    expect(Object.keys(TANZANIA_LOCATIONS).sort()).toEqual(
      getRegionNames().sort()
    );
  });

  it("gives every region at least one district", () => {
    for (const region of getRegionNames()) {
      const names = getDistrictsForRegion(region);
      expect(names.length).toBeGreaterThan(0);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("returns only Mbeya districts for Mbeya", () => {
    const mbeya = getDistrictsForRegion("Mbeya");
    expect(mbeya).toContain("Mbeya City");
    expect(mbeya).toContain("Mbeya District");
    expect(mbeya).not.toContain("Kinondoni");
    expect(getDistrictsForRegion("Dar es Salaam")).toContain("Kinondoni");
  });

  it("rejects an invalid region", () => {
    expect(isValidRegion("")).toBe(false);
    expect(isValidRegion("Narnia")).toBe(false);
  });

  it("rejects an invalid district", () => {
    expect(isValidDistrict("Mbeya", "")).toBe(false);
    expect(isValidDistrict("Mbeya", "Kinondoni")).toBe(false);
  });

  it("validates region + district combinations", () => {
    expect(isValidLocation("Mbeya", "Mbeya City")).toBe(true);
    expect(isValidLocation("Dar es Salaam", "Kinondoni")).toBe(true);
  });

  it("rejects a district that belongs to another region", () => {
    expect(isValidLocation("Mbeya", "Kinondoni")).toBe(false);
    expect(isValidLocation("Dar es Salaam", "Mbeya City")).toBe(false);
    expect(isValidLocation("", "Mbeya City")).toBe(false);
  });

  it("resets district when the region changes", () => {
    expect(nextLocationAfterRegionChange("Mbeya")).toEqual({
      region: "Mbeya",
      district: "",
    });
    expect(nextLocationAfterRegionChange("")).toEqual({
      region: "",
      district: "",
    });
  });

  it("matches a district even when all regions are selected", () => {
    expect(listingMatchesLocation({ region: "Mbeya" }, "", "")).toBe(true);
    expect(
      listingMatchesLocation(
        { region: "Mbeya", district: "Mbeya City" },
        "",
        "Mbeya City"
      )
    ).toBe(true);
    expect(
      listingMatchesLocation(
        { region: "Arusha", district: "Arusha City" },
        "",
        "Mbeya City"
      )
    ).toBe(false);
  });

  it("matches a whole region when district is all districts", () => {
    expect(
      listingMatchesLocation(
        { region: "Mbeya", district: "Chunya" },
        "Mbeya",
        ""
      )
    ).toBe(true);
    expect(
      listingMatchesLocation(
        { region: "Arusha", district: "Arusha City" },
        "Mbeya",
        ""
      )
    ).toBe(false);
  });

  it("matches only the selected district", () => {
    expect(
      listingMatchesLocation(
        { region: "Mbeya", district: "Mbeya City" },
        "Mbeya",
        "Mbeya City"
      )
    ).toBe(true);
    expect(
      listingMatchesLocation(
        { region: "Mbeya", district: "Chunya" },
        "Mbeya",
        "Mbeya City"
      )
    ).toBe(false);
  });

  it("does not crash listings that are missing location fields", () => {
    expect(() => listingMatchesLocation({}, "", "")).not.toThrow();
    expect(listingMatchesLocation({}, "Mbeya", "")).toBe(false);
    expect(listingMatchesLocation({ region: "Mbeya" }, "Mbeya", "Mbeya City")).toBe(
      false
    );
    expect(getWardsForDistrict("Mbeya", "Mbeya City")).toEqual([]);
  });

  it("keeps Zanzibar, Dar es Salaam, Mwanza, Pwani, and Mjini Magharibi mappings", () => {
    expect(getRegionNames()).toEqual(
      expect.arrayContaining([
        "Kaskazini Pemba",
        "Kaskazini Unguja",
        "Kusini Pemba",
        "Kusini Unguja",
        "Mjini Magharibi",
        "Dar es Salaam",
        "Mwanza",
        "Pwani",
      ])
    );
    expect(getDistrictsForRegion("Dar es Salaam")).toEqual([
      "Ilala",
      "Kigamboni",
      "Kinondoni",
      "Temeke",
      "Ubungo",
    ]);
    expect(getDistrictsForRegion("Mwanza")).toContain("Nyamagana");
    expect(getDistrictsForRegion("Mwanza")).toContain("Ilemela");
    expect(getDistrictsForRegion("Pwani")).toContain("Kibiti");
    expect(getDistrictsForRegion("Mjini Magharibi")).toEqual([
      "Magharibi A",
      "Magharibi B",
      "Mjini",
    ]);
    expect(TANZANIA_LOCATION_SOURCE.levels).toEqual([
      "region",
      "district",
      "ward",
    ]);
  });
});
