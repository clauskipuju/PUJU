import { describe, expect, it } from "vitest";
import { isReceivedUnreadForMarkRead } from "./conversationId.js";
import {
  createParticipantUnreadTracker,
  filterParticipantConversations,
  isUnreadForCurrentUser,
  tallyUnreadMessages,
} from "./unreadMessages.js";

const tenantId = "tenantC";
const ownerId = "ownerA";

const chat1 = "house1__ownerA__tenantC";
const chat2 = "house2__ownerA__tenantC";
const otherChat = "house9__ownerB__tenantX";

const participantConversations = {
  [chat1]: { ownerId, tenantId, deletedFor: [] },
  [chat2]: { ownerId, tenantId, deletedFor: [] },
};

function unreadFromOwner(conversationId) {
  return {
    conversationId,
    data: {
      senderId: ownerId,
      receiverId: tenantId,
      read: false,
      deletedFor: [],
    },
  };
}

function createTracker(userId = tenantId) {
  const subscribed = [];
  const unsubscribed = [];
  const pushers = {};
  let latest = { total: 0, counts: {} };

  const tracker = createParticipantUnreadTracker({
    currentUserId: userId,
    subscribeUnread: (conversationId, onDocs) => {
      subscribed.push(conversationId);
      pushers[conversationId] = onDocs;
      return () => {
        unsubscribed.push(conversationId);
        delete pushers[conversationId];
      };
    },
    onChange: (next) => {
      latest = next;
    },
  });

  return {
    tracker,
    subscribed,
    unsubscribed,
    pushers,
    get latest() {
      return latest;
    },
  };
}

describe("isUnreadForCurrentUser", () => {
  it("A. tenant has 0 unread when there are no received unread messages", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [],
    });

    expect(result.total).toBe(0);
  });

  it("counts only receiver unread messages", () => {
    expect(
      isUnreadForCurrentUser(
        { receiverId: tenantId, senderId: ownerId, read: false },
        tenantId
      )
    ).toBe(true);
  });

  it("E. never counts the sender's own messages", () => {
    expect(
      isUnreadForCurrentUser(
        { receiverId: ownerId, senderId: tenantId, read: false },
        tenantId
      )
    ).toBe(false);
  });

  it("F. ignores messages that are already read", () => {
    expect(
      isUnreadForCurrentUser(
        { receiverId: tenantId, senderId: ownerId, read: true },
        tenantId
      )
    ).toBe(false);
  });

  it("does not treat missing read as unread", () => {
    expect(
      isUnreadForCurrentUser(
        { receiverId: tenantId, senderId: ownerId },
        tenantId
      )
    ).toBe(false);
  });
});

