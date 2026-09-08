import { sanitizePublicListings } from "../payments/listingContacts.js";
import {
  MODERATION_STATUSES,
  createModerationResult,
} from "./result.js";
import { moderateListingText } from "./textModeration.js";
import { requestServerModeration } from "./imageModeration.js";
import { ownerCanWriteModerationStatus } from "./serverContract.js";
import { isLegacyUnmoderatedListing } from "./legacyHouses.js";

export function getListingModerationStatus(house) {
  const status = house?.moderationStatus;
  if (!status) {
    return MODERATION_STATUSES.APPROVED;
  }
  return status;
}

export function isPubliclyVisibleListing(house) {
  return getListingModerationStatus(house) === MODERATION_STATUSES.APPROVED;
}

export function canViewListing(house, viewerId = "") {
  if (isPubliclyVisibleListing(house)) {
    return true;
  }

  return Boolean(viewerId && house?.ownerId && viewerId === house.ownerId);
}

export function isUnpublishedListingAccessError(error) {
  const code = String(error?.code || "");
  return (
    code === "permission-denied" ||
    code === "firestore/permission-denied" ||
    code === "not-found" ||
    code === "firestore/not-found"
  );
}

export function isPermissionDeniedListError(error) {
  const code = String(error?.code || "");
  return code === "permission-denied" || code === "firestore/permission-denied";
}

export function isMissingCompositeIndexError(error) {
  const code = String(error?.code || "");
  if (code !== "failed-precondition" && code !== "firestore/failed-precondition") {
    return false;
  }

  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("index") ||
    message.includes("requires an index") ||
    message.includes("create_composite")
  );
}

function hasServerSideHouseFilters({
  location = {},
  postedFromMs = null,
  postedToMs = null,
  postedAfterMs = null,
} = {}) {
  return Boolean(
    String(location.region || "").trim() ||
      String(location.district || "").trim() ||
      Number(postedFromMs) > 0 ||
      Number(postedToMs) > 0 ||
      Number(postedAfterMs) > 0
  );
}

export const PUBLIC_HOUSE_PAGE_SIZE = 24;
export const NEW_LISTINGS_BADGE_PROBE = 16;

export function publicHouseLocationConstraints(location = {}) {
  const region = String(location.region || "").trim();
  const district = String(location.district || "").trim();
  const constraints = [];

  if (region) {
    constraints.push({ field: "region", op: "==", value: region });
  }

  if (district) {
    constraints.push({ field: "district", op: "==", value: district });
  }

  return constraints;
}

export function publicHouseQueryPlan({
  location = {},
  postedAfterMs = null,
  postedFromMs = null,
  postedToMs = null,
  sortDirection = "desc",
  pageSize = PUBLIC_HOUSE_PAGE_SIZE,
} = {}) {
  const constraints = [...publicHouseLocationConstraints(location)];
  const from = Number(postedFromMs);
  const to = Number(postedToMs);
  const after = Number(postedAfterMs);

  if (Number.isFinite(from) && from > 0) {
    constraints.push({
      field: "createdAt",
      op: ">=",
      valueMs: from,
    });
  } else if (Number.isFinite(after) && after > 0) {
    constraints.push({
      field: "createdAt",
      op: ">",
      valueMs: after,
    });
  }

  if (Number.isFinite(to) && to > 0) {
    constraints.push({
      field: "createdAt",
      op: "<=",
      valueMs: to,
    });
  }

  const size = Math.max(1, Number(pageSize) || PUBLIC_HOUSE_PAGE_SIZE);
  const direction = sortDirection === "asc" ? "asc" : "desc";

  return {
    constraints,
    orderBy: { field: "createdAt", direction },
    pageSize: size,
    fetchLimit: size + 1,
  };
}

function toCreatedAtValue(constraint) {
  if (constraint.valueMs != null) {
    return new Date(constraint.valueMs);
  }
  return constraint.value;
}

function buildPublicHouseQueryConstraints({
  whereImpl,
  orderByImpl,
  limitImpl,
  startAfterImpl,
  plan,
  cursor,
  approvedOnly,
}) {
  const parts = [];
  if (approvedOnly) {
    parts.push(whereImpl("moderationStatus", "==", "approved"));
  }
  for (const constraint of plan.constraints) {
    parts.push(
      whereImpl(constraint.field, constraint.op, toCreatedAtValue(constraint))
    );
  }
  parts.push(orderByImpl(plan.orderBy.field, plan.orderBy.direction));
  if (cursor) {
    parts.push(startAfterImpl(cursor));
  }
  parts.push(limitImpl(plan.fetchLimit));
  return parts;
}

