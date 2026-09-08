export function buildModerationReviewRecord({
  propertyId,
  propertyOwnerId,
  status,
  categories = [],
  reason = "",
  createdAt = new Date(),
  reviewedAt = null,
  reviewedBy = null,
  adminUid = "",
  previousStatus = "",
  newStatus = "",
  decision = "",
  adminNote = "",
} = {}) {
  const nextStatus = String(newStatus || status || "pending");

  return {
    propertyId: String(propertyId || ""),
    propertyOwnerId: String(propertyOwnerId || ""),
    status: nextStatus,
    categories: [...categories],
    reason: String(reason || ""),
    createdAt,
    reviewedAt: reviewedAt || createdAt,
    reviewedBy: reviewedBy || adminUid || null,
    adminUid: String(adminUid || reviewedBy || ""),
    previousStatus: String(previousStatus || ""),
    newStatus: nextStatus,
    decision: String(decision || nextStatus),
    adminNote: String(adminNote || ""),
  };
}

export function canClientWriteModerationReview({ isAdmin = false } = {}) {
  return Boolean(isAdmin);
}

export function canClientReadModerationReview({ isAdmin = false } = {}) {
  return Boolean(isAdmin);
}

export function sortModerationHistory(reviews = []) {
  return [...reviews].sort((a, b) => {
    const aTime = a?.createdAt?.toDate
      ? a.createdAt.toDate().getTime()
      : new Date(a?.createdAt || 0).getTime();
    const bTime = b?.createdAt?.toDate
      ? b.createdAt.toDate().getTime()
      : new Date(b?.createdAt || 0).getTime();
    return bTime - aTime;
  });
}
