export const LIKELIHOOD_RANK = {
  UNKNOWN: 0,
  VERY_UNLIKELY: 1,
  UNLIKELY: 2,
  POSSIBLE: 3,
  LIKELY: 4,
  VERY_LIKELY: 5,
};

export const SAFESEARCH_THRESHOLDS = {
  adultReject: LIKELIHOOD_RANK.LIKELY,
  violenceReject: LIKELIHOOD_RANK.LIKELY,
  racyReject: LIKELIHOOD_RANK.VERY_LIKELY,
  racyFlag: LIKELIHOOD_RANK.LIKELY,
  spoofFlag: LIKELIHOOD_RANK.VERY_LIKELY,
  medicalFlag: LIKELIHOOD_RANK.VERY_LIKELY,
};

function rank(value) {
  if (typeof value === "number") {
    return value;
  }

  return LIKELIHOOD_RANK[String(value || "UNKNOWN").toUpperCase()] || 0;
}

export function evaluateSafeSearchAnnotation(annotation = {}) {
  const adult = rank(annotation.adult);
  const racy = rank(annotation.racy);
  const violence = rank(annotation.violence);
  const medical = rank(annotation.medical);
  const spoof = rank(annotation.spoof);

  const categories = [];
  let status = "approved";
  const reasons = [];

  if (adult >= SAFESEARCH_THRESHOLDS.adultReject) {
    categories.push("adult");
    status = "rejected";
    reasons.push("adult");
  }

  if (violence >= SAFESEARCH_THRESHOLDS.violenceReject) {
    categories.push("violence");
    status = "rejected";
    reasons.push("violence");
  }

  if (racy >= SAFESEARCH_THRESHOLDS.racyReject) {
    categories.push("racy");
    status = "rejected";
    reasons.push("racy");
  } else if (racy >= SAFESEARCH_THRESHOLDS.racyFlag && status !== "rejected") {
    categories.push("racy");
    status = "flagged";
    reasons.push("racy");
  }

  if (spoof >= SAFESEARCH_THRESHOLDS.spoofFlag && status !== "rejected") {
    categories.push("spoof");
    if (status !== "flagged") {
      status = "flagged";
    }
    reasons.push("spoof");
  }

  if (medical >= SAFESEARCH_THRESHOLDS.medicalFlag && status !== "rejected") {
    categories.push("medical");
    if (status !== "flagged") {
      status = "flagged";
    }
    reasons.push("medical");
  }

  return {
    allowed: status !== "rejected",
    status,
    categories: [...new Set(categories)],
    reason: reasons.join(",") || "",
    scores: { adult, racy, violence, medical, spoof },
  };
}

export function evaluateSafeSearchAnnotations(annotations = []) {
  if (!annotations.length) {
    return {
      allowed: true,
      status: "pending",
      categories: [],
      reason: "image_moderation_unavailable",
      imageResults: [],
    };
  }

  const imageResults = annotations.map((annotation, index) => ({
    index,
    ...evaluateSafeSearchAnnotation(annotation),
  }));

  if (imageResults.some((result) => result.status === "rejected")) {
    return {
      allowed: false,
      status: "rejected",
      categories: [...new Set(imageResults.flatMap((result) => result.categories))],
      reason: "image_rejected",
      imageResults,
    };
  }

  if (imageResults.some((result) => result.status === "flagged")) {
    return {
      allowed: true,
      status: "flagged",
      categories: [...new Set(imageResults.flatMap((result) => result.categories))],
      reason: "image_flagged",
      imageResults,
    };
  }

  return {
    allowed: true,
    status: "approved",
    categories: [],
    reason: "",
    imageResults,
  };
}
