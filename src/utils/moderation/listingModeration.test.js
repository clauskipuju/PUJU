import { describe, expect, it } from "vitest";
import { LISTING_DATE_FILTERS, filterAndSortListings } from "../listingDisplay.js";
import { formatNewListingsBadge } from "../latestListings.js";
import {
  IMAGE_SAFESEARCH_CATEGORIES,
  MODERATION_STATUSES,
  createModerationResult,
} from "./result.js";
import {
  PUBLIC_HOUSE_PAGE_SIZE,
  NEW_LISTINGS_BADGE_PROBE,
  buildHouseModerationFields,
  canViewListing,
  clampClientDecision,
  countNewPublicHouses,
  decideListingSubmission,
  evaluateNewListingModeration,
  getListingModerationStatus,
  isPermissionDeniedListError,
  isMissingCompositeIndexError,
  isPubliclyVisibleListing,
  isUnpublishedListingAccessError,
  loadPublicHousePage,
  loadPublicHousePageWithIndexFallback,
  loadPublicHouseSnapshot,
  publicHouseLocationConstraints,
  publicHouseQueryPlan,
} from "./listingModeration.js";
import { getImageModerationConfig, moderateListingImages } from "./imageModeration.js";
import { buildAdminListingUpdate, ADMIN_LISTING_ACTIONS } from "./admin.js";

const now = new Date("2026-08-19T10:00:00.000Z");

const houses = [
  {
    id: "approved-new",
    title: "Sea View Apartment",
    type: "Apartment",
    createdAt: new Date("2026-08-19T08:00:00.000Z"),
    moderationStatus: MODERATION_STATUSES.APPROVED,
  },
  {
    id: "legacy",
    title: "Quiet Single Room",
    type: "Single Room",
    createdAt: new Date("2026-08-18T08:00:00.000Z"),
  },
  {
    id: "pending",
    title: "Pending Apartment",
    type: "Apartment",
    createdAt: new Date("2026-08-19T09:00:00.000Z"),
    moderationStatus: MODERATION_STATUSES.PENDING,
  },
  {
    id: "rejected",
    title: "Rejected Apartment",
    type: "Apartment",
    createdAt: new Date("2026-08-19T09:30:00.000Z"),
    moderationStatus: MODERATION_STATUSES.REJECTED,
  },
  {
    id: "flagged",
    title: "Flagged Apartment",
    type: "Apartment",
    createdAt: new Date("2026-08-19T09:45:00.000Z"),
    moderationStatus: MODERATION_STATUSES.FLAGGED,
  },
];

