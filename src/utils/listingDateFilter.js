import { getListingTimestamp, toListingDate } from "./listingDisplay.js";

export const TANZANIA_TZ = "Africa/Dar_es_Salaam";

export const LISTING_DATE_FILTERS = {
  ALL: "all",
  TODAY: "today",
  WEEK: "week",
  MONTH: "month",
  LAST_MONTH: "lastMonth",
  CUSTOM: "custom",
};

export function getZonedYmd(date, timeZone = TANZANIA_TZ) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const lookup = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      lookup[part.type] = Number(part.value);
    }
  }

  return {
    year: lookup.year,
    month: lookup.month,
    day: lookup.day,
  };
}

function ymdKey({ year, month, day }) {
  return year * 10000 + month * 100 + day;
}

function utcNoonFromYmd({ year, month, day }) {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

function addDaysYmd(ymd, days) {
  const next = utcNoonFromYmd(ymd);
  next.setUTCDate(next.getUTCDate() + days);
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

function mondayOfWeek(ymd) {
  const weekday = utcNoonFromYmd(ymd).getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  return addDaysYmd(ymd, -mondayOffset);
}

function parseInputYmd(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  return { year, month, day };
}

export function compareListingsNewestFirst(a, b) {
  const timeA = toListingDate(getListingTimestamp(a))?.getTime() || 0;
  const timeB = toListingDate(getListingTimestamp(b))?.getTime() || 0;
  return timeB - timeA;
}

export function sortListingsNewestFirst(listings) {
  return [...(listings || [])].sort(compareListingsNewestFirst);
}

export function listingMatchesDateFilter(
  house,
  filter = LISTING_DATE_FILTERS.ALL,
  {
    now = new Date(),
    timeZone = TANZANIA_TZ,
    from = "",
    to = "",
  } = {}
) {
  if (!filter || filter === LISTING_DATE_FILTERS.ALL) {
    return true;
  }

  const posted = toListingDate(getListingTimestamp(house));
  if (!posted) {
    return false;
  }

  const postedYmd = getZonedYmd(posted, timeZone);
  const postedKey = ymdKey(postedYmd);
  const today = getZonedYmd(now, timeZone);

  if (filter === LISTING_DATE_FILTERS.TODAY) {
    return postedKey === ymdKey(today);
  }

  if (filter === LISTING_DATE_FILTERS.WEEK) {
    const weekStart = mondayOfWeek(today);
    const weekEnd = addDaysYmd(weekStart, 6);
    return postedKey >= ymdKey(weekStart) && postedKey <= ymdKey(weekEnd);
  }

  if (filter === LISTING_DATE_FILTERS.MONTH) {
    return postedYmd.year === today.year && postedYmd.month === today.month;
  }

  if (filter === LISTING_DATE_FILTERS.LAST_MONTH) {
    const lastMonth =
      today.month === 1
        ? { year: today.year - 1, month: 12 }
        : { year: today.year, month: today.month - 1 };
    return (
      postedYmd.year === lastMonth.year && postedYmd.month === lastMonth.month
    );
  }

  if (filter === LISTING_DATE_FILTERS.CUSTOM) {
    const fromYmd = parseInputYmd(from);
    const toYmd = parseInputYmd(to);

    if (!fromYmd && !toYmd) {
      return true;
    }

    if (fromYmd && postedKey < ymdKey(fromYmd)) {
      return false;
    }

    if (toYmd && postedKey > ymdKey(toYmd)) {
      return false;
    }

    return true;
  }

  return true;
}
