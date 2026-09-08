import { describe, expect, it } from "vitest";
import { MODERATION_STATUSES } from "./moderation/result.js";
import {
  LATEST_SEEN_STORAGE_KEY,
  clearLatestViewIds,
  countNewPublicListings,
  formatNewListingsBadge,
  housesFromIds,
  shouldShowNewListingsBadge,
  isNewPublicListing,
  latestSeenStorageKey,
  parseSeenAtMs,
  readLastSeenMs,
  readLatestViewIds,
  resolveLastSeenMs,
  selectNewPublicListings,
  toPublicListings,
  writeLastSeenMs,
  writeLatestViewIds,
} from "./latestListings.js";

const lastSeen = new Date("2026-08-10T00:00:00.000Z").getTime();

const houses = [
  {
    id: "new-approved",
    title: "New apartment",
    moderationStatus: MODERATION_STATUSES.APPROVED,
    createdAt: new Date("2026-08-18T08:00:00.000Z"),
  },
  {
    id: "older-approved",
    title: "Older apartment",
    moderationStatus: MODERATION_STATUSES.APPROVED,
    createdAt: new Date("2026-08-01T08:00:00.000Z"),
  },
  {
    id: "pending",
    title: "Pending room",
    moderationStatus: MODERATION_STATUSES.PENDING,
    createdAt: new Date("2026-08-20T08:00:00.000Z"),
  },
  {
    id: "rejected",
    title: "Rejected room",
    moderationStatus: MODERATION_STATUSES.REJECTED,
    createdAt: new Date("2026-08-20T08:00:00.000Z"),
  },
  {
    id: "flagged",
    title: "Flagged room",
    moderationStatus: MODERATION_STATUSES.FLAGGED,
    createdAt: new Date("2026-08-20T08:00:00.000Z"),
  },
  {
    id: "removed",
    title: "Removed room",
    moderationStatus: MODERATION_STATUSES.REMOVED,
    createdAt: new Date("2026-08-20T08:00:00.000Z"),
  },
  {
    id: "undated",
    title: "No date",
    moderationStatus: MODERATION_STATUSES.APPROVED,
  },
  {
    id: "second-new",
    title: "Even newer",
    moderationStatus: MODERATION_STATUSES.APPROVED,
    createdAt: new Date("2026-08-22T08:00:00.000Z"),
  },
];

describe("formatNewListingsBadge", () => {
  it("shows the exact count below 15 and 15+ from 15 upward", () => {
    expect(formatNewListingsBadge(0)).toBe("0");
    expect(formatNewListingsBadge(3)).toBe("3");
    expect(formatNewListingsBadge(12)).toBe("12");
    expect(formatNewListingsBadge(14)).toBe("14");
    expect(formatNewListingsBadge(15)).toBe("15+");
    expect(formatNewListingsBadge(16)).toBe("15+");
    expect(formatNewListingsBadge(50)).toBe("15+");
  });

  it("hides the badge when the count is 0", () => {
    expect(shouldShowNewListingsBadge(0)).toBe(false);
    expect(shouldShowNewListingsBadge(5)).toBe(true);
    expect(shouldShowNewListingsBadge(16)).toBe(true);
  });
});

describe("latestSeenStorageKey", () => {
  it("uses a guest key and a per-user key", () => {
    expect(latestSeenStorageKey()).toBe(LATEST_SEEN_STORAGE_KEY);
    expect(latestSeenStorageKey("abc")).toBe(`${LATEST_SEEN_STORAGE_KEY}:abc`);
  });
});

describe("parseSeenAtMs", () => {
  it("returns null for missing or invalid values", () => {
    expect(parseSeenAtMs(null)).toBeNull();
    expect(parseSeenAtMs("")).toBeNull();
    expect(parseSeenAtMs("not-a-date")).toBeNull();
    expect(parseSeenAtMs(0)).toBeNull();
  });

  it("reads numbers, Dates, ISO strings, and Firestore-like timestamps", () => {
    const date = new Date("2026-08-10T12:00:00.000Z");
    expect(parseSeenAtMs(date.getTime())).toBe(date.getTime());
    expect(parseSeenAtMs(date)).toBe(date.getTime());
    expect(parseSeenAtMs(date.toISOString())).toBe(date.getTime());
    expect(parseSeenAtMs({ toDate: () => date })).toBe(date.getTime());
    expect(parseSeenAtMs({ seconds: date.getTime() / 1000 })).toBe(date.getTime());
  });
});