describe("listing visibility", () => {
  it("treats missing moderationStatus as approved", () => {
    expect(getListingModerationStatus({ title: "Old house" })).toBe(
      MODERATION_STATUSES.APPROVED
    );
    expect(isPubliclyVisibleListing({ title: "Old house" })).toBe(true);
  });

  it("hides pending, flagged, and rejected listings from the public", () => {
    expect(isPubliclyVisibleListing({ moderationStatus: "pending" })).toBe(false);
    expect(isPubliclyVisibleListing({ moderationStatus: "rejected" })).toBe(false);
    expect(isPubliclyVisibleListing({ moderationStatus: "flagged" })).toBe(false);
    expect(isPubliclyVisibleListing({ moderationStatus: "approved" })).toBe(true);
  });

  it("lets the owner view their own pending listing", () => {
    expect(
      canViewListing(
        { ownerId: "owner-1", moderationStatus: "pending" },
        "owner-1"
      )
    ).toBe(true);
    expect(
      canViewListing(
        { ownerId: "owner-1", moderationStatus: "pending" },
        "someone-else"
      )
    ).toBe(false);
  });

  it("treats permission-denied house reads as hidden, not a white-screen", () => {
    expect(isUnpublishedListingAccessError({ code: "permission-denied" })).toBe(true);
    expect(isUnpublishedListingAccessError({ code: "not-found" })).toBe(true);
    expect(isUnpublishedListingAccessError({ code: "unavailable" })).toBe(false);
    expect(isPermissionDeniedListError({ code: "permission-denied" })).toBe(true);
    expect(isPermissionDeniedListError({ code: "unavailable" })).toBe(false);
  });

  it("retries the public house list with approved-only after permission-denied", async () => {
    const approvedQuery = { kind: "approved" };
    const getDocsImpl = async (ref) => {
      if (ref === "houses") {
        const error = new Error("denied");
        error.code = "permission-denied";
        throw error;
      }
      expect(ref).toEqual(approvedQuery);
      return { docs: [{ id: "a1" }] };
    };

    const snapshot = await loadPublicHouseSnapshot(
      getDocsImpl,
      "houses",
      () => approvedQuery,
      () => ["moderationStatus", "==", "approved"]
    );

    expect(snapshot.docs.map((doc) => doc.id)).toEqual(["a1"]);
  });

  it("builds Firestore location constraints without downloading the country", () => {
    expect(publicHouseLocationConstraints({})).toEqual([]);
    expect(publicHouseLocationConstraints({ region: "", district: "Mbeya City" })).toEqual(
      [{ field: "district", op: "==", value: "Mbeya City" }]
    );
    expect(publicHouseLocationConstraints({ region: "Mbeya" })).toEqual([
      { field: "region", op: "==", value: "Mbeya" },
    ]);
    expect(
      publicHouseLocationConstraints({
        region: "Mbeya",
        district: "Mbeya City",
      })
    ).toEqual([
      { field: "region", op: "==", value: "Mbeya" },
      { field: "district", op: "==", value: "Mbeya City" },
    ]);
  });

  it("applies region and district filters in the public house query", async () => {
    const seen = [];
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      return { docs: [] };
    };
    const whereImpl = (field, op, value) => ({ field, op, value });
    const queryImpl = (ref, ...constraints) => ({ ref, constraints });

    await loadPublicHouseSnapshot(getDocsImpl, "houses", queryImpl, whereImpl, {
      region: "Mbeya",
      district: "Mbeya City",
    });

    expect(seen[0]).toEqual({
      ref: "houses",
      constraints: [
        { field: "region", op: "==", value: "Mbeya" },
        { field: "district", op: "==", value: "Mbeya City" },
      ],
    });
  });

  it("retries approved-only together with location filters after permission-denied", async () => {
    const seen = [];
    const getDocsImpl = async (ref) => {
      if (seen.length === 0) {
        seen.push(ref);
        const error = new Error("denied");
        error.code = "permission-denied";
        throw error;
      }
      seen.push(ref);
      return { docs: [{ id: "mbeya-1" }] };
    };
    const whereImpl = (field, op, value) => ({ field, op, value });
    const queryImpl = (ref, ...constraints) => ({ ref, constraints });

    const snapshot = await loadPublicHouseSnapshot(
      getDocsImpl,
      "houses",
      queryImpl,
      whereImpl,
      { region: "Mbeya" }
    );

    expect(seen[1].constraints).toEqual([
      { field: "moderationStatus", op: "==", value: "approved" },
      { field: "region", op: "==", value: "Mbeya" },
    ]);
    expect(snapshot.docs.map((doc) => doc.id)).toEqual(["mbeya-1"]);
  });
});

