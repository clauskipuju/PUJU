import { describe, expect, it } from "vitest";
import { LISTING_DATE_FILTERS, filterAndSortListings } from "../listingDisplay.js";
import {
  MAX_FEATURED_HOUSES,
  MAX_HOME_ADS,
  addFeaturedHouseId,
  buildHomeConfigWrite,
  canDeleteCms,
  canFeatureHouse,
  canWriteCms,
  heroCopy,
  homeCmsLoadFailedFallback,
  isAdvertisementActive,
  isAnnouncementActive,
  isSafeHttpsUrl,
  pickLocalized,
  resolveHomeSections,
  sanitizeAdvertisement,
  sanitizeAnnouncement,
  sanitizeHomeConfig,
  selectFeaturedHouses,
  selectVisibleAds,
  validateAdvertisement,
  validateAnnouncement,
  validateFeatured,
  validateHomeConfig,
} from "./homeCms.js";

const adminToken = { claims: { admin: true } };
const userToken = { claims: {} };
const now = new Date("2026-08-19T12:00:00.000Z");

describe("home configuration", () => {
  it("accepts a valid config", () => {
    const result = validateHomeConfig(
      {
        heroEnabled: true,
        heroTitleEn: "Find a home",
        heroTitleSw: "Tafuta nyumba",
        heroSubtitleEn: "Search rentals in Tanzania",
        heroSubtitleSw: "Tafuta nyumba Tanzania",
      },
      { publishing: true }
    );
    expect(result.ok).toBe(true);
    expect(sanitizeHomeConfig(result.config).heroEnabled).toBe(true);
  });

  it("falls back when the config is missing or malformed", () => {
    expect(sanitizeHomeConfig(null)._fallback).toBe(true);
    expect(sanitizeHomeConfig("bad").heroEnabled).toBe(true);
    expect(sanitizeHomeConfig([]).latestEnabled).toBe(true);
    const fallback = homeCmsLoadFailedFallback();
    expect(fallback.config._fallback).toBe(true);
    expect(fallback.ads).toEqual([]);
  });

  it("keeps writes admin-only", () => {
    expect(canWriteCms({ tokenResult: adminToken })).toBe(true);
    expect(canWriteCms({ tokenResult: userToken })).toBe(false);
    expect(canDeleteCms({ tokenResult: userToken })).toBe(false);
    expect(canDeleteCms({ tokenResult: adminToken })).toBe(true);
    expect(buildHomeConfigWrite({ heroTitleEn: "Hi" }, "admin-1").updatedBy).toBe("admin-1");
  });
});

describe("announcements", () => {
  const base = {
    enabled: true,
    titleEn: "Notice",
    titleSw: "Taarifa",
    messageEn: "Welcome",
    messageSw: "Karibu",
    type: "info",
    startAt: new Date("2026-08-18T00:00:00.000Z"),
    endAt: new Date("2026-08-20T00:00:00.000Z"),
  };

  it("shows an announcement inside the active date window", () => {
    expect(isAnnouncementActive(base, now)).toBe(true);
  });

  it("hides expired, future, and disabled announcements", () => {
    expect(isAnnouncementActive({ ...base, endAt: new Date("2026-08-18T00:00:00.000Z") }, now)).toBe(false);
    expect(isAnnouncementActive({ ...base, startAt: new Date("2026-08-21T00:00:00.000Z") }, now)).toBe(false);
    expect(isAnnouncementActive({ ...base, enabled: false }, now)).toBe(false);
  });

  it("falls back to the other language when one translation is missing", () => {
    expect(pickLocalized({ titleEn: "Hello", titleSw: "" }, "title", "sw")).toBe("Hello");
    expect(pickLocalized({ titleEn: "", titleSw: "Habari" }, "title", "en")).toBe("Habari");
  });

  it("treats missing dates as an open window when enabled", () => {
    expect(isAnnouncementActive({ ...base, startAt: null, endAt: null }, now)).toBe(true);
    expect(validateAnnouncement({ ...base, startAt: now, endAt: new Date("2026-08-01") }).ok).toBe(false);
  });
});