describe("local last-seen storage", () => {
  function memoryStorage() {
    const memory = new Map();
    return {
      getItem: (key) => (memory.has(key) ? memory.get(key) : null),
      setItem: (key, value) => memory.set(key, String(value)),
    };
  }

  it("round-trips a timestamp for guests and users", () => {
    const storage = memoryStorage();

    expect(readLastSeenMs(storage)).toBeNull();
    writeLastSeenMs(storage, "", lastSeen);
    writeLastSeenMs(storage, "user-1", lastSeen + 1000);

    expect(readLastSeenMs(storage)).toBe(lastSeen);
    expect(readLastSeenMs(storage, "user-1")).toBe(lastSeen + 1000);
  });

  it("keeps guest, user A, and user B last-seen timestamps isolated", () => {
    const storage = memoryStorage();
    const userA = lastSeen + 1000;
    const userB = lastSeen + 2000;

    writeLastSeenMs(storage, "", lastSeen);
    writeLastSeenMs(storage, "user-a", userA);
    writeLastSeenMs(storage, "user-b", userB);

    expect(readLastSeenMs(storage, "")).toBe(lastSeen);
    expect(readLastSeenMs(storage, "user-a")).toBe(userA);
    expect(readLastSeenMs(storage, "user-b")).toBe(userB);
    expect(readLastSeenMs(storage, "user-a")).not.toBe(userB);
    expect(readLastSeenMs(storage, "user-c")).toBeNull();
  });

  it("does not fall back to the guest timestamp for a signed-in user", () => {
    const storage = memoryStorage();
    writeLastSeenMs(storage, "", lastSeen);

    expect(readLastSeenMs(storage, "user-1")).toBeNull();
    expect(countNewPublicListings(houses, readLastSeenMs(storage, "user-1"))).toBe(
      0
    );
  });
});

describe("resolveLastSeenMs", () => {
  it("uses the later of profile and local values", () => {
    expect(resolveLastSeenMs(null, null)).toBeNull();
    expect(resolveLastSeenMs(lastSeen, null)).toBe(lastSeen);
    expect(resolveLastSeenMs(null, lastSeen + 50)).toBe(lastSeen + 50);
    expect(resolveLastSeenMs(lastSeen + 200, lastSeen)).toBe(lastSeen + 200);
    expect(resolveLastSeenMs(lastSeen, lastSeen + 300)).toBe(lastSeen + 300);
  });
});

describe("new public listing selection", () => {
  it("counts only approved listings posted after last seen", () => {
    expect(countNewPublicListings(houses, lastSeen)).toBe(2);
  });

  it("sorts newest first and keeps posting dates", () => {
    expect(selectNewPublicListings(houses, lastSeen).map((house) => house.id)).toEqual([
      "second-new",
      "new-approved",
    ]);
  });

  it("strips phone and WhatsApp from latest public listings", () => {
    const leaked = toPublicListings([
      {
        id: "new-approved",
        title: "New apartment",
        moderationStatus: MODERATION_STATUSES.APPROVED,
        createdAt: new Date("2026-08-18T08:00:00.000Z"),
        phone: "0712000000",
        whatsapp: "0755000000",
        ownerEmail: "secret@example.com",
      },
    ]);
    expect(leaked).toHaveLength(1);
    expect(leaked[0].phone).toBeUndefined();
    expect(leaked[0].whatsapp).toBeUndefined();
    expect(leaked[0].ownerEmail).toBeUndefined();
  });

  it("never treats unpublished listings as new", () => {
    expect(isNewPublicListing(houses.find((house) => house.id === "pending"), lastSeen)).toBe(
      false
    );
    expect(toPublicListings(houses).map((house) => house.id)).toEqual([
      "new-approved",
      "older-approved",
      "undated",
      "second-new",
    ]);
  });

  it("ignores missing dates and does not count before the first Home visit", () => {
    expect(isNewPublicListing(houses.find((house) => house.id === "undated"), lastSeen)).toBe(
      false
    );
    expect(countNewPublicListings(houses, null)).toBe(0);
  });

  it("never counts existing listings as new and resets after Latest is opened", () => {
    expect(
      isNewPublicListing(
        houses.find((house) => house.id === "older-approved"),
        lastSeen
      )
    ).toBe(false);

    const afterFirstBatch = Date.parse("2026-08-19T00:00:00.000Z");
    expect(countNewPublicListings(houses, lastSeen)).toBe(2);
    expect(countNewPublicListings(houses, afterFirstBatch)).toBe(1);
    expect(formatNewListingsBadge(countNewPublicListings(houses, afterFirstBatch))).toBe(
      "1"
    );

    const afterOpeningLatest = Date.parse("2026-08-23T00:00:00.000Z");
    expect(countNewPublicListings(houses, afterOpeningLatest)).toBe(0);
    expect(shouldShowNewListingsBadge(countNewPublicListings(houses, afterOpeningLatest))).toBe(
      false
    );
  });
});

describe("latest view snapshot", () => {
  it("restores public houses by id and newest first", () => {
    const memory = new Map();
    const storage = {
      getItem: (key) => (memory.has(key) ? memory.get(key) : null),
      setItem: (key, value) => memory.set(key, String(value)),
      removeItem: (key) => memory.delete(key),
    };

    writeLatestViewIds(storage, ["new-approved", "pending", "second-new"]);
    expect(readLatestViewIds(storage)).toEqual([
      "new-approved",
      "pending",
      "second-new",
    ]);
    expect(housesFromIds(houses, readLatestViewIds(storage)).map((house) => house.id)).toEqual([
      "second-new",
      "new-approved",
    ]);

    clearLatestViewIds(storage);
    expect(readLatestViewIds(storage)).toBeNull();
  });
});
