import {
  getListingPostedMs,
  sortListingsNewestFirst,
} from "./listingDisplay.js";
import { isPubliclyVisibleListing } from "./moderation/listingModeration.js";
import { sanitizePublicListings } from "./payments/listingContacts.js";

export const LATEST_SEEN_STORAGE_KEY = "puju_latest_listings_seen_at";
export const LATEST_SEEN_PROFILE_FIELD = "latestListingsSeenAt";
export const NEW_LISTINGS_BADGE_CAP = 15;

export function formatNewListingsBadge(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n >= NEW_LISTINGS_BADGE_CAP) {
    return `${NEW_LISTINGS_BADGE_CAP}+`;
  }
  return String(n);
}

export function shouldShowNewListingsBadge(count) {
  return Math.max(0, Math.floor(Number(count) || 0)) > 0;
}

export function getBrowserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function latestSeenStorageKey(userId = "") {
  const uid = String(userId || "").trim();
  return uid
    ? `${LATEST_SEEN_STORAGE_KEY}:${uid}`
    : LATEST_SEEN_STORAGE_KEY;
}

export function parseSeenAtMs(value) {
  if (value == null || value === "") {
    return null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const numeric = Number(trimmed);
      return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
    }

    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }

  if (typeof value.toDate === "function") {
    const date = value.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime())
      ? date.getTime()
      : null;
  }

  if (typeof value.seconds === "number") {
    const date = new Date(value.seconds * 1000);
    return Number.isNaN(date.getTime()) ? null : date.getTime();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }

  return null;
}

export function readLastSeenMs(storage, userId = "") {
  if (!storage?.getItem) {
    return null;
  }

  try {
    return parseSeenAtMs(storage.getItem(latestSeenStorageKey(userId)));
  } catch {
    return null;
  }
}

export function writeLastSeenMs(storage, userId = "", ms) {
  const value = parseSeenAtMs(ms);
  if (!storage?.setItem || value == null) {
    return false;
  }

  try {
    storage.setItem(latestSeenStorageKey(userId), String(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Logged-in profile timestamp wins when both exist and is later.
 * Using the later of the two avoids re-counting already-seen listings.
 */
export function resolveLastSeenMs(profileValue, storageValue) {
  const times = [parseSeenAtMs(profileValue), parseSeenAtMs(storageValue)].filter(
    (value) => value != null
  );

  if (times.length === 0) {
    return null;
  }

  return Math.max(...times);
}

export function isNewPublicListing(house, lastSeenMs) {
  if (!isPubliclyVisibleListing(house)) {
    return false;
  }

  if (lastSeenMs == null) {
    return false;
  }

  const postedMs = getListingPostedMs(house);
  if (!postedMs) {
    return false;
  }

  return postedMs > lastSeenMs;
}

export function selectNewPublicListings(houses, lastSeenMs) {
  return sortListingsNewestFirst(
    (houses || []).filter((house) => isNewPublicListing(house, lastSeenMs))
  );
}

export function countNewPublicListings(houses, lastSeenMs) {
  return selectNewPublicListings(houses, lastSeenMs).length;
}

export function toPublicListings(houses) {
  return sanitizePublicListings(
    (houses || []).filter((house) => isPubliclyVisibleListing(house))
  );
}

export const LATEST_VIEW_SNAPSHOT_KEY = "puju_latest_view_ids";

export function readLatestViewIds(storage) {
  if (!storage?.getItem) {
    return null;
  }

  try {
    const parsed = JSON.parse(storage.getItem(LATEST_VIEW_SNAPSHOT_KEY) || "null");
    if (!Array.isArray(parsed)) {
      return null;
    }

    return parsed.map((id) => String(id || "")).filter(Boolean);
  } catch {
    return null;
  }
}

export function writeLatestViewIds(storage, ids) {
  if (!storage?.setItem) {
    return false;
  }

  try {
    storage.setItem(
      LATEST_VIEW_SNAPSHOT_KEY,
      JSON.stringify((ids || []).map((id) => String(id || "")).filter(Boolean))
    );
    return true;
  } catch {
    return false;
  }
}

export function clearLatestViewIds(storage) {
  if (!storage?.removeItem) {
    return;
  }

  try {
    storage.removeItem(LATEST_VIEW_SNAPSHOT_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function housesFromIds(houses, ids) {
  const idSet = new Set((ids || []).map((id) => String(id)));
  return sortListingsNewestFirst(
    toPublicListings(houses).filter((house) => idSet.has(String(house.id)))
  );
}
