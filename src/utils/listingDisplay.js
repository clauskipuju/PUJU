import { isPubliclyVisibleListing } from "./moderation/listingModeration.js";
import { listingMatchesLocation } from "../data/tanzaniaLocations.js";
import { sanitizePublicListings } from "./payments/listingContacts.js";

const TANZANIA_TZ = "Africa/Dar_es_Salaam";

export function toListingDate(value) {
  if (!value) {
    return null;
  }

  if (typeof value.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value.seconds === "number") {
    const date = new Date(value.seconds * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === "number" || typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

export function formatListingPostedAt(value) {
  const date = toListingDate(value);

  if (!date) {
    return null;
  }

  return {
    date: date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: TANZANIA_TZ,
    }),
    time: date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: TANZANIA_TZ,
    }),
  };
}

export function getListingPosterName(house, fallback = "Owner") {
  const name = String(house?.ownerName || "").trim();
  return name || fallback;
}

export function getListingTimestamp(house) {
  return house?.createdAt || house?.postedAt || house?.timestamp || null;
}

export const LISTING_DATE_FILTERS = {
  ALL: "all",
  TODAY: "today",
  WEEK: "week",
  LAST_WEEK: "lastWeek",
  MONTH: "month",
  LAST_MONTH: "lastMonth",
  CUSTOM: "custom",
};

export const LISTING_SORT = {
  NEWEST: "newest",
  OLDEST: "oldest",
};

export function emptyHomeSearchFilters() {
  return {
    search: "",
    selectedType: "",
    selectedRegion: "",
    selectedDistrict: "",
    dateFilter: LISTING_DATE_FILTERS.ALL,
    customFrom: "",
    customTo: "",
    sortOrder: LISTING_SORT.NEWEST,
  };
}

export function getZonedYmd(date, timeZone = TANZANIA_TZ) {
  const value = toListingDate(date);
  if (!value) {
    return null;
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);

  const lookup = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  if (!lookup.year || !lookup.month || !lookup.day) {
    return null;
  }

  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
  };
}

function ymdKey({ year, month, day }) {
  return year * 10000 + month * 100 + day;
}

export function parseIsoDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) {
    return null;
  }

  const [year, month, day] = String(value).split("-").map(Number);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  return { year, month, day };
}

