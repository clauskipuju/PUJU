import { describe, expect, it } from "vitest";
import {
  buildOfferNotificationFields,
  offerResponseDocId,
} from "./offerNotification.js";

describe("offer notification helpers", () => {
  it("builds the canonical requestResponse id from request and sender", () => {
    expect(offerResponseDocId("req1", "owner-a")).toBe("req1_owner-a");
    expect(offerResponseDocId("", "owner-a")).toBe("");
  });

  it("requires tenant, request, and house ids on offer notifications", () => {
    expect(
      buildOfferNotificationFields({
        tenantId: "tenant-a",
        requestId: "req1",
        houseId: "house-1",
        houseTitle: "Room",
        ownerName: "Asha",
      })
    ).toEqual({
      userId: "tenant-a",
      requestId: "req1",
      houseId: "house-1",
      title: "House Offer Mpya",
      message: "Asha amekutumia offer ya Room.",
      type: "offer",
      read: false,
    });
    expect(
      buildOfferNotificationFields({
        tenantId: "tenant-a",
        requestId: "req1",
      }).houseId
    ).toBe("");
  });
});
