import { describe, expect, it } from "vitest";
import {
  GOLD_HOUSE_ID,
  GOLD_OWNER_ID,
  goldConversations,
  highVolumeConversations,
} from "./chatIsolation.js";
import { PARTICIPANT_TYPES } from "./conversationId.js";

describe("29-conversation identity gold", () => {
  it("builds 29 unique canonical conversations for one house", () => {
    const threads = goldConversations();
    const ids = threads.map((item) => item.conversationId);

    expect(threads).toHaveLength(29);
    expect(new Set(ids).size).toBe(29);
    expect(threads.filter((item) => item.participantType === "tenant")).toHaveLength(23);
    expect(threads.filter((item) => item.participantType === "agent")).toHaveLength(6);
    expect(threads.every((item) => item.houseId === GOLD_HOUSE_ID)).toBe(true);
    expect(threads.every((item) => item.ownerId === GOLD_OWNER_ID)).toBe(true);
    expect(threads.find((item) => item.tenantId === "O2").participantType).toBe(
      PARTICIPANT_TYPES.TENANT
    );
    expect(threads.find((item) => item.agentId === "A1").conversationId).toBe(
      "H1__O1__agent__A1"
    );
    expect(new Set(threads.map((item) => item.uniqueMessage)).size).toBe(29);
  });

  it("builds 200 unique conversations for a high-volume owner", () => {
    const threads = highVolumeConversations();
    const ids = threads.map((item) => item.conversationId);

    expect(threads).toHaveLength(200);
    expect(new Set(ids).size).toBe(200);
    expect(threads.filter((item) => item.participantType === "tenant")).toHaveLength(150);
    expect(threads.filter((item) => item.participantType === "agent")).toHaveLength(50);
    expect(threads.filter((item) => item.tenantId?.startsWith("HV_O"))).toHaveLength(50);
  });
});