function addDays(parts, days) {
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
  utc.setUTCDate(utc.getUTCDate() + days);
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

function weekdayMondayZero(parts) {
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
  return (utc.getUTCDay() + 6) % 7;
}

function lastDayOfMonth(year, month) {
  const utc = new Date(Date.UTC(year, month, 0, 12));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

export function getListingPostedMs(house) {
  const date = toListingDate(getListingTimestamp(house));
  return date ? date.getTime() : 0;
}

export function sortListingsNewestFirst(houses) {
  return [...(houses || [])].sort(
    (left, right) => getListingPostedMs(right) - getListingPostedMs(left)
  );
}

export function sortListingsOldestFirst(houses) {
  return [...(houses || [])].sort(
    (left, right) => getListingPostedMs(left) - getListingPostedMs(right)
  );
}

export function sortListingsByCreatedAt(houses, sortOrder = LISTING_SORT.NEWEST) {
  return sortOrder === LISTING_SORT.OLDEST
    ? sortListingsOldestFirst(houses)
    : sortListingsNewestFirst(houses);
}

export function getListingDateFilterRange(
  filter,
  now = new Date(),
  customFrom = "",
  customTo = ""
) {
  if (!filter || filter === LISTING_DATE_FILTERS.ALL) {
    return null;
  }

  const today = getZonedYmd(now);
  if (!today) {
    return null;
  }

  if (filter === LISTING_DATE_FILTERS.TODAY) {
    return { from: today, to: today };
  }

  if (filter === LISTING_DATE_FILTERS.WEEK) {
    const from = addDays(today, -weekdayMondayZero(today));
    return { from, to: addDays(from, 6) };
  }

  if (filter === LISTING_DATE_FILTERS.LAST_WEEK) {
    const thisWeekStart = addDays(today, -weekdayMondayZero(today));
    return {
      from: addDays(thisWeekStart, -7),
      to: addDays(thisWeekStart, -1),
    };
  }

  if (filter === LISTING_DATE_FILTERS.MONTH) {
    return {
      from: { year: today.year, month: today.month, day: 1 },
      to: lastDayOfMonth(today.year, today.month),
    };
  }

  if (filter === LISTING_DATE_FILTERS.LAST_MONTH) {
    const previous =
      today.month === 1
        ? { year: today.year - 1, month: 12 }
        : { year: today.year, month: today.month - 1 };

    return {
      from: { year: previous.year, month: previous.month, day: 1 },
      to: lastDayOfMonth(previous.year, previous.month),
    };
  }

  if (filter === LISTING_DATE_FILTERS.CUSTOM) {
    const from = parseIsoDateInput(customFrom);
    const to = parseIsoDateInput(customTo);
    if (!from && !to) {
      return null;
    }

    if (from && to) {
      return ymdKey(from) <= ymdKey(to)
        ? { from, to }
        : { from: to, to: from };
    }

    return { from: from || null, to: to || null };
  }

  return null;
}

const TANZANIA_OFFSET_MS = 3 * 60 * 60 * 1000;

export function listingDateRangeToCreatedAtBounds(range) {
  if (!range?.from && !range?.to) {
    return null;
  }

  const toStartMs = (ymd) =>
    Date.UTC(ymd.year, ymd.month - 1, ymd.day, 0, 0, 0, 0) - TANZANIA_OFFSET_MS;
  const toEndMs = (ymd) =>
    Date.UTC(ymd.year, ymd.month - 1, ymd.day, 23, 59, 59, 999) -
    TANZANIA_OFFSET_MS;

  return {
    fromMs: range.from ? toStartMs(range.from) : null,
    toMs: range.to ? toEndMs(range.to) : null,
  };
}

export function formatHomeResultCount(count, t) {
  const total = Math.max(0, Number(count) || 0);
  if (total === 0) {
    return t("home.resultNone");
  }
  if (total === 1) {
    return t("home.resultOne");
  }
  return t("home.results", { count: total });
}

export function listingMatchesDateFilter(
  house,
  filter,
  customFrom = "",
  customTo = "",
  now = new Date()
) {
  const range = getListingDateFilterRange(filter, now, customFrom, customTo);
  if (!range) {
    return true;
  }

  const posted = getZonedYmd(getListingTimestamp(house));
  if (!posted) {
    return false;
  }

  const key = ymdKey(posted);
  if (range.from && key < ymdKey(range.from)) {
    return false;
  }
  if (range.to && key > ymdKey(range.to)) {
    return false;
  }
  return true;
}

export function filterAndSortListings({
  houses,
  search = "",
  selectedType = "",
  selectedRegion = "",
  selectedDistrict = "",
  dateFilter = LISTING_DATE_FILTERS.ALL,
  customFrom = "",
  customTo = "",
  now = new Date(),
  publicOnly = true,
  sortOrder = LISTING_SORT.NEWEST,
}) {
  const keyword = String(search || "").trim().toLowerCase();

  const filtered = (houses || []).filter((house) => {
    if (publicOnly && !isPubliclyVisibleListing(house)) {
      return false;
    }

    const matchesSearch =
      !keyword ||
      house.title?.toLowerCase().includes(keyword) ||
      house.description?.toLowerCase().includes(keyword) ||
      house.type?.toLowerCase().includes(keyword);

    const matchesType = selectedType === "" || house.type === selectedType;
    const matchesLocation = listingMatchesLocation(
      house,
      selectedRegion,
      selectedDistrict
    );
    const matchesDate = listingMatchesDateFilter(
      house,
      dateFilter,
      customFrom,
      customTo,
      now
    );

    return matchesSearch && matchesType && matchesLocation && matchesDate;
  });

  return sanitizePublicListings(sortListingsByCreatedAt(filtered, sortOrder));
}

const LOCATION_FIELDS = ["street", "ward", "district", "region"];

export function formatListingLocation(
  house,
  fallback = "Location not specified"
) {
  const parts = [];

  for (const field of LOCATION_FIELDS) {
    const value = String(house?.[field] || "").trim();

    if (value && !parts.includes(value)) {
      parts.push(value);
    }
  }

  return parts.length > 0 ? parts.join(", ") : fallback;
}