describe("featured properties", () => {
  const houses = [
    { id: "a1", title: "Approved", moderationStatus: "approved" },
    { id: "p1", title: "Pending", moderationStatus: "pending" },
    { id: "f1", title: "Flagged", moderationStatus: "flagged" },
    { id: "r1", title: "Rejected", moderationStatus: "rejected" },
    { id: "legacy", title: "Legacy" },
  ];

  it("strips phone and WhatsApp from featured listing objects", () => {
    const featured = selectFeaturedHouses(
      [
        {
          id: "a1",
          title: "Approved",
          moderationStatus: "approved",
          phone: "0712000000",
          whatsapp: "0755000000",
          ownerEmail: "secret@example.com",
        },
      ],
      ["a1"]
    );
    expect(featured).toHaveLength(1);
    expect(featured[0].id).toBe("a1");
    expect(featured[0].title).toBe("Approved");
    expect(featured[0].phone).toBeUndefined();
    expect(featured[0].whatsapp).toBeUndefined();
    expect(featured[0].ownerEmail).toBeUndefined();
  });

  it("shows approved and legacy houses and hides unpublished ones", () => {
    expect(canFeatureHouse(houses[0])).toBe(true);
    expect(canFeatureHouse(houses[4])).toBe(true);
    expect(canFeatureHouse(houses[1])).toBe(false);
    expect(canFeatureHouse(houses[2])).toBe(false);
    expect(canFeatureHouse(houses[3])).toBe(false);
    expect(
      selectFeaturedHouses(houses, ["p1", "a1", "missing", "f1", "r1", "legacy"]).map((house) => house.id)
    ).toEqual(["a1", "legacy"]);
  });

  it("preserves admin order, skips deleted ids, and caps at 12", () => {
    const ids = ["legacy", "a1", "gone"];
    expect(selectFeaturedHouses(houses, ids).map((house) => house.id)).toEqual(["legacy", "a1"]);
    const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, moderationStatus: "approved" }));
    expect(addFeaturedHouseId(twelve.map((house) => house.id), { id: "extra", moderationStatus: "approved" })).toEqual({
      ok: false,
      messageKey: "admin.cms.featureMax",
      houseIds: twelve.map((house) => house.id),
    });
    expect(validateFeatured({ houseIds: Array.from({ length: 13 }, (_, i) => `h${i}`) }).featured.houseIds).toHaveLength(
      MAX_FEATURED_HOUSES
    );
  });
});

describe("advertisements", () => {
  const ad = {
    id: "ad1",
    titleEn: "Banner",
    titleSw: "Bango",
    descriptionEn: "See homes",
    descriptionSw: "Ona nyumba",
    targetUrl: "https://puju.example/explore",
    enabled: true,
    priority: 2,
    createdAt: new Date("2026-08-18T10:00:00.000Z"),
    startAt: new Date("2026-08-18T00:00:00.000Z"),
    endAt: new Date("2026-08-21T00:00:00.000Z"),
  };

  it("shows active ads and hides disabled, expired, and future ads", () => {
    expect(isAdvertisementActive(ad, now)).toBe(true);
    expect(isAdvertisementActive({ ...ad, enabled: false }, now)).toBe(false);
    expect(isAdvertisementActive({ ...ad, endAt: new Date("2026-08-18T00:00:00.000Z") }, now)).toBe(false);
    expect(isAdvertisementActive({ ...ad, startAt: new Date("2026-08-22T00:00:00.000Z") }, now)).toBe(false);
  });

  it("orders by priority then createdAt and limits Home display", () => {
    const ads = [
      { ...ad, id: "low", priority: 1, createdAt: new Date("2026-08-19T10:00:00.000Z") },
      { ...ad, id: "high-old", priority: 5, createdAt: new Date("2026-08-17T10:00:00.000Z") },
      { ...ad, id: "high-new", priority: 5, createdAt: new Date("2026-08-19T10:00:00.000Z") },
      { ...ad, id: "mid", priority: 3, createdAt: new Date("2026-08-19T09:00:00.000Z") },
    ];
    expect(selectVisibleAds(ads, now).map((item) => item.id)).toEqual(["high-new", "high-old"]);
    expect(selectVisibleAds(ads, now)).toHaveLength(MAX_HOME_ADS);
  });

  it("rejects unsafe URLs", () => {
    expect(isSafeHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpsUrl("data:text/html,hi")).toBe(false);
    expect(isSafeHttpsUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeHttpsUrl("http://example.com")).toBe(false);
    expect(isSafeHttpsUrl("https://example.com/ad")).toBe(true);
    expect(sanitizeAdvertisement({ ...ad, targetUrl: "javascript:alert(1)" })).toBeNull();
    expect(validateAdvertisement({ ...ad, targetUrl: "data:text/html,hi" }).ok).toBe(false);
    expect(validateAdvertisement({ ...ad, targetUrl: "javascript:alert(1)" }).ok).toBe(false);
  });
});

describe("home page safety and Stage 10 filters", () => {
  const houses = [
    { id: "new", title: "Sea View", type: "Apartment", createdAt: new Date("2026-08-19T08:00:00.000Z"), moderationStatus: "approved" },
    { id: "old", title: "Quiet Room", type: "Single Room", createdAt: new Date("2026-08-18T08:00:00.000Z"), moderationStatus: "approved" },
    { id: "pending", title: "Hidden", type: "Apartment", createdAt: new Date("2026-08-19T09:00:00.000Z"), moderationStatus: "pending" },
  ];

  it("keeps newest-first sorting, date/search/type AND filters, and public moderation", () => {
    expect(filterAndSortListings({ houses, now }).map((house) => house.id)).toEqual(["new", "old"]);
    expect(
      filterAndSortListings({
        houses,
        search: "sea",
        selectedType: "Apartment",
        dateFilter: LISTING_DATE_FILTERS.TODAY,
        now,
      }).map((house) => house.id)
    ).toEqual(["new"]);
  });

  it("does not white-screen when CMS is missing and forces a safe fallback if every section is off", () => {
    const t = (key) => key;
    expect(heroCopy(null, "en", t).title).toBe("home.heroTitle");
    expect(resolveHomeSections({
      heroEnabled: false,
      featuredEnabled: false,
      latestEnabled: false,
      announcementEnabled: false,
    })).toMatchObject({ hero: true, forcedFallback: true, latest: false });
  });
});