function pageFromSnapshot(snapshot, pageSize) {
  const docs = snapshot?.docs || [];
  const hasMore = docs.length > pageSize;
  const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
  return {
    docs: pageDocs,
    houses: sanitizePublicListings(
      pageDocs.map((houseDoc) => ({
        id: houseDoc.id,
        ...houseDoc.data(),
      }))
    ),
    hasMore,
    cursor: pageDocs[pageDocs.length - 1] || null,
    pageSize,
  };
}

/**
 * Paginated public house query. Location and optional posted-after filters
 * run in Firestore. The browser only receives one page at a time.
 */
export async function loadPublicHousePage({
  getDocsImpl,
  queryImpl,
  whereImpl,
  orderByImpl,
  limitImpl,
  startAfterImpl,
  housesRef,
  location = {},
  postedAfterMs = null,
  postedFromMs = null,
  postedToMs = null,
  sortDirection = "desc",
  pageSize = PUBLIC_HOUSE_PAGE_SIZE,
  cursor = null,
} = {}) {
  const plan = publicHouseQueryPlan({
    location,
    postedAfterMs,
    postedFromMs,
    postedToMs,
    sortDirection,
    pageSize,
  });

  const run = async (approvedOnly) => {
    const snapshot = await getDocsImpl(
      queryImpl(
        housesRef,
        ...buildPublicHouseQueryConstraints({
          whereImpl,
          orderByImpl,
          limitImpl,
          startAfterImpl,
          plan,
          cursor,
          approvedOnly,
        })
      )
    );
    return {
      ...pageFromSnapshot(snapshot, plan.pageSize),
      usedApprovedFilter: approvedOnly,
      plan,
    };
  };

  try {
    return await run(false);
  } catch (error) {
    if (!isPermissionDeniedListError(error)) {
      throw error;
    }
    return run(true);
  }
}

/**
 * If a filtered Home query needs a composite index that is not deployed yet,
 * retry with createdAt-only pagination. Callers still apply region/district/date
 * client-side. Does not change listing visibility rules.
 */
export async function loadPublicHousePageWithIndexFallback(args = {}) {
  try {
    const page = await loadPublicHousePage(args);
    return { ...page, usedIndexFallback: false };
  } catch (error) {
    if (!isMissingCompositeIndexError(error) || !hasServerSideHouseFilters(args)) {
      throw error;
    }

    const page = await loadPublicHousePage({
      ...args,
      location: {},
      postedFromMs: null,
      postedToMs: null,
      postedAfterMs: null,
    });
    return { ...page, usedIndexFallback: true };
  }
}

export async function countNewPublicHouses({
  getDocsImpl,
  queryImpl,
  whereImpl,
  orderByImpl,
  limitImpl,
  startAfterImpl = () => null,
  housesRef,
  lastSeenMs,
} = {}) {
  const after = Number(lastSeenMs);
  if (!Number.isFinite(after) || after <= 0) {
    return 0;
  }

  const page = await loadPublicHousePage({
    getDocsImpl,
    queryImpl,
    whereImpl,
    orderByImpl,
    limitImpl,
    startAfterImpl,
    housesRef,
    postedAfterMs: after,
    pageSize: NEW_LISTINGS_BADGE_PROBE,
  });

  return page.houses.length;
}

/**
 * Public Home first tries an unfiltered collection read so legacy listings
 * without moderationStatus still appear under older rules. If the tightened
 * list rule denies that query, retry with approved-only.
 * Region/district filters are applied in Firestore, not by downloading the
 * whole country then filtering in the browser.
 */
export async function loadPublicHouseSnapshot(
  getDocsImpl,
  housesRef,
  queryImpl,
  whereImpl,
  location = {}
) {
  const extra = publicHouseLocationConstraints(location).map((constraint) =>
    whereImpl(constraint.field, constraint.op, constraint.value)
  );

  try {
    if (extra.length === 0) {
      return await getDocsImpl(housesRef);
    }
    return await getDocsImpl(queryImpl(housesRef, ...extra));
  } catch (error) {
    if (!isPermissionDeniedListError(error)) {
      throw error;
    }

    return getDocsImpl(
      queryImpl(
        housesRef,
        whereImpl("moderationStatus", "==", "approved"),
        ...extra
      )
    );
  }
}

