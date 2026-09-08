import { describe, expect, it } from "vitest";
import {
  buildModerationRequest,
  looksLikeSecretEndpoint,
  ownerCanWriteModerationStatus,
  sanitizeServerModerationResponse,
  toClientWritableModeration,
} from "./serverContract.js";
import { MODERATION_STATUSES } from "./result.js";

describe("server moderation response validation", () => {
  it("accepts a complete server payload", () => {
    const sanitized = sanitizeServerModerationResponse({
      status: "flagged",
      allowed: true,
      categories: ["racy"],
      reason: "borderline",
      imageResults: [{ category: "racy", status: "flagged", reason: "likely" }],
      textResults: [],
    });

    expect(sanitized.status).toBe("flagged");
    expect(sanitized.allowed).toBe(true);
    expect(sanitized.categories).toEqual(["racy"]);
  });

  it("rejects malformed moderation responses safely as pending", () => {
    expect(sanitizeServerModerationResponse(null).status).toBe("pending");
    expect(sanitizeServerModerationResponse("approved").status).toBe("pending");
    expect(sanitizeServerModerationResponse({ status: "ok" }).status).toBe(
      "pending"
    );
    expect(sanitizeServerModerationResponse({ allowed: true }).reason).toBe(
      "malformed_moderation_response"
    );
  });

  it("never lets the client write approved from a server pass", () => {
    const writable = toClientWritableModeration(
      sanitizeServerModerationResponse({
        status: "approved",
        allowed: true,
        categories: [],
        reason: "",
        imageResults: [],
        textResults: [],
      })
    );

    expect(writable.status).toBe(MODERATION_STATUSES.PENDING);
    expect(writable.reason).toBe("awaiting_admin_approval");
    expect(ownerCanWriteModerationStatus("approved")).toBe(false);
    expect(ownerCanWriteModerationStatus("pending")).toBe(true);
  });

  it("builds the public request contract without secrets", () => {
    const request = buildModerationRequest({
      propertyId: "h1",
      title: "Apartment",
      description: "Near government offices",
      type: "Apartment",
      location: "Ubungo",
      images: ["https://example.com/house.jpg"],
    });

    expect(request).toEqual({
      propertyId: "h1",
      title: "Apartment",
      description: "Near government offices",
      type: "Apartment",
      location: "Ubungo",
      images: ["https://example.com/house.jpg"],
    });
    expect(looksLikeSecretEndpoint("AIzaSySecretKey")).toBe(true);
    expect(looksLikeSecretEndpoint("https://moderation.puju.app/v1")).toBe(
      false
    );
  });
});