describe("tallyUnreadMessages", () => {
  it("B. tenant receives one message → count 1", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [unreadFromOwner(chat1)],
    });

    expect(result.total).toBe(1);
    expect(result.counts).toEqual({ [chat1]: 1 });
  });

  it("C. two unread messages in the same conversation → count 2", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [unreadFromOwner(chat1), unreadFromOwner(chat1)],
    });

    expect(result.total).toBe(2);
    expect(result.counts).toEqual({ [chat1]: 2 });
  });

  it("D. unread messages in two conversations are summed", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [
        unreadFromOwner(chat1),
        unreadFromOwner(chat1),
        unreadFromOwner(chat2),
      ],
    });

    expect(result.total).toBe(3);
    expect(result.counts).toEqual({ [chat1]: 2, [chat2]: 1 });
  });

  it("E. sender messages in the query payload are not counted", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [
        {
          conversationId: chat1,
          data: {
            senderId: tenantId,
            receiverId: ownerId,
            read: false,
            deletedFor: [],
          },
        },
      ],
    });

    expect(result.total).toBe(0);
  });

  it("F. read:true is not counted", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [
        {
          conversationId: chat1,
          data: {
            senderId: ownerId,
            receiverId: tenantId,
            read: true,
            deletedFor: [],
          },
        },
      ],
    });

    expect(result.total).toBe(0);
  });

  it("G. deleted-for-me messages are not counted", () => {
    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [
        {
          conversationId: chat1,
          data: {
            senderId: ownerId,
            receiverId: tenantId,
            read: false,
            deletedFor: [tenantId],
          },
        },
      ],
    });

    expect(result.total).toBe(0);
  });

  it("H. a conversation belonging to another user is not counted", () => {
    expect(
      filterParticipantConversations(
        {
          ...participantConversations,
          [otherChat]: {
            ownerId: "ownerB",
            tenantId: "tenantX",
            deletedFor: [],
          },
        },
        tenantId
      )
    ).toEqual(participantConversations);

    const result = tallyUnreadMessages({
      currentUserId: tenantId,
      conversationsById: participantConversations,
      messageDocs: [
        {
          conversationId: otherChat,
          data: {
            senderId: "ownerB",
            receiverId: tenantId,
            read: false,
            deletedFor: [],
          },
        },
      ],
    });

    expect(result.total).toBe(0);
  });

  it("does not count an agent/owner chat toward a tenant on the same house", () => {
    const agentChatId = "H1__O1__agent__A1";
    const tenantChatId = "H1__O1__T1";
    const conversationsById = {
      [tenantChatId]: { ownerId, tenantId, deletedFor: [] },
      [agentChatId]: {
        ownerId,
        tenantId: "",
        agentId: "A1",
        participantType: "agent",
        deletedFor: [],
      },
    };

    expect(
      filterParticipantConversations(conversationsById, tenantId)
    ).toEqual({
      [tenantChatId]: conversationsById[tenantChatId],
    });
    expect(
      filterParticipantConversations(conversationsById, "A1")
    ).toEqual({
      [agentChatId]: conversationsById[agentChatId],
    });
  });
});

