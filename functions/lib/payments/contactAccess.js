import { CONTACT_ACCESS_TYPE } from "./constants.js";
import { isListingPublisherRole } from "../policy.js";
import { isSubscriptionCurrentlyActive } from "./subscription.js";

export { isListingPublisherRole };

export function buildContactAccessEntitlement({
  userId = "",
  listingId = "",
  subscription = null,
  nowMs = Date.now(),
} = {}) {
  return {
    userId: String(userId || "").trim(),
    listingId: String(listingId || "").trim(),
    accessType: CONTACT_ACCESS_TYPE,
    paymentId: String(subscription?.paymentId || "").trim(),
    status: String(subscription?.status || "").trim(),
    activatedAt: subscription?.startedAt || null,
    expiresAt: subscription?.expiresAt || null,
    active: isPaidContactEntitlementValid(subscription, nowMs),
  };
}

export function isPaidContactEntitlementValid(subscription, nowMs) {
  if (!isSubscriptionCurrentlyActive(subscription, nowMs)) {
    return false;
  }
  return String(subscription?.paymentId || "").trim().length > 0;
}

function claimedValue(clientInput, key) {
  if (!clientInput || typeof clientInput !== "object") {
    return "";
  }
  return String(clientInput[key] || "").trim();
}

export function evaluateProtectedContactAccess({
  caller = null,
  house = null,
  listingId = "",
  clientInput = {},
  nowMs = Date.now(),
} = {}) {
  const uid = String(caller?.uid || "").trim();
  const resolvedListingId = String(listingId || house?.id || "").trim();
  const requestedListingId = claimedValue(clientInput, "listingId");
  const claimedUserId = claimedValue(clientInput, "userId");
  const claimedOwnerId = claimedValue(clientInput, "ownerId");
  const ownerId = String(house?.ownerId || "").trim();

  if (!uid) {
    return {
      allowed: false,
      reason: "unauthenticated",
      entitlement: buildContactAccessEntitlement({
        userId: "",
        listingId: resolvedListingId,
        subscription: null,
        nowMs,
      }),
    };
  }

  if (requestedListingId && requestedListingId !== resolvedListingId) {
    return {
      allowed: false,
      reason: "listing_mismatch",
      entitlement: buildContactAccessEntitlement({
        userId: uid,
        listingId: resolvedListingId,
        subscription: caller?.subscription,
        nowMs,
      }),
    };
  }

  if (claimedUserId && claimedUserId !== uid) {
    return {
      allowed: false,
      reason: "user_mismatch",
      entitlement: buildContactAccessEntitlement({
        userId: uid,
        listingId: resolvedListingId,
        subscription: caller?.subscription,
        nowMs,
      }),
    };
  }

  if (claimedOwnerId && ownerId && claimedOwnerId !== ownerId) {
    return {
      allowed: false,
      reason: "owner_mismatch",
      entitlement: buildContactAccessEntitlement({
        userId: uid,
        listingId: resolvedListingId,
        subscription: caller?.subscription,
        nowMs,
      }),
    };
  }

  if (caller?.isAdmin === true) {
    return {
      allowed: true,
      reason: "admin",
      entitlement: buildContactAccessEntitlement({
        userId: uid,
        listingId: resolvedListingId,
        subscription: caller?.subscription,
        nowMs,
      }),
    };
  }

  if (uid && ownerId && uid === ownerId) {
    return {
      allowed: true,
      reason: "listing_owner",
      entitlement: buildContactAccessEntitlement({
        userId: uid,
        listingId: resolvedListingId,
        subscription: caller?.subscription,
        nowMs,
      }),
    };
  }

  const entitlement = buildContactAccessEntitlement({
    userId: uid,
    listingId: resolvedListingId,
    subscription: caller?.subscription,
    nowMs,
  });

  if (entitlement.active) {
    return {
      allowed: true,
      reason: "entitlement",
      entitlement,
    };
  }

  return {
    allowed: false,
    reason: entitlement.status ? "invalid_entitlement" : "no_entitlement",
    entitlement,
  };
}

export function publisherRequiresPaidContactAccess(role, isListingOwner) {
  return isListingPublisherRole(role) && !isListingOwner;
}
