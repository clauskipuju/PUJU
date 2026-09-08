import { describe, expect, it } from "vitest";
import {
  CHAT_NOTIFICATION_SOURCE,
  buildChatMessagePreview,
  buildChatNotificationFields,
  chatNotificationDocId,
  deriveChatNotification,
  handleChatMessageCreated,
} from "./chatNotifications.js";

const conversationId = "H1__O1__T1";
const conversation = {
  houseId: "H1",
  ownerId: "O1",
  tenantId: "T1",
  agentId: "",
  participantType: "tenant",
};
const message = {
  senderId: "T1",
  receiverId: "O1",
  houseId: "H1",
  text: "Habari",
};

describe("chatNotificationDocId", () => {
  it("is deterministic for the same conversation and message", () => {
    expect(chatNotificationDocId(conversationId, "m1")).toBe(
      "chat_H1__O1__T1_m1"
    );
    expect(chatNotificationDocId(conversationId, "m1")).toBe(
      chatNotificationDocId(conversationId, "m1")
    );
  });
});

describe("deriveChatNotification", () => {
  it("notifies only the other participant", () => {
    expect(
      deriveChatNotification({
        conversationId,
        messageId: "m1",
        message,
        conversation,
      })
    ).toMatchObject({
      ok: true,
      receiverId: "O1",
      senderId: "T1",
      houseId: "H1",
      conversationId,
    });
  });

  it("rejects a fake receiverId", () => {
    expect(
      deriveChatNotification({
        conversationId,
        messageId: "m1",
        message: { ...message, receiverId: "C1" },
        conversation,
      })
    ).toEqual({ ok: false, reason: "fake_receiver" });
  });

  it("rejects a non-participant sender", () => {
    expect(
      deriveChatNotification({
        conversationId,
        messageId: "m1",
        message: { ...message, senderId: "T9", receiverId: "O1" },
        conversation,
      })
    ).toEqual({ ok: false, reason: "sender_not_participant" });
  });

  it("rejects a third-party notification target", () => {
    expect(
      deriveChatNotification({
        conversationId,
        messageId: "m1",
        message: { ...message, receiverId: "STRANGER" },
        conversation,
      })
    ).toEqual({ ok: false, reason: "fake_receiver" });
  });

  it("rejects a houseId that does not match the conversation", () => {
    expect(
      deriveChatNotification({
        conversationId,
        messageId: "m1",
        message: { ...message, houseId: "H-OTHER" },
        conversation,
      })
    ).toEqual({ ok: false, reason: "house_mismatch" });
  });

  it("rejects an agent targeting an unrelated user", () => {
    expect(
      deriveChatNotification({
        conversationId: "H1__O1__agent__A1",
        messageId: "m1",
        message: {
          senderId: "A1",
          receiverId: "T1",
          houseId: "H1",
          text: "hi",
        },
        conversation: {
          houseId: "H1",
          ownerId: "O1",
          tenantId: "",
          agentId: "A1",
          participantType: "agent",
        },
      })
    ).toEqual({ ok: false, reason: "fake_receiver" });
  });
});

describe("handleChatMessageCreated", () => {
  it("creates one notification for the receiver and is idempotent", async () => {
    const store = new Map();
    const createNotification = async (id, fields) => {
      if (store.has(id)) {
        const error = new Error("already exists");
        error.code = 6;
        throw error;
      }
      store.set(id, fields);
      return true;
    };

    const first = await handleChatMessageCreated({
      conversationId,
      messageId: "m1",
      message,
      getConversation: async () => conversation,
      getUser: async (uid) =>
        uid === "T1"
          ? { fullName: "Tenant One", accountStatus: "active" }
          : { fullName: "Owner One", accountStatus: "active" },
      createNotification,
      serverTimestamp: () => "TS",
    });
    const second = await handleChatMessageCreated({
      conversationId,
      messageId: "m1",
      message,
      getConversation: async () => conversation,
      getUser: async () => ({ accountStatus: "active" }),
      createNotification,
      serverTimestamp: () => "TS",
    });

    expect(first).toMatchObject({
      ok: true,
      duplicate: false,
      receiverId: "O1",
      notificationId: "chat_H1__O1__T1_m1",
    });
    expect(second).toMatchObject({
      ok: true,
      duplicate: true,
      notificationId: first.notificationId,
    });
    expect(store.size).toBe(1);
    expect(store.get(first.notificationId)).toMatchObject({
      userId: "O1",
      conversationId,
      houseId: "H1",
      senderId: "T1",
      senderName: "Tenant One",
      message: "Habari",
      source: CHAT_NOTIFICATION_SOURCE,
      read: false,
    });
  });

  it("does not notify a suspended recipient", async () => {
    const created = [];
    const result = await handleChatMessageCreated({
      conversationId,
      messageId: "m2",
      message,
      getConversation: async () => conversation,
      getUser: async (uid) =>
        uid === "O1"
          ? { accountStatus: "suspended" }
          : { accountStatus: "active" },
      createNotification: async (id, fields) => {
        created.push({ id, fields });
        return true;
      },
    });

    expect(result).toMatchObject({ ok: false, reason: "recipient_inactive" });
    expect(created).toEqual([]);
  });

  it("builds a preview for image-only messages", () => {
    expect(buildChatMessagePreview({ imageUrl: "https://x/y.jpg" })).toBe(
      "📷 Image"
    );
    expect(
      buildChatNotificationFields({
        receiverId: "O1",
        senderId: "T1",
        conversationId,
        houseId: "H1",
        messageId: "m1",
        preview: "📷 Image",
      })
    ).toMatchObject({
      userId: "O1",
      source: CHAT_NOTIFICATION_SOURCE,
      type: "chat",
      read: false,
    });
  });
});
