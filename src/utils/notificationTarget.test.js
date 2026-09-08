import { describe, expect, it } from "vitest";
import { resolveNotificationTarget } from "./notificationTarget.js";

describe("resolveNotificationTarget", () => {
  it("opens chat when conversationId is present", () => {
    expect(
      resolveNotificationTarget({
        conversationId: "house1__ownerA__tenantC",
      })
    ).toEqual({
      to: "/chat/house1__ownerA__tenantC",
      kind: "conversation",
    });
  });

  it("opens chat for a chat_message notification using conversationId", () => {
    expect(
      resolveNotificationTarget({
        source: "chat_message",
        conversationId: "H1__O1__T1",
        houseId: "H1",
        userId: "O1",
      })
    ).toEqual({
      to: "/chat/H1__O1__T1",
      kind: "conversation",
    });
  });

  it("builds a conversation route from houseId, ownerId, and agentId", () => {
    expect(
      resolveNotificationTarget({
        houseId: "house1",
        ownerId: "ownerA",
        agentId: "agentD",
      })
    ).toEqual({
      to: "/chat/house1__ownerA__agent__agentD",
      kind: "conversation",
    });
  });

  it("falls back to house offers for offer/request notifications", () => {
    expect(resolveNotificationTarget({ type: "offer", requestId: "req1" })).toEqual({
      to: "/house-offers",
      kind: "offer",
    });
    expect(resolveNotificationTarget({ requestId: "req1" })).toEqual({
      to: "/house-offers",
      kind: "offer",
    });
  });

  it("does not invent a destination for unrelated notifications", () => {
    expect(
      resolveNotificationTarget({
        type: "success",
        title: "Request Imewasilishwa",
      })
    ).toEqual({ to: null, kind: "none" });
  });

  it("keeps admin broadcasts on the notifications inbox without houseId", () => {
    expect(
      resolveNotificationTarget({
        userId: "owner-1",
        source: "admin_broadcast",
        type: "info",
        title: "PUJU announcement",
      })
    ).toEqual({ to: null, kind: "none" });
  });
});
