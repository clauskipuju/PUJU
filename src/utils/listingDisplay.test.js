import { describe, expect, it } from "vitest";
import {
  LISTING_DATE_FILTERS,
  emptyHomeSearchFilters,
  filterAndSortListings,
  formatHomeResultCount,
  formatListingLocation,
  formatListingPostedAt,
  getListingDateFilterRange,
  getListingPosterName,
  getListingTimestamp,
  listingDateRangeToCreatedAtBounds,
  listingMatchesDateFilter,
  sortListingsNewestFirst,
  toListingDate,
} from "./listingDisplay.js";

describe("toListingDate", () => {
  it("returns null for missing values", () => {
    expect(toListingDate(null)).toBeNull();
    expect(toListingDate(undefined)).toBeNull();
    expect(toListingDate("")).toBeNull();
  });

  it("converts Firestore-like timestamps", () => {
    const date = new Date("2026-08-18T11:35:00.000Z");
    expect(toListingDate({ toDate: () => date })).toEqual(date);
    expect(toListingDate({ seconds: date.getTime() / 1000 })).toEqual(date);
  });
});

describe("formatListingPostedAt", () => {
  it("formats Tanzania local date and time", () => {
    const posted = formatListingPostedAt(
      new Date("2026-08-18T11:35:00.000Z")
    );

    expect(posted).toEqual({
      date: "18 Aug 2026",
      time: "14:35",
    });
  });

  it("returns null when no valid timestamp exists", () => {
    expect(formatListingPostedAt(undefined)).toBeNull();
  });
});

describe("getListingPosterName", () => {
  it("uses the public owner name only", () => {
    expect(getListingPosterName({ ownerName: "Ahmed Ali" })).toBe(
      "Ahmed Ali"
    );
  });

  it("falls back without exposing private fields", () => {
    expect(
      getListingPosterName({
        ownerName: "",
        ownerEmail: "secret@example.com",
        ownerId: "abc123",
        phone: "0712345678",
      })
    ).toBe("Owner");
  });
});

describe("getListingTimestamp", () => {
  it("prefers createdAt when present", () => {
    expect(
      getListingTimestamp({
        createdAt: "created",
        postedAt: "posted",
        timestamp: "stamp",
      })
    ).toBe("created");
  });
});

describe("formatListingLocation", () => {
  it("joins available text fields", () => {
    expect(
      formatListingLocation({
        street: "",
        ward: "Ubungo",
        district: "Ubungo",
        region: "Dar es Salaam",
      })
    ).toBe("Ubungo, Dar es Salaam");
  });

  it("uses available fields when some are missing", () => {
    expect(
      formatListingLocation({
        region: "Arusha",
      })
    ).toBe("Arusha");
  });

  it("does not invent an address from coordinates", () => {
    expect(
      formatListingLocation({
        latitude: -6.8,
        longitude: 39.2,
      })
    ).toBe("Location not specified");
  });

  it("uses a custom fallback", () => {
    expect(formatListingLocation({}, "Eneo halijaainishwa")).toBe(
      "Eneo halijaainishwa"
    );
  });
});

describe("sortListingsNewestFirst", () => {
  it("sorts by createdAt descending", () => {
    const sorted = sortListingsNewestFirst([
      { id: "old", createdAt: new Date("2026-08-01T09:00:00.000Z") },
      { id: "new", createdAt: new Date("2026-08-18T09:00:00.000Z") },
      { id: "mid", createdAt: new Date("2026-08-10T09:00:00.000Z") },
    ]);

    expect(sorted.map((house) => house.id)).toEqual(["new", "mid", "old"]);
  });

  it("places listings without createdAt last", () => {
    const sorted = sortListingsNewestFirst([
      { id: "undated" },
      { id: "dated", createdAt: new Date("2026-08-18T09:00:00.000Z") },
    ]);

    expect(sorted.map((house) => house.id)).toEqual(["dated", "undated"]);
  });
});