describe("paginated public house queries", () => {
  const whereImpl = (field, op, value) => ({ field, op, value });
  const orderByImpl = (field, direction) => ({ orderBy: field, direction });
  const limitImpl = (n) => ({ limit: n });
  const startAfterImpl = (cursor) => ({ startAfter: cursor?.id || cursor });
  const queryImpl = (ref, ...constraints) => ({ ref, constraints });

  it("plans all-regions, region-only, and region+district queries with a page limit", () => {
    const allRegions = publicHouseQueryPlan({ location: {}, pageSize: 24 });
    expect(allRegions.constraints).toEqual([]);
    expect(allRegions.pageSize).toBe(24);
    expect(allRegions.fetchLimit).toBe(25);
    expect(allRegions.orderBy).toEqual({ field: "createdAt", direction: "desc" });

    expect(publicHouseQueryPlan({ location: { region: "Mbeya" } }).constraints).toEqual([
      { field: "region", op: "==", value: "Mbeya" },
    ]);
    expect(
      publicHouseQueryPlan({
        location: { region: "Mbeya", district: "Mbeya City" },
      }).constraints
    ).toEqual([
      { field: "region", op: "==", value: "Mbeya" },
      { field: "district", op: "==", value: "Mbeya City" },
    ]);
    expect(
      publicHouseQueryPlan({ location: { district: "Mbeya City" } }).constraints
    ).toEqual([{ field: "district", op: "==", value: "Mbeya City" }]);
    expect(
      publicHouseQueryPlan({
        postedFromMs: 1000,
        postedToMs: 2000,
        sortDirection: "asc",
      })
    ).toMatchObject({
      orderBy: { field: "createdAt", direction: "asc" },
      constraints: [
        { field: "createdAt", op: ">=", valueMs: 1000 },
        { field: "createdAt", op: "<=", valueMs: 2000 },
      ],
    });
  });

  it("never issues an unbounded collection read", async () => {
    const seen = [];
    const docs = Array.from({ length: 25 }, (_, index) => ({
      id: `h${index}`,
      data: () => ({
        region: "Mbeya",
        title: `House ${index}`,
        phone: "0712000000",
        whatsapp: "0755000000",
      }),
    }));
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      return { docs };
    };

    const page = await loadPublicHousePage({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      location: { region: "Mbeya", district: "Mbeya City" },
      pageSize: PUBLIC_HOUSE_PAGE_SIZE,
    });

    expect(seen).toHaveLength(1);
    expect(seen[0].constraints).toEqual([
      { field: "region", op: "==", value: "Mbeya" },
      { field: "district", op: "==", value: "Mbeya City" },
      { orderBy: "createdAt", direction: "desc" },
      { limit: PUBLIC_HOUSE_PAGE_SIZE + 1 },
    ]);
    expect(page.houses).toHaveLength(PUBLIC_HOUSE_PAGE_SIZE);
    expect(page.hasMore).toBe(true);
    expect(page.cursor.id).toBe(`h${PUBLIC_HOUSE_PAGE_SIZE - 1}`);
    expect(page.houses[0].phone).toBeUndefined();
    expect(page.houses[0].whatsapp).toBeUndefined();
  });

  it("falls back to createdAt-only pagination when a composite index is missing", async () => {
    expect(
      isMissingCompositeIndexError({
        code: "failed-precondition",
        message: "The query requires an index.",
      })
    ).toBe(true);
    expect(
      isMissingCompositeIndexError({
        code: "permission-denied",
        message: "The query requires an index.",
      })
    ).toBe(false);

    const seen = [];
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      if (seen.length === 1) {
        throw Object.assign(new Error("The query requires an index."), {
          code: "failed-precondition",
        });
      }
      return {
        docs: [{ id: "latest", data: () => ({ region: "Arusha", title: "Latest" }) }],
      };
    };

    const page = await loadPublicHousePageWithIndexFallback({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      location: { region: "Mtwara", district: "Mtwara City" },
      postedFromMs: 1000,
      postedToMs: 2000,
      pageSize: 24,
    });

    expect(page.usedIndexFallback).toBe(true);
    expect(page.houses).toEqual([
      { id: "latest", region: "Arusha", title: "Latest" },
    ]);
    expect(seen[1].constraints).toEqual([
      { orderBy: "createdAt", direction: "desc" },
      { limit: 25 },
    ]);
  });

  it("does not hide a permission error behind the index fallback", async () => {
    await expect(
      loadPublicHousePageWithIndexFallback({
        getDocsImpl: async () => {
          throw Object.assign(new Error("denied"), {
            code: "permission-denied",
          });
        },
        queryImpl,
        whereImpl,
        orderByImpl,
        limitImpl,
        startAfterImpl,
        housesRef: "houses",
        location: { region: "Mtwara" },
      })
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("paginates with startAfter and location filters together", async () => {
    const seen = [];
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      return {
        docs: [{ id: "next", data: () => ({ region: "Mbeya" }) }],
      };
    };

    await loadPublicHousePage({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      location: { region: "Mbeya" },
      pageSize: 24,
      cursor: { id: "prev" },
    });

    expect(seen[0].constraints).toEqual([
      { field: "region", op: "==", value: "Mbeya" },
      { orderBy: "createdAt", direction: "desc" },
      { startAfter: "prev" },
      { limit: 25 },
    ]);
  });

  it("loads Latest pages newest-first without downloading the whole collection", async () => {
    const seen = [];
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      return { docs: [] };
    };

    await loadPublicHousePage({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      location: {},
      pageSize: PUBLIC_HOUSE_PAGE_SIZE,
    });

    expect(seen[0]).not.toBe("houses");
    expect(seen[0].constraints).toEqual([
      { orderBy: "createdAt", direction: "desc" },
      { limit: PUBLIC_HOUSE_PAGE_SIZE + 1 },
    ]);
  });

  it("filters the new-listings badge by posted-after in Firestore, not in the browser", async () => {
    const seen = [];
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      return { docs: [] };
    };
    const postedAfterMs = Date.parse("2026-08-10T00:00:00.000Z");

    await loadPublicHousePage({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      location: {},
      postedAfterMs,
      pageSize: 24,
    });

    expect(seen[0].constraints).toEqual([
      {
        field: "createdAt",
        op: ">",
        value: new Date(postedAfterMs),
      },
      { orderBy: "createdAt", direction: "desc" },
      { limit: 25 },
    ]);
  });

  it("retries a paginated location query with approved-only after permission-denied", async () => {
    const seen = [];
    const getDocsImpl = async (ref) => {
      if (seen.length === 0) {
        seen.push(ref);
        const error = new Error("denied");
        error.code = "permission-denied";
        throw error;
      }
      seen.push(ref);
      return { docs: [{ id: "ok", data: () => ({ region: "Arusha" }) }] };
    };

    const page = await loadPublicHousePage({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      location: { region: "Arusha" },
      pageSize: 24,
    });

    expect(seen[1].constraints[0]).toEqual({
      field: "moderationStatus",
      op: "==",
      value: "approved",
    });
    expect(page.houses.map((house) => house.id)).toEqual(["ok"]);
    expect(page.usedApprovedFilter).toBe(true);
  });

  it("counts at most 16 new listings and never reads the whole collection", async () => {
    const seen = [];
    const docs = Array.from({ length: NEW_LISTINGS_BADGE_PROBE + 1 }, (_, index) => ({
      id: `n${index}`,
      data: () => ({ createdAt: new Date() }),
    }));
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      return { docs };
    };

    const count = await countNewPublicHouses({
      getDocsImpl,
      queryImpl,
      whereImpl,
      orderByImpl,
      limitImpl,
      startAfterImpl,
      housesRef: "houses",
      lastSeenMs: Date.parse("2026-08-10T00:00:00.000Z"),
    });

    expect(count).toBe(NEW_LISTINGS_BADGE_PROBE);
    expect(seen).toHaveLength(1);
    expect(seen[0].constraints).toEqual([
      {
        field: "createdAt",
        op: ">",
        value: new Date("2026-08-10T00:00:00.000Z"),
      },
      { orderBy: "createdAt", direction: "desc" },
      { limit: NEW_LISTINGS_BADGE_PROBE + 1 },
    ]);
    expect(seen[0]).not.toBe("houses");
    expect(await countNewPublicHouses({ lastSeenMs: null })).toBe(0);
  });

  it("maps probed new-listing counts onto the 15+ badge without a full collection read", async () => {
    const badgeFromSnapshotSize = async (size) => {
      const seen = [];
      const count = await countNewPublicHouses({
        getDocsImpl: async (ref) => {
          seen.push(ref);
          return {
            docs: Array.from({ length: size }, (_, index) => ({
              id: `n${index}`,
              data: () => ({ createdAt: new Date() }),
            })),
          };
        },
        queryImpl,
        whereImpl,
        orderByImpl,
        limitImpl,
        startAfterImpl,
        housesRef: "houses",
        lastSeenMs: Date.parse("2026-08-10T00:00:00.000Z"),
      });
      expect(seen).toHaveLength(1);
      expect(seen[0].constraints).toContainEqual({
        limit: NEW_LISTINGS_BADGE_PROBE + 1,
      });
      return formatNewListingsBadge(count);
    };

    expect(await badgeFromSnapshotSize(0)).toBe("0");
    expect(await badgeFromSnapshotSize(3)).toBe("3");
    expect(await badgeFromSnapshotSize(7)).toBe("7");
    expect(await badgeFromSnapshotSize(15)).toBe("15+");
    expect(await badgeFromSnapshotSize(16)).toBe("15+");
    expect(await badgeFromSnapshotSize(50)).toBe("15+");
  });

  it("treats the badge as new-since-last-seen, not total listings", async () => {
    const baseline = Date.parse("2026-08-10T00:00:00.000Z");
    const viewedFirstBatch = Date.parse("2026-08-16T12:00:00.000Z");
    const viewedSecondBatch = Date.parse("2026-08-21T12:00:00.000Z");
    const oldListings = [
      { id: "old-1", createdAt: new Date("2026-01-01T00:00:00.000Z") },
      { id: "old-2", createdAt: new Date("2026-07-01T00:00:00.000Z") },
    ];
    const firstFive = Array.from({ length: 5 }, (_, index) => ({
      id: `first-${index + 1}`,
      createdAt: new Date(`2026-08-11T0${index}:00:00.000Z`),
    }));
    const laterFour = Array.from({ length: 4 }, (_, index) => ({
      id: `later-${index + 1}`,
      createdAt: new Date(`2026-08-17T0${index}:00:00.000Z`),
    }));
    const flood = Array.from({ length: 20 }, (_, index) => ({
      id: `flood-${index + 1}`,
      createdAt: new Date(
        `2026-08-25T${String(index).padStart(2, "0")}:00:00.000Z`
      ),
    }));
    let catalog = [...oldListings, ...firstFive];
    const seen = [];
    const getDocsImpl = async (ref) => {
      seen.push(ref);
      expect(ref).not.toBe("houses");
      const after = ref.constraints.find(
        (constraint) => constraint.field === "createdAt" && constraint.op === ">"
      );
      const limitConstraint = ref.constraints.find(
        (constraint) => constraint.limit != null
      );
      expect(after).toBeTruthy();
      expect(limitConstraint.limit).toBe(NEW_LISTINGS_BADGE_PROBE + 1);

      const matching = catalog
        .filter((house) => house.createdAt.getTime() > after.value.getTime())
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limitConstraint.limit)
        .map((house) => ({
          id: house.id,
          data: () => ({ createdAt: house.createdAt }),
        }));
      return { docs: matching };
    };

    const countAt = (lastSeenMs) =>
      countNewPublicHouses({
        getDocsImpl,
        queryImpl,
        whereImpl,
        orderByImpl,
        limitImpl,
        startAfterImpl,
        housesRef: "houses",
        lastSeenMs,
      });

    expect(await countNewPublicHouses({ lastSeenMs: null, getDocsImpl })).toBe(0);
    expect(seen).toHaveLength(0);

    const fiveNew = await countAt(baseline);
    expect(fiveNew).toBe(5);
    expect(formatNewListingsBadge(fiveNew)).toBe("5");
    expect(seen[0].constraints).toEqual([
      { field: "createdAt", op: ">", value: new Date(baseline) },
      { orderBy: "createdAt", direction: "desc" },
      { limit: NEW_LISTINGS_BADGE_PROBE + 1 },
    ]);

    expect(await countAt(viewedFirstBatch)).toBe(0);

    catalog = [...catalog, ...laterFour];
    const fourNew = await countAt(viewedFirstBatch);
    expect(fourNew).toBe(4);
    expect(formatNewListingsBadge(fourNew)).toBe("4");
    expect(fourNew).not.toBe(9);

    expect(await countAt(viewedSecondBatch)).toBe(0);

    catalog = [...catalog, ...flood];
    const sixteenPlus = await countAt(viewedSecondBatch);
    expect(sixteenPlus).toBe(NEW_LISTINGS_BADGE_PROBE);
    expect(formatNewListingsBadge(sixteenPlus)).toBe("15+");
    expect(seen.every((ref) => ref !== "houses")).toBe(true);
    expect(
      seen.every((ref) =>
        ref.constraints.some(
          (constraint) => constraint.limit === NEW_LISTINGS_BADGE_PROBE + 1
        )
      )
    ).toBe(true);
  });
});

