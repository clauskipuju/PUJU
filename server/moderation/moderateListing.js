import { moderateListingText } from "../../src/utils/moderation/textModeration.js";
import { formatListingLocation } from "../../src/utils/listingDisplay.js";
import { evaluateSafeSearchAnnotations } from "./safeSearch.js";

function listingFromRequest(body = {}) {
  return {
    title: body.title,
    description: body.description,
    type: body.type,
    street: body.location,
    landmarks: "",
  };
}

export function moderateListingServerSide(body = {}, { imageAnnotations } = {}) {
  const textResult = moderateListingText(listingFromRequest(body));
  const imageResult = imageAnnotations
    ? evaluateSafeSearchAnnotations(imageAnnotations)
    : {
        allowed: true,
        status: "pending",
        categories: [],
        reason: "image_moderation_unavailable",
        imageResults: [],
      };

  const textResults = textResult.categories.map((category) => ({
    category,
    status: textResult.status,
    reason: textResult.reason,
  }));

  if (!textResult.allowed || textResult.status === "rejected") {
    return {
      status: "rejected",
      allowed: false,
      categories: textResult.categories,
      reason: textResult.reason || "text_rejected",
      imageResults: imageResult.imageResults || [],
      textResults,
    };
  }

  if (!imageResult.allowed || imageResult.status === "rejected") {
    return {
      status: "rejected",
      allowed: false,
      categories: [...textResult.categories, ...imageResult.categories],
      reason: imageResult.reason || "image_rejected",
      imageResults: imageResult.imageResults || [],
      textResults,
    };
  }

  if (imageResult.status === "flagged") {
    return {
      status: "flagged",
      allowed: true,
      categories: [...textResult.categories, ...imageResult.categories],
      reason: imageResult.reason || "flagged",
      imageResults: imageResult.imageResults || [],
      textResults,
    };
  }

  if (imageResult.status === "pending") {
    return {
      status: "pending",
      allowed: true,
      categories: [],
      reason: imageResult.reason || "awaiting_moderation",
      imageResults: imageResult.imageResults || [],
      textResults,
    };
  }

  return {
    status: "approved",
    allowed: true,
    categories: [],
    reason: "",
    imageResults: imageResult.imageResults || [],
    textResults,
    locationChecked: formatListingLocation(
      { street: body.location },
      body.location || ""
    ),
  };
}

export function createModerationHandler({ visionClient } = {}) {
  return async function handleModerationRequest(body) {
    let imageAnnotations;

    if (visionClient && typeof visionClient.annotate === "function") {
      imageAnnotations = await visionClient.annotate(body?.images || []);
    }

    return moderateListingServerSide(body, { imageAnnotations });
  };
}
