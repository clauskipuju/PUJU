import { MODERATION_STATUSES, createModerationResult } from "./result.js";

export const SERVER_MODERATION_STATUSES = [
  MODERATION_STATUSES.APPROVED,
  MODERATION_STATUSES.REJECTED,
  MODERATION_STATUSES.FLAGGED,
  MODERATION_STATUSES.PENDING,
];

export const CLIENT_WRITABLE_STATUSES = [
  MODERATION_STATUSES.PENDING,
  MODERATION_STATUSES.REJECTED,
  MODERATION_STATUSES.FLAGGED,
];

function failSafe(reason = "malformed_moderation_response") {
  return {
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    categories: [],
    reason,
    imageResults: [],
    textResults: [],
    trusted: false,
  };
}

export function isPublicHttpEndpoint(value) {
  const url = String(value || "").trim();
  if (!url) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function looksLikeSecretEndpoint(value) {
  const url = String(value || "");
  return /api[_-]?key|secret|private|ya29\.|AIza|BEGIN [A-Z ]*PRIVATE KEY/i.test(
    url
  );
}

export function buildModerationRequest({
  propertyId = "",
  title = "",
  description = "",
  type = "",
  location = "",
  images = [],
} = {}) {
  return {
    propertyId: String(propertyId || ""),
    title: String(title || ""),
    description: String(description || ""),
    type: String(type || ""),
    location: String(location || ""),
    images: (images || []).map((image) => {
      if (typeof image === "string") {
        return image;
      }
      return String(image?.url || image?.src || image?.name || "");
    }),
  };
}

function sanitizeResultList(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      category: String(item.category || ""),
      status: SERVER_MODERATION_STATUSES.includes(item.status)
        ? item.status
        : MODERATION_STATUSES.PENDING,
      reason: String(item.reason || ""),
    }))
    .slice(0, 50);
}

function sanitizeCategories(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return [...new Set(value.map((item) => String(item || "").trim()).filter(Boolean))].slice(
    0,
    30
  );
}

export function sanitizeServerModerationResponse(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return failSafe();
  }

  if (!SERVER_MODERATION_STATUSES.includes(payload.status)) {
    return failSafe();
  }

  const categories = sanitizeCategories(payload.categories);
  const reason = String(payload.reason || "").slice(0, 500);
  const imageResults = sanitizeResultList(payload.imageResults);
  const textResults = sanitizeResultList(payload.textResults);

  if (payload.status === MODERATION_STATUSES.REJECTED) {
    return {
      allowed: false,
      status: MODERATION_STATUSES.REJECTED,
      categories,
      reason: reason || "rejected",
      imageResults,
      textResults,
      trusted: false,
    };
  }

  if (payload.status === MODERATION_STATUSES.FLAGGED) {
    return {
      allowed: true,
      status: MODERATION_STATUSES.FLAGGED,
      categories,
      reason: reason || "flagged",
      imageResults,
      textResults,
      trusted: false,
    };
  }

  if (payload.status === MODERATION_STATUSES.APPROVED && payload.allowed === true) {
    return {
      allowed: true,
      status: MODERATION_STATUSES.APPROVED,
      categories,
      reason,
      imageResults,
      textResults,
      trusted: false,
    };
  }

  return {
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    categories,
    reason: reason || "awaiting_moderation",
    imageResults,
    textResults,
    trusted: false,
  };
}

export function toClientWritableModeration(sanitized) {
  const result = sanitized || failSafe();

  if (result.status === MODERATION_STATUSES.REJECTED) {
    return createModerationResult({
      allowed: false,
      status: MODERATION_STATUSES.REJECTED,
      categories: result.categories,
      reason: result.reason || "rejected",
    });
  }

  if (result.status === MODERATION_STATUSES.FLAGGED) {
    return createModerationResult({
      allowed: true,
      status: MODERATION_STATUSES.FLAGGED,
      categories: result.categories,
      reason: result.reason || "flagged",
    });
  }

  return createModerationResult({
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    categories: result.categories,
    reason:
      result.status === MODERATION_STATUSES.APPROVED
        ? "awaiting_admin_approval"
        : result.reason || "awaiting_moderation",
  });
}

export function ownerCanWriteModerationStatus(status) {
  return CLIENT_WRITABLE_STATUSES.includes(status);
}