export function decideListingSubmission({
  textResult,
  imageResult,
} = {}) {
  const text = textResult || createModerationResult({ allowed: false, status: MODERATION_STATUSES.REJECTED });
  const image = imageResult || createModerationResult({
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    reason: "image_moderation_unavailable",
  });

  if (!text.allowed || text.status === MODERATION_STATUSES.REJECTED) {
    return createModerationResult({
      allowed: false,
      status: MODERATION_STATUSES.REJECTED,
      categories: text.categories,
      reason: text.reason || "text_rejected",
    });
  }

  if (!image.allowed || image.status === MODERATION_STATUSES.REJECTED) {
    return createModerationResult({
      allowed: false,
      status: MODERATION_STATUSES.REJECTED,
      categories: [...text.categories, ...image.categories],
      reason: image.reason || "image_rejected",
    });
  }

  if (
    text.status === MODERATION_STATUSES.FLAGGED ||
    image.status === MODERATION_STATUSES.FLAGGED
  ) {
    return createModerationResult({
      allowed: true,
      status: MODERATION_STATUSES.FLAGGED,
      categories: [...text.categories, ...image.categories],
      reason: text.reason || image.reason || "flagged",
    });
  }

  if (
    text.status === MODERATION_STATUSES.APPROVED &&
    image.status === MODERATION_STATUSES.APPROVED
  ) {
    return createModerationResult({
      allowed: true,
      status: MODERATION_STATUSES.APPROVED,
      categories: [],
      reason: "",
    });
  }

  return createModerationResult({
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    categories: [...text.categories, ...image.categories],
    reason: image.reason || text.reason || "awaiting_moderation",
  });
}

export function clampClientDecision(decision) {
  if (!decision) {
    return createModerationResult({
      allowed: true,
      status: MODERATION_STATUSES.PENDING,
      reason: "awaiting_moderation",
    });
  }

  if (decision.status === MODERATION_STATUSES.REJECTED) {
    return createModerationResult({
      allowed: false,
      status: MODERATION_STATUSES.REJECTED,
      categories: decision.categories,
      reason: decision.reason || "rejected",
    });
  }

  if (decision.status === MODERATION_STATUSES.FLAGGED) {
    return createModerationResult({
      allowed: true,
      status: MODERATION_STATUSES.FLAGGED,
      categories: decision.categories,
      reason: decision.reason || "flagged",
    });
  }

  return createModerationResult({
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    categories: decision.categories,
    reason:
      decision.status === MODERATION_STATUSES.APPROVED
        ? "awaiting_admin_approval"
        : decision.reason || "awaiting_moderation",
  });
}

export async function evaluateNewListingModeration(listing, images, options = {}) {
  const textResult = moderateListingText(listing);
  if (!textResult.allowed) {
    return {
      textResult,
      imageResult: createModerationResult({
        allowed: true,
        status: MODERATION_STATUSES.PENDING,
        reason: "skipped_after_text_rejection",
      }),
      decision: clampClientDecision(
        decideListingSubmission({
          textResult,
          imageResult: createModerationResult({
            allowed: true,
            status: MODERATION_STATUSES.PENDING,
          }),
        })
      ),
    };
  }

  const imageResult = await requestServerModeration(listing, images, options);
  return {
    textResult,
    imageResult,
    decision: clampClientDecision(
      decideListingSubmission({ textResult, imageResult })
    ),
  };
}

export function buildHouseModerationFields(decision, source = "puju_client_foundation") {
  const writable = clampClientDecision(decision);

  if (!ownerCanWriteModerationStatus(writable.status)) {
    writable.status = MODERATION_STATUSES.PENDING;
    writable.allowed = true;
    writable.reason = "awaiting_admin_approval";
  }

  return {
    moderationStatus: writable.status,
    moderationCategories: writable.categories || [],
    moderationReason: writable.reason || "",
    moderationSource: source,
    moderatedAt: new Date(),
  };
}

export function listingContentChanged(previous = {}, next = {}) {
  const fields = [
    "title",
    "description",
    "type",
    "street",
    "ward",
    "district",
    "region",
    "landmarks",
  ];

  const textChanged = fields.some(
    (field) => String(previous[field] || "") !== String(next[field] || "")
  );
  const previousImages = Array.isArray(previous.images)
    ? previous.images.map((item) => String(item || "")).join("|")
    : "";
  const nextImages = Array.isArray(next.images)
    ? next.images.map((item) => String(item || "")).join("|")
    : "";

  return textChanged || previousImages !== nextImages;
}

export function submissionMessageKey(decision) {
  if (!decision?.allowed || decision.status === MODERATION_STATUSES.REJECTED) {
    return "houses.moderationRejected";
  }
  if (decision.status === MODERATION_STATUSES.APPROVED) {
    return "houses.publishOk";
  }
  return "houses.moderationPending";
}

export function listingStatusMessageKey(house) {
  if (isLegacyUnmoderatedListing(house)) {
    return "houses.statusLegacy";
  }

  const status = getListingModerationStatus(house);
  if (status === MODERATION_STATUSES.PENDING) {
    return "houses.statusPending";
  }
  if (status === MODERATION_STATUSES.REJECTED) {
    return "houses.statusRejected";
  }
  if (status === MODERATION_STATUSES.FLAGGED) {
    return "houses.statusFlagged";
  }
  if (status === MODERATION_STATUSES.REMOVED) {
    return "houses.statusRejected";
  }
  return "houses.statusApproved";
}
