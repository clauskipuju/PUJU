import { describe, expect, it } from "vitest";
import {
  evaluateSafeSearchAnnotation,
  evaluateSafeSearchAnnotations,
} from "./safeSearch.js";
import { moderateListingServerSide } from "./moderateListing.js";

describe("Vision SafeSearch thresholds", () => {
  it("rejects clearly adult images", () => {
    const result = evaluateSafeSearchAnnotation({
      adult: "VERY_LIKELY",
      racy: "UNLIKELY",
      violence: "VERY_UNLIKELY",
      medical: "VERY_UNLIKELY",
      spoof: "VERY_UNLIKELY",
    });

    expect(result.status).toBe("rejected");
    expect(result.categories).toContain("adult");
  });

  it("rejects clearly violent images", () => {
    const result = evaluateSafeSearchAnnotation({
      adult: "VERY_UNLIKELY",
      racy: "VERY_UNLIKELY",
      violence: "LIKELY",
      medical: "VERY_UNLIKELY",
      spoof: "VERY_UNLIKELY",
    });

    expect(result.status).toBe("rejected");
    expect(result.categories).toContain("violence");
  });

  it("allows normal property images including bathrooms and people", () => {
    const result = evaluateSafeSearchAnnotation({
      adult: "VERY_UNLIKELY",
      racy: "UNLIKELY",
      violence: "VERY_UNLIKELY",
      medical: "POSSIBLE",
      spoof: "UNLIKELY",
    });

    expect(result.allowed).toBe(true);
    expect(result.status).toBe("approved");
  });

  it("returns pending when no SafeSearch annotations exist", () => {
    expect(evaluateSafeSearchAnnotations([]).status).toBe("pending");
  });
});

describe("server-side listing moderation", () => {
  it("allows legitimate government-office landmark wording", () => {
    const result = moderateListingServerSide({
      title: "Apartment in Dodoma",
      type: "Apartment",
      description: "Two bedroom apartment near government offices",
      location: "Dodoma",
    });

    expect(result.status).toBe("pending");
    expect(result.allowed).toBe(true);
  });

  it("rejects political propaganda", () => {
    const result = moderateListingServerSide({
      title: "Campaign house",
      type: "Apartment",
      description: "Vote for our candidate. Piga kura. Party propaganda here.",
      location: "Dodoma",
    });

    expect(result.status).toBe("rejected");
    expect(result.categories).toContain("political");
  });
});