describe("listingMatchesDateFilter", () => {
  const now = new Date("2026-08-19T10:00:00.000Z");

  it("includes every listing for All Posts", () => {
    expect(
      listingMatchesDateFilter({ createdAt: now }, LISTING_DATE_FILTERS.ALL)
    ).toBe(true);
    expect(listingMatchesDateFilter({}, LISTING_DATE_FILTERS.ALL)).toBe(true);
  });

  it("matches Today in Tanzania time", () => {
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-19T08:00:00.000Z") },
        LISTING_DATE_FILTERS.TODAY,
        "",
        "",
        now
      )
    ).toBe(true);
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-18T08:00:00.000Z") },
        LISTING_DATE_FILTERS.TODAY,
        "",
        "",
        now
      )
    ).toBe(false);
  });

  it("matches This Week as Monday to Sunday", () => {
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-17T08:00:00.000Z") },
        LISTING_DATE_FILTERS.WEEK,
        "",
        "",
        now
      )
    ).toBe(true);
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-16T08:00:00.000Z") },
        LISTING_DATE_FILTERS.WEEK,
        "",
        "",
        now
      )
    ).toBe(false);
  });

  it("matches This Month and Last Month", () => {
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-01T08:00:00.000Z") },
        LISTING_DATE_FILTERS.MONTH,
        "",
        "",
        now
      )
    ).toBe(true);
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-07-31T08:00:00.000Z") },
        LISTING_DATE_FILTERS.LAST_MONTH,
        "",
        "",
        now
      )
    ).toBe(true);
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-07-31T08:00:00.000Z") },
        LISTING_DATE_FILTERS.MONTH,
        "",
        "",
        now
      )
    ).toBe(false);
  });

  it("matches an inclusive custom date range", () => {
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-10T08:00:00.000Z") },
        LISTING_DATE_FILTERS.CUSTOM,
        "2026-08-10",
        "2026-08-12",
        now
      )
    ).toBe(true);
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-13T08:00:00.000Z") },
        LISTING_DATE_FILTERS.CUSTOM,
        "2026-08-10",
        "2026-08-12",
        now
      )
    ).toBe(false);
  });

  it("excludes listings without createdAt from dated filters", () => {
    expect(
      listingMatchesDateFilter({}, LISTING_DATE_FILTERS.TODAY, "", "", now)
    ).toBe(false);
  });

  it("converts Tanzania calendar days into createdAt UTC bounds", () => {
    const range = getListingDateFilterRange(LISTING_DATE_FILTERS.TODAY, now);
    const bounds = listingDateRangeToCreatedAtBounds(range);
    expect(bounds.fromMs).toBe(Date.parse("2026-08-18T21:00:00.000Z"));
    expect(bounds.toMs).toBe(Date.parse("2026-08-19T20:59:59.999Z"));
  });
});