describe("filterAndSortListings public moderation", () => {
  it("keeps approved and legacy listings visible", () => {
    const result = filterAndSortListings({ houses, now });
    expect(result.map((house) => house.id)).toEqual(["approved-new", "legacy"]);
  });

  it("excludes pending, flagged, and rejected listings from public results", () => {
    const result = filterAndSortListings({
      houses,
      search: "apartment",
      selectedType: "Apartment",
      dateFilter: LISTING_DATE_FILTERS.TODAY,
      now,
    });

    expect(result.map((house) => house.id)).toEqual(["approved-new"]);
  });
});

describe("decideListingSubmission", () => {
  it("does not approve a listing when image AI moderation is unavailable", () => {
    const decision = decideListingSubmission({
      textResult: createModerationResult({
        allowed: true,
        status: MODERATION_STATUSES.APPROVED,
      }),
      imageResult: createModerationResult({
        allowed: true,
        status: MODERATION_STATUSES.PENDING,
        reason: "image_moderation_unavailable",
      }),
    });

    expect(decision).toMatchObject({
      allowed: true,
      status: MODERATION_STATUSES.PENDING,
      reason: "image_moderation_unavailable",
    });
  });

  it("rejects when listing text is not allowed", () => {
    const decision = decideListingSubmission({
      textResult: createModerationResult({
        allowed: false,
        status: MODERATION_STATUSES.REJECTED,
        categories: ["sexual"],
        reason: "sexual",
      }),
      imageResult: createModerationResult({
        allowed: true,
        status: MODERATION_STATUSES.APPROVED,
      }),
    });

    expect(decision.allowed).toBe(false);
    expect(decision.status).toBe(MODERATION_STATUSES.REJECTED);
  });
});

