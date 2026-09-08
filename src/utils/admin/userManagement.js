import { getListingModerationStatus } from "../moderation/listingModeration.js";
import { MODERATION_STATUSES } from "../moderation/result.js";
import { isFirebaseEmailVerified } from "../emailVerification.js";

export const ADMIN_USERS_PAGE_SIZE = 20;

export const USER_ROLE_FILTERS = {
  all: "all",
  tenant: "Mpangaji",
  owner: "Mmiliki wa Nyumba",
  agent: "Dalali",
  suspended: "suspended",
};

export function getUserDisplayLocation(user) {
  const region = String(user?.region || user?.location || "").trim();
  return region || "";
}

export function formatUserLocation(user, missingLabel = "Location not provided") {
  return getUserDisplayLocation(user) || missingLabel;
}

export function matchesUserSearch(user, search = "") {
  const query = String(search || "").trim().toLowerCase();
  if (!query) {
    return true;
  }

  return [user?.fullName, user?.email, user?.phone]
    .map((value) => String(value || "").toLowerCase())
    .some((value) => value.includes(query));
}

export function getUserSearchStrategy(search = "") {
  const query = String(search || "").trim();
  if (!query) {
    return { type: "page" };
  }
  if (query.includes("@")) {
    return { type: "email", value: query };
  }
  if (/^[+\d\s]{7,}$/.test(query)) {
    return { type: "phone", value: query.replace(/\s/g, "") };
  }
  return { type: "name", value: query.toLowerCase() };
}

export function countPropertiesByOwner(houses, ownerId) {
  return (houses || []).filter(
    (house) => String(house?.ownerId || "") === String(ownerId || "")
  ).length;
}

export function summarizeOwnerProperties(houses = [], ownerId) {
  const owned = (houses || []).filter(
    (house) => String(house?.ownerId || "") === String(ownerId || "")
  );

  const counts = {
    total: owned.length,
    approved: 0,
    pending: 0,
    rejected: 0,
    flagged: 0,
  };

  for (const house of owned) {
    const status = getListingModerationStatus(house);
    if (status === MODERATION_STATUSES.PENDING) {
      counts.pending += 1;
    } else if (status === MODERATION_STATUSES.REJECTED) {
      counts.rejected += 1;
    } else if (status === MODERATION_STATUSES.FLAGGED) {
      counts.flagged += 1;
    } else {
      counts.approved += 1;
    }
  }

  return counts;
}

export function canListAllUsers({ isAdmin = false } = {}) {
  return Boolean(isAdmin);
}

export function canReadUserPrivateProfile({
  isAdmin = false,
  viewerId = "",
  targetId = "",
} = {}) {
  if (isAdmin) {
    return true;
  }
  return Boolean(viewerId && targetId && viewerId === targetId);
}

export function publicUserFields(user = {}) {
  return {
    uid: user.uid || "",
    fullName: user.fullName || "",
    role: user.role || "",
    photo: user.photo || "",
  };
}

export function resolveAdminRouteAccess({
  loading = false,
  user = null,
  isAdmin = false,
} = {}) {
  if (loading) {
    return { status: "loading" };
  }
  if (!user) {
    return { status: "unauthenticated" };
  }
  if (!isFirebaseEmailVerified(user)) {
    return { status: "unverified" };
  }
  if (!isAdmin) {
    return { status: "denied" };
  }
  return { status: "allow" };
}
