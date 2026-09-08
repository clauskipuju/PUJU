import { formatListingPostedAt, listingMatchesDateFilter, LISTING_DATE_FILTERS, LISTING_SORT, toListingDate } from "./listingDisplay";
import { listingMatchesLocation } from "../data/tanzaniaLocations.js";

function text(value) {
  return String(value || "").trim();
}

export function getRequestRequirements(request) {
  return text(request?.requirements || request?.description);
}

export function formatRequestLocation(request, fallback = "") {
  const parts = [
    request?.street,
    request?.ward,
    request?.district,
    request?.region,
  ]
    .map((part) => text(part))
    .filter(Boolean);

  if (parts.length > 0) {
    return parts.join(", ");
  }

  return text(request?.location) || fallback;
}

export function formatRequestCompactLocation(request, fallback = "") {
  const area = text(request?.ward || request?.street || request?.district);
  const region = text(request?.region);
  const compact = [area, region].filter(Boolean).join(", ");

  if (compact) {
    return compact;
  }

  return formatRequestLocation(request, fallback);
}

export function formatRequestSubmittedAt(createdAt) {
  const posted = formatListingPostedAt(createdAt);
  if (!posted) {
    return "";
  }

  return `${posted.date} • ${posted.time}`;
}

export function requestSearchHaystack(request) {
  return [
    request?.propertyType,
    formatRequestLocation(request),
    request?.location,
    request?.street,
    request?.ward,
    request?.district,
    request?.region,
    getRequestRequirements(request),
    request?.description,
    request?.requirements,
  ]
    .map((part) => text(part).toLowerCase())
    .join(" ");
}

export function omitTenantContactFromRequest(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return data;
  }

  const { tenantEmail, tenantPhone, ...rest } = data;
  return rest;
}

export function filterRequestsBySearch(requests, query) {
  const needle = text(query).toLowerCase();
  if (!needle) {
    return requests || [];
  }

  return (requests || []).filter((request) =>
    requestSearchHaystack(request).includes(needle)
  );
}

export const REQUEST_DATE_FILTERS = LISTING_DATE_FILTERS;
export const REQUEST_SORT = LISTING_SORT;

export function emptyRequestInboxFilters() {
  return {
    query: "",
    region: "",
    district: "",
    dateFilter: REQUEST_DATE_FILTERS.ALL,
    customFrom: "",
    customTo: "",
    sortOrder: REQUEST_SORT.NEWEST,
  };
}

export function requestMatchesInboxFilters(
  request,
  filters = emptyRequestInboxFilters(),
  now = new Date()
) {
  const query = text(filters.query);
  if (query && !requestSearchHaystack(request).includes(query.toLowerCase())) {
    return false;
  }

  if (!listingMatchesLocation(request, filters.region, filters.district)) {
    return false;
  }

  return listingMatchesDateFilter(
    request,
    filters.dateFilter || REQUEST_DATE_FILTERS.ALL,
    filters.customFrom || "",
    filters.customTo || "",
    now
  );
}

export function filterAndSortInboxRequests(
  requests,
  filters = emptyRequestInboxFilters(),
  now = new Date()
) {
  const matched = (requests || []).filter((request) =>
    requestMatchesInboxFilters(request, filters, now)
  );

  const sortOrder = filters.sortOrder || REQUEST_SORT.NEWEST;
  return [...matched].sort((a, b) => {
    const timeA = toListingDate(a?.createdAt)?.getTime() || 0;
    const timeB = toListingDate(b?.createdAt)?.getTime() || 0;
    return sortOrder === REQUEST_SORT.OLDEST ? timeA - timeB : timeB - timeA;
  });
}

export function formatRequestResultCount(count, t) {
  const total = Math.max(0, Number(count) || 0);
  if (total === 0) {
    return t("ownerRequests.resultNone");
  }
  if (total === 1) {
    return t("ownerRequests.resultOne");
  }
  return t("ownerRequests.results", { count: total });
}
