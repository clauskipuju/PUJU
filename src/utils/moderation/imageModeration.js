import {
  IMAGE_SAFESEARCH_CATEGORIES,
  MODERATION_STATUSES,
  createModerationResult,
} from "./result.js";
import {
  buildModerationRequest,
  isPublicHttpEndpoint,
  looksLikeSecretEndpoint,
  sanitizeServerModerationResponse,
  toClientWritableModeration,
} from "./serverContract.js";

function readModerationEndpoint() {
  try {
    return String(import.meta.env?.VITE_MODERATION_ENDPOINT || "").trim();
  } catch {
    return "";
  }
}

export function getImageModerationConfig() {
  const endpoint = readModerationEndpoint();
  const usable =
    Boolean(endpoint) &&
    isPublicHttpEndpoint(endpoint) &&
    !looksLikeSecretEndpoint(endpoint);

  return {
    provider: "google-cloud-vision-safesearch",
    categories: IMAGE_SAFESEARCH_CATEGORIES,
    endpoint: usable ? endpoint : "",
    configured: usable,
  };
}

export function isImageModerationConfigured(config = getImageModerationConfig()) {
  return Boolean(config?.configured && config?.endpoint);
}

function unavailableResult() {
  return createModerationResult({
    allowed: true,
    status: MODERATION_STATUSES.PENDING,
    categories: [],
    reason: "image_moderation_unavailable",
  });
}

function listingLocationText(listing = {}) {
  return [listing.street, listing.ward, listing.district, listing.region, listing.landmarks]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(", ");
}

export async function requestServerModeration(
  listing = {},
  images = [],
  { config = getImageModerationConfig(), fetchImpl } = {}
) {
  if (!isImageModerationConfigured(config) || typeof fetchImpl !== "function") {
    return unavailableResult();
  }

  try {
    const response = await fetchImpl(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        buildModerationRequest({
          propertyId: listing.id || listing.propertyId || "",
          title: listing.title,
          description: listing.description,
          type: listing.type,
          location: listingLocationText(listing) || listing.location || "",
          images,
        })
      ),
    });

    if (!response?.ok) {
      return unavailableResult();
    }

    const payload = await response.json();
    return toClientWritableModeration(sanitizeServerModerationResponse(payload));
  } catch {
    return unavailableResult();
  }
}

/**
 * Provider-independent image/listing moderation call.
 * Vision credentials never belong in the frontend. A missing or invalid
 * endpoint fails closed to pending instead of approved.
 */
export async function moderateListingImages(
  images = [],
  options = {}
) {
  return requestServerModeration({}, images, options);
}
