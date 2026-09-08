import { describe, expect, it } from "vitest";
import { OWNED_DATA_DELETE_QUERIES } from "./accountSecurity.js";
import { planConversationAccountCleanup } from "./conversationCleanup.js";

describe("conversation account cleanup", () => {
  it("does not delete shared conversations from the client owned-data list", () => {
    expect(
      OWNED_DATA_DELETE_QUERIES.map((item) => item.collection)
    ).not.toContain("conversations");
  });

  it("requires a backend callable because threads have two participants", () => {
    const plan = planConversationAccountCleanup("O1");
    expect(plan.requiresBackend).toBe(true);
    expect(plan.reason).toBe("shared_participant_documents");
    expect(plan.collections).toEqual(["conversations"]);
  });
});