describe("createParticipantUnreadTracker", () => {
  it("A. starts at 0 with no participant conversations and no listeners", () => {
    const harness = createTracker();

    const state = harness.tracker.syncConversations({});

    expect(state.total).toBe(0);
    expect(harness.subscribed).toEqual([]);
    expect(harness.tracker.getListenerIds()).toEqual([]);
  });

  it("B. one incoming unread message updates the live count to 1", () => {
    const harness = createTracker();
    harness.tracker.syncConversations({
      [chat1]: participantConversations[chat1],
    });
    harness.pushers[chat1]([unreadFromOwner(chat1)]);

    expect(harness.latest.total).toBe(1);
    expect(harness.latest.counts[chat1]).toBe(1);
  });

  it("I. opening chat / marking received messages read returns count to 0", () => {
    const harness = createTracker();
    harness.tracker.syncConversations({
      [chat1]: participantConversations[chat1],
    });
    harness.pushers[chat1]([unreadFromOwner(chat1)]);
    expect(harness.latest.total).toBe(1);

    expect(
      isReceivedUnreadForMarkRead(
        unreadFromOwner(chat1).data,
        tenantId
      )
    ).toBe(true);

    harness.pushers[chat1]([]);
    expect(harness.latest.total).toBe(0);
  });

  it("J. a new incoming message after opening returns count to 1", () => {
    const harness = createTracker();
    harness.tracker.syncConversations({
      [chat1]: participantConversations[chat1],
    });
    harness.pushers[chat1]([unreadFromOwner(chat1)]);
    harness.pushers[chat1]([]);
    harness.pushers[chat1]([unreadFromOwner(chat1)]);

    expect(harness.latest.total).toBe(1);
  });

  it("K. removing a conversation unsubscribes it and drops its unread contribution", () => {
    const harness = createTracker();
    harness.tracker.syncConversations(participantConversations);
    harness.pushers[chat1]([unreadFromOwner(chat1), unreadFromOwner(chat1)]);
    harness.pushers[chat2]([unreadFromOwner(chat2)]);
    expect(harness.latest.total).toBe(3);
    expect(harness.tracker.getListenerIds()).toEqual([chat1, chat2]);

    harness.tracker.syncConversations({
      [chat2]: participantConversations[chat2],
    });

    expect(harness.unsubscribed).toEqual([chat1]);
    expect(harness.tracker.getListenerIds()).toEqual([chat2]);
    expect(harness.latest.total).toBe(1);
    expect(harness.latest.counts).toEqual({ [chat2]: 1 });
  });

  it("does not resubscribe an existing conversation when another is added", () => {
    const harness = createTracker();
    harness.tracker.syncConversations({
      [chat1]: participantConversations[chat1],
    });
    harness.tracker.syncConversations(participantConversations);

    expect(harness.subscribed.filter((id) => id === chat1)).toHaveLength(1);
    expect(harness.subscribed.filter((id) => id === chat2)).toHaveLength(1);
    expect(harness.unsubscribed).toEqual([]);
  });

  it("H. does not subscribe to a stranger's conversation", () => {
    const harness = createTracker();
    harness.tracker.syncConversations({
      [otherChat]: {
        ownerId: "ownerB",
        tenantId: "tenantX",
        deletedFor: [],
      },
    });

    expect(harness.subscribed).toEqual([]);
    expect(harness.latest.total).toBe(0);
  });

  it("gold unread: opening one conversation does not clear others", () => {
    const ownerId = "O1";
    const c1 = "H1__O1__T1";
    const c2 = "H1__O1__T2";
    const c3 = "H1__O1__agent__A1";
    const conversationsById = {
      [c1]: { ownerId, tenantId: "T1", deletedFor: [] },
      [c2]: { ownerId, tenantId: "T2", deletedFor: [] },
      [c3]: {
        ownerId,
        tenantId: "",
        agentId: "A1",
        participantType: "agent",
        deletedFor: [],
      },
    };

    const unreadFor = (conversationId, count) =>
      Array.from({ length: count }, () => ({
        conversationId,
        data: {
          senderId: conversationId.includes("agent") ? "A1" : "T1",
          receiverId: ownerId,
          read: false,
          deletedFor: [],
        },
      }));

    const harness = createTracker(ownerId);
    harness.tracker.syncConversations(conversationsById);
    harness.pushers[c1](unreadFor(c1, 2));
    harness.pushers[c2](unreadFor(c2, 3));
    harness.pushers[c3](unreadFor(c3, 1));

    expect(harness.latest.total).toBe(6);

    harness.pushers[c1]([]);
    expect(harness.latest.counts[c1] || 0).toBe(0);
    expect(harness.latest.counts[c2]).toBe(3);
    expect(harness.latest.counts[c3]).toBe(1);
    expect(harness.latest.total).toBe(4);

    harness.pushers[c2]([]);
    expect(harness.latest.total).toBe(1);
    expect(harness.latest.counts[c3]).toBe(1);
  });

  it("disposes every listener and resets the count", () => {
    const harness = createTracker();
    harness.tracker.syncConversations(participantConversations);
    harness.pushers[chat1]([unreadFromOwner(chat1)]);

    const state = harness.tracker.dispose();

    expect(state.total).toBe(0);
    expect(harness.tracker.getListenerIds()).toEqual([]);
    expect(harness.unsubscribed.sort()).toEqual([chat1, chat2]);
  });

  it("opens one unread listener per conversation at 29, 100, 200, and 500", () => {
    for (const count of [29, 100, 200, 500]) {
      const harness = createTracker("O1");
      const conversationsById = {};
      for (let index = 0; index < count; index += 1) {
        const tenantId = `T${index + 1}`;
        conversationsById[`H1__O1__${tenantId}`] = {
          ownerId: "O1",
          tenantId,
          deletedFor: [],
        };
      }

      harness.tracker.syncConversations(conversationsById);

      expect(harness.subscribed).toHaveLength(count);
      expect(harness.tracker.getListenerIds()).toHaveLength(count);

      harness.pushers["H1__O1__T1"]([
        {
          conversationId: "H1__O1__T1",
          data: {
            senderId: "T1",
            receiverId: "O1",
            read: false,
            deletedFor: [],
          },
        },
      ]);
      expect(harness.latest.total).toBe(1);
      expect(harness.latest.counts["H1__O1__T1"]).toBe(1);

      harness.tracker.dispose();
    }
  });
});
