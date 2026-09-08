import { describe, expect, it } from "vitest";
import {
  MODERATION_STATUSES,
  TEXT_MODERATION_CATEGORIES,
} from "./result.js";
import { moderateListingText } from "./textModeration.js";

const allowedListing = {
  title: "Two bedroom apartment in Ubungo",
  type: "Apartment",
  description:
    "Quiet apartment for rent near government offices, 2 rooms and 1 bathroom.",
  street: "Morogoro Road",
  ward: "Ubungo",
  district: "Ubungo",
  region: "Dar es Salaam",
  landmarks: "Next to the municipal building",
};

describe("moderateListingText", () => {
  it("returns the standard moderation result structure", () => {
    const result = moderateListingText(allowedListing);

    expect(result).toEqual({
      allowed: true,
      status: MODERATION_STATUSES.APPROVED,
      categories: [],
      reason: "",
    });
  });

  it("allows legitimate property text including government landmarks", () => {
    const result = moderateListingText(allowedListing);

    expect(result.allowed).toBe(true);
    expect(result.categories).toEqual([]);
  });

  it("rejects clearly unrelated content", () => {
    const result = moderateListingText({
      title: "Brand new iPhone 15 for sale",
      type: "Apartment",
      description: "Samsung Galaxy also inauzwa. Not a house.",
    });

    expect(result.allowed).toBe(false);
    expect(result.status).toBe(MODERATION_STATUSES.REJECTED);
    expect(result.categories).toContain(
      TEXT_MODERATION_CATEGORIES.UNRELATED_ADS
    );
  });

  it("rejects political campaign content without blocking landmark wording", () => {
    const result = moderateListingText({
      title: "CCM campaign house",
      type: "Apartment",
      description: "Vote for our candidate. Piga kura. Party propaganda here.",
    });

    expect(result.allowed).toBe(false);
    expect(result.categories).toContain(TEXT_MODERATION_CATEGORIES.POLITICAL);
    expect(moderateListingText(allowedListing).allowed).toBe(true);
  });

  it("rejects sexual and adult content", () => {
    const result = moderateListingText({
      title: "Escort apartment",
      type: "Apartment",
      description: "Porn studio and escort service available.",
    });

    expect(result.allowed).toBe(false);
    expect(result.categories).toContain(TEXT_MODERATION_CATEGORIES.SEXUAL);
  });

  it("rejects spam and scam content", () => {
    const scam = moderateListingText({
      title: "Cheap house",
      type: "Apartment",
      description:
        "Send money to this number before viewing to reserve. Congratulations you won.",
    });
    const spam = moderateListingText({
      title: "House cheap cheap cheap",
      type: "Apartment",
      description: "Click here follow my telegram t.me/cheapdeal",
    });

    expect(scam.allowed).toBe(false);
    expect(scam.categories).toContain(TEXT_MODERATION_CATEGORIES.SCAM);
    expect(spam.allowed).toBe(false);
    expect(spam.categories).toContain(TEXT_MODERATION_CATEGORIES.SPAM);
  });
});
