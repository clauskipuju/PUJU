export const ADMIN_CLAIM = "admin";

export function hasAdminClaim(tokenResult) {
  return tokenResult?.claims?.[ADMIN_CLAIM] === true;
}

export function isAdminUser(user) {
  if (!user) {
    return false;
  }

  if (user.role === "admin" || user.isAdmin === true || user.admin === true) {
    if (!user.claims && !user.tokenResult) {
      return false;
    }
  }

  if (user.claims?.[ADMIN_CLAIM] === true) {
    return true;
  }

  return hasAdminClaim(user.tokenResult);
}

export async function resolveAdminClaim(user, { forceRefresh = false } = {}) {
  if (!user?.getIdTokenResult) {
    return { isAdmin: false, tokenResult: null };
  }

  if (forceRefresh && typeof user.getIdToken === "function") {
    await user.getIdToken(true);
  }

  const tokenResult = await user.getIdTokenResult();
  return {
    isAdmin: hasAdminClaim(tokenResult),
    tokenResult,
  };
}

export function isAuthorizedAdmin({ tokenResult, userDoc } = {}) {
  if (userDoc?.role === "admin" || userDoc?.isAdmin === true) {
    if (!hasAdminClaim(tokenResult)) {
      return false;
    }
  }

  return hasAdminClaim(tokenResult);
}

export function authorizeAdminListingAction({
  action,
  tokenResult,
  actorId = "",
  ownerId = "",
} = {}) {
  if (!isAuthorizedAdmin({ tokenResult })) {
    return {
      ok: false,
      reason: "not_admin",
    };
  }

  if (actorId && ownerId && actorId === ownerId) {
    return {
      ok: false,
      reason: "owner_self_approval",
    };
  }

  if (!["approve", "reject", "flag", "remove"].includes(action)) {
    return {
      ok: false,
      reason: "unknown_action",
    };
  }

  return {
    ok: true,
    reason: null,
  };
}

export function canClientListAllReports({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function canClientReadModerationReviews({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function canClientModifyModerationReview({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function canClientUpdateReportStatus({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function canClientDeleteReports({ tokenResult } = {}) {
  return false;
}
