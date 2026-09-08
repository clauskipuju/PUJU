import { describe, expect, it } from "vitest";
import { LISTING_DATE_FILTERS } from "./listingDisplay.js";
import {
  emptyRequestInboxFilters,
  filterAndSortInboxRequests,
  filterRequestsBySearch,
  formatRequestCompactLocation,
  formatRequestResultCount,
  formatRequestSubmittedAt,
  omitTenantContactFromRequest,
  REQUEST_SORT,
} from "./requestInbox.js";

const now = new Date("2026-09-04T09:00:00.000Z");

const kaweRequest = {
  propertyType: "House",
  ward: "Kawe",
  region: "Dar es Salaam",
  district: "Kinondoni",
  requirements: "Inatafutwa nyumba nzima Kawe sokoni",
  createdAt: new Date("2026-08-21T16:32:00.000Z"),
};

const sinzaRequest = {
  propertyType: "Self Contained",
  ward: "Sinza",
  region: "Dar es Salaam",
  district: "Kinondoni",
  description: "Inatafutwa self contained Sinza",
  createdAt: new Date("2026-09-04T06:00:00.000Z"),
};

const mtwaraRequest = {
  propertyType: "Single Room",
  region: "Mtwara",
  district: "Mtwara City",
  requirements: "Chumba Mtwara mjini",
  createdAt: new Date("2026-09-02T08:00:00.000Z"),
};

const lastWeekRequest = {
  propertyType: "Apartment",
  region: "Mtwara",
  district: "Masasi District",
  requirements: "Fleti wiki iliyopita",
  createdAt: new Date("2026-08-26T10:00:00.000Z"),
};

const requests = [kaweRequest, sinzaRequest, mtwaraRequest, lastWeekRequest];

function filters(overrides = {}) {
  return { ...emptyRequestInboxFilters(), ...overrides };
}

describe("filterRequestsBySearch", () => {
  it("matches location case-insensitively", () => {
    expect(filterRequestsBySearch(requests, "kawe")).toEqual([kaweRequest]);
    expect(filterRequestsBySearch(requests, "SINZA")).toEqual([sinzaRequest]);
  });

  it("matches house type and requirement text", () => {
    expect(filterRequestsBySearch(requests, "self contained")).toEqual([
      sinzaRequest,
    ]);
    expect(filterRequestsBySearch(requests, "nyumba nzima")).toEqual([
      kaweRequest,
    ]);
  });

  it("returns all requests when the query is empty", () => {
    expect(filterRequestsBySearch(requests, "  ")).toEqual(requests);
  });
});

describe("filterAndSortInboxRequests", () => {
  it("filters by region", () => {
    expect(
      filterAndSortInboxRequests(requests, filters({ region: "Mtwara" }), now).map(
        (item) => item.district
      )
    ).toEqual(["Mtwara City", "Masasi District"]);
  });

  it("filters by district", () => {
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ district: "Kinondoni" }),
        now
      )
    ).toEqual([sinzaRequest, kaweRequest]);
  });

  it("applies region and district together", () => {
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ region: "Mtwara", district: "Mtwara City" }),
        now
      )
    ).toEqual([mtwaraRequest]);
  });

  it("filters today, this week, last week, this month, and last month", () => {
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ dateFilter: LISTING_DATE_FILTERS.TODAY }),
        now
      )
    ).toEqual([sinzaRequest]);
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ dateFilter: LISTING_DATE_FILTERS.WEEK }),
        now
      )
    ).toEqual([sinzaRequest, mtwaraRequest]);
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ dateFilter: LISTING_DATE_FILTERS.LAST_WEEK }),
        now
      )
    ).toEqual([lastWeekRequest]);
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ dateFilter: LISTING_DATE_FILTERS.MONTH }),
        now
      )
    ).toEqual([sinzaRequest, mtwaraRequest]);
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ dateFilter: LISTING_DATE_FILTERS.LAST_MONTH }),
        now
      )
    ).toEqual([lastWeekRequest, kaweRequest]);
  });

  it("filters a custom date range", () => {
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({
          dateFilter: LISTING_DATE_FILTERS.CUSTOM,
          customFrom: "2026-08-21",
          customTo: "2026-08-21",
        }),
        now
      )
    ).toEqual([kaweRequest]);
  });

  it("sorts newest and oldest", () => {
    const newest = filterAndSortInboxRequests(
      requests,
      filters({ sortOrder: REQUEST_SORT.NEWEST }),
      now
    );
    const oldest = filterAndSortInboxRequests(
      requests,
      filters({ sortOrder: REQUEST_SORT.OLDEST }),
      now
    );
    expect(newest[0]).toBe(sinzaRequest);
    expect(oldest[0]).toBe(kaweRequest);
  });

  it("combines keyword, region, district, and date with AND logic", () => {
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({
          query: "chumba",
          region: "Mtwara",
          district: "Mtwara City",
          dateFilter: LISTING_DATE_FILTERS.WEEK,
        }),
        now
      )
    ).toEqual([mtwaraRequest]);
  });

  it("returns no results and clears back to all requests", () => {
    expect(
      filterAndSortInboxRequests(
        requests,
        filters({ region: "Songwe" }),
        now
      )
    ).toEqual([]);
    expect(filterAndSortInboxRequests(requests, emptyRequestInboxFilters(), now)).toEqual(
      [sinzaRequest, mtwaraRequest, lastWeekRequest, kaweRequest]
    );
  });

  it("does not invent unauthorized requests", () => {
    const ownerInbox = [mtwaraRequest];
    expect(
      filterAndSortInboxRequests(ownerInbox, emptyRequestInboxFilters(), now)
    ).toEqual([mtwaraRequest]);
    expect(
      filterAndSortInboxRequests(ownerInbox, filters({ region: "Dar es Salaam" }), now)
    ).toEqual([]);
  });
});

describe("formatRequestResultCount", () => {
  const t = (key, vars) => {
    if (key === "ownerRequests.resultNone") return "No requests found";
    if (key === "ownerRequests.resultOne") return "1 request found";
    return `${vars.count} requests found`;
  };

  it("formats none, one, and many", () => {
    expect(formatRequestResultCount(0, t)).toBe("No requests found");
    expect(formatRequestResultCount(1, t)).toBe("1 request found");
    expect(formatRequestResultCount(12, t)).toBe("12 requests found");
  });
});

describe("formatRequestCompactLocation", () => {
  it("prefers ward and region", () => {
    expect(formatRequestCompactLocation(kaweRequest)).toBe("Kawe, Dar es Salaam");
  });
});

describe("formatRequestSubmittedAt", () => {
  it("formats date and time", () => {
    expect(formatRequestSubmittedAt(kaweRequest.createdAt)).toBe(
      "21 Aug 2026 • 19:32"
    );
  });

  it("returns empty string when the timestamp is missing", () => {
    expect(formatRequestSubmittedAt(undefined)).toBe("");
  });
});

describe("omitTenantContactFromRequest", () => {
  it("removes tenantEmail and tenantPhone before a request write", () => {
    expect(
      omitTenantContactFromRequest({
        tenantId: "tenant-a",
        tenantName: "Amina",
        tenantEmail: "amina@example.com",
        tenantPhone: "0712000000",
        region: "Dar es Salaam",
      })
    ).toEqual({
      tenantId: "tenant-a",
      tenantName: "Amina",
      region: "Dar es Salaam",
    });
  });
});
