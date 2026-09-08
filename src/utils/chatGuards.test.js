import { describe, expect, it } from "vitest";
import {
  createGenerationGuard,
  emptyChatViewState,
  mergeMessagePages,
  retainAgedOutLiveMessages,
  visibleConversationsForUser,
} from "./chatGuards.js";

describe("createGenerationGuard", () => {
  it("ignores delayed snapshots after a conversation or account switch", async () => {
    const guard = createGenerationGuard();
    const first = guard.bump();

    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = guard.bump();

    expect(guard.isStale(first)).toBe(true);
    expect(guard.isCurrent(second)).toBe(true);

    const applied = [];
    if (!guard.isStale(first)) {
      applied.push("C1");
    }
    if (!guard.isStale(second)) {
      applied.push("C2");
    }

    expect(applied).toEqual(["C2"]);
  });

  it("invalidates listeners on unmount/logout by bumping", () => {
    const guard = createGenerationGuard();
    const openToken = guard.bump();
    guard.bump();
    expect(guard.isStale(openToken)).toBe(true);
  });
});

describe("visibleConversationsForUser", () => {
  it("does not flash another account's inbox", () => {
    const ownerInbox = [{ id: "H1__O1__T1", lastMessage: "from tenant" }];

    expect(visibleConversationsForUser(ownerInbox, "O1", "T1")).toEqual([]);
    expect(visibleConversationsForUser(ownerInbox, "O1", "O1")).toEqual(ownerInbox);
    expect(visibleConversationsForUser(ownerInbox, "O1", null)).toEqual([]);
  });
});

describe("mergeMessagePages", () => {
  it("does not keep C1 messages when merging C2 live pages", () => {
    const merged = mergeMessagePages(
      [{ id: "c2-1", createdAt: { toMillis: () => 2 } }],
      []
    );

    expect(merged.map((item) => item.id)).toEqual(["c2-1"]);
  });

  it("keeps 100+ messages unique and chronological", () => {
    const older = Array.from({ length: 50 }, (_, index) => ({
      id: `old-${index}`,
      createdAt: { toMillis: () => index },
    }));
    const live = Array.from({ length: 50 }, (_, index) => ({
      id: `live-${index}`,
      createdAt: { toMillis: () => 50 + index },
    }));
    live.push(older[0]);

    const merged = mergeMessagePages(live, older);
    const ids = merged.map((item) => item.id);

    expect(ids).toHaveLength(100);
    expect(new Set(ids).size).toBe(100);
    expect(ids[0]).toBe("old-0");
    expect(ids[99]).toBe("live-49");
  });

  it("keeps messages that age out of the live page after a new message", () => {
    const previousLive = [
      { id: "m70", createdAt: 70 },
      { id: "m119", createdAt: 119 },
    ];
    const nextLive = [
      { id: "m71", createdAt: 71 },
      { id: "m120", createdAt: 120 },
    ];
    const older = [{ id: "m20", createdAt: 20 }];
    const retained = retainAgedOutLiveMessages(previousLive, nextLive, older);
    const merged = mergeMessagePages(nextLive, retained);

    expect(merged.map((item) => item.id)).toEqual(["m20", "m70", "m71", "m119", "m120"]);
  });
});

describe("emptyChatViewState", () => {
  it("clears messages and participant names", () => {
    expect(emptyChatViewState().messages).toEqual([]);
    expect(emptyChatViewState().ownerName).toBe("");
    expect(emptyChatViewState().counterpartyKind).toBe("");
    expect(emptyChatViewState().conversationDocId).toBe("");
  });
});
