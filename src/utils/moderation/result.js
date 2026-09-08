export const MODERATION_STATUSES = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  FLAGGED: "flagged",
  REMOVED: "removed",
};

export const TEXT_MODERATION_CATEGORIES = {
  SEXUAL: "sexual",
  POLITICAL: "political",
  HATE: "hate",
  VIOLENCE: "violence",
  DRUGS: "drugs",
  WEAPONS: "weapons",
  GAMBLING: "gambling",
  SCAM: "scam",
  SPAM: "spam",
  UNRELATED_ADS: "unrelated_ads",
  NON_PROPERTY: "non_property",
};

export const IMAGE_SAFESEARCH_CATEGORIES = [
  "adult",
  "racy",
  "violence",
  "medical",
  "spoof",
];

export function createModerationResult({
  allowed,
  status,
  categories = [],
  reason = "",
} = {}) {
  return {
    allowed: Boolean(allowed),
    status: status || (allowed ? MODERATION_STATUSES.PENDING : MODERATION_STATUSES.REJECTED),
    categories: [...new Set(categories.filter(Boolean))],
    reason: String(reason || ""),
  };
}

export function isModerationStatus(value) {
  return Object.values(MODERATION_STATUSES).includes(value);
}
