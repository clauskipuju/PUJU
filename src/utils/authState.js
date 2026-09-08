/**
 * Auth bootstrap helpers. Admin access comes from the ID token claim,
 * not from Firestore users/{uid}.role.
 */

export function resolveAuthLoading({
  authReady = false,
  user = null,
  profileReady = false,
  claimsReady = false,
} = {}) {
  if (!authReady) {
    return true;
  }

  if (!user) {
    return false;
  }

  return !profileReady || !claimsReady;
}

export function isSignedInAuthState({ authReady = false, user = null } = {}) {
  return Boolean(authReady && user);
}

export function shouldSignOutOnProfileLoadFailure() {
  return false;
}

export function nextAdminFlagAfterClaimError({
  previousIsAdmin = false,
  sameUser = false,
} = {}) {
  return sameUser ? previousIsAdmin : false;
}

export function shouldForceRefreshIdToken(previousUid, currentUid) {
  return Boolean(currentUid) && previousUid !== currentUid;
}

export function getRoleDashboardPath(role) {
  if (role === "Mmiliki wa Nyumba") {
    return "/owner-dashboard";
  }

  if (role === "Dalali") {
    return "/agent-dashboard";
  }

  return "/tenant-dashboard";
}

export function getPrimaryDashboardPath({
  role,
  isAdmin,
  emailVerified = true,
} = {}) {
  if (emailVerified === false) {
    return "/verify-email";
  }

  if (isAdmin) {
    return "/admin";
  }

  return getRoleDashboardPath(role);
}