describe("filterAndSortListings", () => {
  const now = new Date("2026-08-19T10:00:00.000Z");
  const houses = [
    {
      id: "apt-new",
      title: "Sea View Apartment",
      type: "Apartment",
      createdAt: new Date("2026-08-19T08:00:00.000Z"),
    },
    {
      id: "room-old",
      title: "Quiet Single Room",
      type: "Single Room",
      createdAt: new Date("2026-07-20T08:00:00.000Z"),
    },
    {
      id: "apt-week",
      title: "City Apartment",
      type: "Apartment",
      createdAt: new Date("2026-08-17T08:00:00.000Z"),
    },
  ];

  it("does not leak phone or WhatsApp from search results", () => {
    const result = filterAndSortListings({
      houses: [
        {
          id: "apt-new",
          title: "Sea View Apartment",
          type: "Apartment",
          createdAt: new Date("2026-08-19T08:00:00.000Z"),
          phone: "0712000000",
          whatsapp: "0755000000",
          ownerEmail: "secret@example.com",
        },
      ],
      search: "apartment",
      now,
    });

    expect(result).toHaveLength(1);
    expect(result[0].phone).toBeUndefined();
    expect(result[0].whatsapp).toBeUndefined();
    expect(result[0].ownerEmail).toBeUndefined();
    expect(result[0].title).toBe("Sea View Apartment");
  });

  it("keeps search, type, and date filters working together", () => {
    const result = filterAndSortListings({
      houses,
      search: "apartment",
      selectedType: "Apartment",
      dateFilter: LISTING_DATE_FILTERS.WEEK,
      now,
    });

    expect(result.map((house) => house.id)).toEqual(["apt-new", "apt-week"]);
  });

  it("does not crash listings that are missing location fields", () => {
    expect(() =>
      filterAndSortListings({
        houses: [{ id: "bare", title: "Room", type: "Single Room" }],
        search: "room",
        selectedType: "Single Room",
      })
    ).not.toThrow();
  });

  it("keeps search, type, date, and location filters working together", () => {
    const located = [
      {
        id: "mbeya-city",
        title: "City Apartment",
        type: "Apartment",
        region: "Mbeya",
        district: "Mbeya City",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
      {
        id: "mbeya-chunya",
        title: "Chunya Apartment",
        type: "Apartment",
        region: "Mbeya",
        district: "Chunya",
        createdAt: new Date("2026-08-18T08:00:00.000Z"),
      },
      {
        id: "arusha-apt",
        title: "Arusha Apartment",
        type: "Apartment",
        region: "Arusha",
        district: "Arusha City",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
      {
        id: "no-location",
        title: "Mystery Apartment",
        type: "Apartment",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
    ];

    expect(
      filterAndSortListings({
        houses: located,
        selectedRegion: "",
        selectedDistrict: "",
      }).map((house) => house.id)
    ).toEqual(["mbeya-city", "arusha-apt", "no-location", "mbeya-chunya"]);

    expect(
      filterAndSortListings({
        houses: located,
        selectedRegion: "Mbeya",
        selectedDistrict: "",
      }).map((house) => house.id)
    ).toEqual(["mbeya-city", "mbeya-chunya"]);

    expect(
      filterAndSortListings({
        houses: located,
        search: "apartment",
        selectedType: "Apartment",
        selectedRegion: "Mbeya",
        selectedDistrict: "Mbeya City",
        dateFilter: LISTING_DATE_FILTERS.TODAY,
        now,
      }).map((house) => house.id)
    ).toEqual(["mbeya-city"]);
  });

  it("matches a district without a region and sorts oldest first", () => {
    const located = [
      {
        id: "new-city",
        title: "New City",
        type: "Apartment",
        region: "Mbeya",
        district: "Mbeya City",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
      {
        id: "old-city",
        title: "Old City",
        type: "Apartment",
        region: "Mbeya",
        district: "Mbeya City",
        createdAt: new Date("2026-07-20T08:00:00.000Z"),
      },
      {
        id: "chunya",
        title: "Chunya",
        type: "Apartment",
        region: "Mbeya",
        district: "Chunya",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
    ];

    expect(
      filterAndSortListings({
        houses: located,
        selectedRegion: "",
        selectedDistrict: "Mbeya City",
        sortOrder: "oldest",
      }).map((house) => house.id)
    ).toEqual(["old-city", "new-city"]);
  });

  it("matches last week in Tanzania time", () => {
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-12T08:00:00.000Z") },
        LISTING_DATE_FILTERS.LAST_WEEK,
        "",
        "",
        now
      )
    ).toBe(true);
    expect(
      listingMatchesDateFilter(
        { createdAt: new Date("2026-08-17T08:00:00.000Z") },
        LISTING_DATE_FILTERS.LAST_WEEK,
        "",
        "",
        now
      )
    ).toBe(false);
  });

  it("resets to empty home search filters", () => {
    expect(emptyHomeSearchFilters()).toEqual({
      search: "",
      selectedType: "",
      selectedRegion: "",
      selectedDistrict: "",
      dateFilter: LISTING_DATE_FILTERS.ALL,
      customFrom: "",
      customTo: "",
      sortOrder: "newest",
    });
  });

  it("formats result counts", () => {
    const t = (key, vars) =>
      key === "home.results" ? `${vars.count} houses found` : key;
    expect(formatHomeResultCount(0, t)).toBe("home.resultNone");
    expect(formatHomeResultCount(1, t)).toBe("home.resultOne");
    expect(formatHomeResultCount(12, t)).toBe("12 houses found");
  });

  it("returns an empty list when no house matches the combined filters", () => {
    expect(
      filterAndSortListings({
        houses,
        selectedRegion: "Mtwara",
        selectedDistrict: "Mtwara Municipal",
        dateFilter: LISTING_DATE_FILTERS.TODAY,
        now,
      })
    ).toEqual([]);
  });

  it("keeps region, district, date, and newest-first sort together", () => {
    const located = [
      {
        id: "this-week",
        title: "New Mtwara",
        region: "Mtwara",
        district: "Mtwara Municipal",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
      {
        id: "older-same-place",
        title: "Older Mtwara",
        region: "Mtwara",
        district: "Mtwara Municipal",
        createdAt: new Date("2026-08-01T08:00:00.000Z"),
      },
      {
        id: "other-district",
        title: "Masasi",
        region: "Mtwara",
        district: "Masasi",
        createdAt: new Date("2026-08-19T08:00:00.000Z"),
      },
    ];

    expect(
      filterAndSortListings({
        houses: located,
        selectedRegion: "Mtwara",
        selectedDistrict: "Mtwara Municipal",
        dateFilter: LISTING_DATE_FILTERS.WEEK,
        sortOrder: "newest",
        now,
      }).map((house) => house.id)
    ).toEqual(["this-week"]);
  });
});
