import { isLegacyUnmoderatedListing } from "./legacyHouses.js";

export const ADMIN_QUEUE_TABS = [
  "all",
  "pending",
  "flagged",
  "reported",
  "rejected",
  "approved",
];

export function getListingReportCount(propertyId, reports = []) {
  return reports.filter(
    (report) => String(report.propertyId || "") === String(propertyId || "")
  ).length;
}

export function buildAdminQueueItem(listing, reports = [], owner = {}) {
  return {
    id: listing?.id,
    image: listing?.images?.[0] || "",
    images: listing?.images || [],
    title: listing?.title || "",
    owner: owner?.fullName || listing?.ownerName || listing?.ownerId || "",
    ownerId: listing?.ownerId || "",
    ownerRole: owner?.role || listing?.ownerRole || "",
    ownerPhone: owner?.phone || listing?.phone || "",
    type: listing?.type || "",
    price: listing?.price || 0,
    location: [listing?.street, listing?.ward, listing?.district, listing?.region]
      .filter(Boolean)
      .join(", "),
    submittedAt: listing?.createdAt || listing?.moderatedAt || null,
    createdAt: listing?.createdAt || null,
    moderationStatus: isLegacyUnmoderatedListing(listing)
      ? "legacy"
      : listing?.moderationStatus || "approved",
    reason: listing?.moderationReason || "",
    categories: listing?.moderationCategories || [],
    reportsCount: getListingReportCount(listing?.id, reports),
    listing,
  };
}

export function filterAdminQueue(listings = [], reports = [], tab = "all") {
  const items = listings.map((listing) => buildAdminQueueItem(listing, reports));

  if (tab === "pending") {
    return items.filter((item) => item.moderationStatus === "pending");
  }
  if (tab === "flagged") {
    return items.filter((item) => item.moderationStatus === "flagged");
  }
  if (tab === "rejected") {
    return items.filter((item) => item.moderationStatus === "rejected");
  }
  if (tab === "approved") {
    return items.filter((item) => item.moderationStatus === "approved");
  }
  if (tab === "reported") {
    return items.filter((item) => item.reportsCount > 0);
  }
  return items;
}