describe("image moderation foundation", () => {
  it("exposes SafeSearch categories without treating images as AI-approved", async () => {
    expect(IMAGE_SAFESEARCH_CATEGORIES).toEqual([
      "adult",
      "racy",
      "violence",
      "medical",
      "spoof",
    ]);
    expect(getImageModerationConfig().configured).toBe(false);

    const result = await moderateListingImages([{}]);
    expect(result.status).toBe(MODERATION_STATUSES.PENDING);
    expect(result.reason).toBe("image_moderation_unavailable");
  });
});

describe("evaluateNewListingModeration", () => {
  it("keeps a clean listing pending until server-side image moderation exists", async () => {
    const { decision } = await evaluateNewListingModeration({
      title: "Apartment in Mikocheni",
      type: "Apartment",
      description: "Two bedroom apartment for rent near a school.",
    });

    expect(decision.allowed).toBe(true);
    expect(decision.status).toBe(MODERATION_STATUSES.PENDING);
  });

  it("does not let the client save approved even if the server returns approved", async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({
        status: "approved",
        allowed: true,
        categories: [],
        reason: "",
        imageResults: [],
        textResults: [],
      }),
    });

    const { decision } = await evaluateNewListingModeration(
      {
        title: "Apartment in Mikocheni",
        type: "Apartment",
        description: "Two bedroom apartment for rent near a school.",
      },
      ["https://example.com/house.jpg"],
      {
        config: {
          configured: true,
          endpoint: "https://moderation.example/v1",
        },
        fetchImpl,
      }
    );

    expect(decision.status).toBe(MODERATION_STATUSES.PENDING);
    expect(
      buildHouseModerationFields(decision).moderationStatus
    ).toBe(MODERATION_STATUSES.PENDING);
  });

  it("clamps a combined approved decision to pending", () => {
    expect(
      clampClientDecision(
        decideListingSubmission({
          textResult: createModerationResult({
            allowed: true,
            status: MODERATION_STATUSES.APPROVED,
          }),
          imageResult: createModerationResult({
            allowed: true,
            status: MODERATION_STATUSES.APPROVED,
          }),
        })
      ).status
    ).toBe(MODERATION_STATUSES.PENDING);
  });
});

describe("admin moderation helpers", () => {
  it("builds approve, reject, flag, and remove updates", () => {
    expect(
      buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.APPROVE, { adminId: "a1" })
    ).toMatchObject({
      moderationStatus: MODERATION_STATUSES.APPROVED,
      moderationDecision: "approved",
      moderationReviewedBy: "a1",
    });
    expect(
      buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.REJECT, { reason: "spam" })
        .moderationStatus
    ).toBe(MODERATION_STATUSES.REJECTED);
    expect(
      buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.FLAG).moderationStatus
    ).toBe(MODERATION_STATUSES.FLAGGED);
    expect(
      buildAdminListingUpdate(ADMIN_LISTING_ACTIONS.REMOVE).moderationStatus
    ).toBe(MODERATION_STATUSES.REMOVED);
  });
});
