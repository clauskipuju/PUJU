import { describe, expect, it } from "vitest";
import {
  CHAT_IMAGE_SEND_STAGES,
  buildChatOutgoingMessage,
  chatSendStageMessageKey,
  formatChatImageDiagnostic,
  formatChatSendFailureAlert,
  pickConversationString,
  resolveChatSendFields,
  tagFirebaseOperation,
} from "./chatSend.js";

describe("pickConversationString", () => {
  it("keeps an empty tenantId from the conversation document", () => {
    expect(pickConversationString({ tenantId: "" }, "tenantId", "stale-tenant")).toBe(
      ""
    );
  });

  it("uses the fallback when the field is missing", () => {
    expect(pickConversationString({}, "houseId", "house-1")).toBe("house-1");
  });
});

describe("resolveChatSendFields", () => {
  it("uses conversation.houseId for the message even if React state differs", () => {
    const fields = resolveChatSendFields({
      senderId: "tenant-a",
      conversationData: {
        houseId: "house-1",
        ownerId: "owner-a",
        tenantId: "tenant-a",
        agentId: "",
      },
      fallbacks: { houseId: "stale-house" },
    });
    expect(fields.houseId).toBe("house-1");
    expect(fields.receiverId).toBe("owner-a");
  });

  it("resolves owner → agent without treating an empty tenantId as missing", () => {
    const fields = resolveChatSendFields({
      senderId: "owner-a",
      conversationData: {
        houseId: "house-1",
        ownerId: "owner-a",
        tenantId: "",
        agentId: "agent-a",
      },
      fallbacks: { tenantId: "stale-tenant" },
    });
    expect(fields.tenantId).toBe("");
    expect(fields.receiverId).toBe("agent-a");
  });
});

describe("buildChatOutgoingMessage", () => {
  it("matches the Firestore message create shape", () => {
    expect(
      buildChatOutgoingMessage({
        text: "Habari",
        imageUrl: "https://example.com/a.jpg",
        senderId: "tenant-a",
        receiverId: "owner-a",
        houseId: "house-1",
        createdAt: "now",
      })
    ).toEqual({
      text: "Habari",
      imageUrl: "https://example.com/a.jpg",
      senderId: "tenant-a",
      receiverId: "owner-a",
      houseId: "house-1",
      createdAt: "now",
      deletedFor: [],
      read: false,
    });
  });
});

describe("chat image send order", () => {
  it("updates lastMessage only after the Firestore message write", () => {
    expect(CHAT_IMAGE_SEND_STAGES.indexOf("addDoc.messages")).toBeGreaterThan(
      CHAT_IMAGE_SEND_STAGES.indexOf("getDownloadURL.chat-images")
    );
    expect(CHAT_IMAGE_SEND_STAGES.indexOf("updateDoc.conversations.lastMessage")).toBeGreaterThan(
      CHAT_IMAGE_SEND_STAGES.indexOf("addDoc.messages")
    );
  });
});

describe("chat send error staging", () => {
  it("does not overwrite an existing operation tag", () => {
    const error = tagFirebaseOperation(
      { code: "permission-denied", pujuOperation: "uploadBytes.chat-images" },
      "addDoc.messages"
    );
    expect(error.pujuOperation).toBe("uploadBytes.chat-images");
  });

  it("maps failed stages to user-facing keys without Firebase internals", () => {
    expect(chatSendStageMessageKey("uploadBytes.chat-images")).toBe(
      "chat.imageUploadFail"
    );
    expect(chatSendStageMessageKey("chatImage.createBlob")).toBe(
      "chat.imageUploadFail"
    );
    expect(chatSendStageMessageKey("chatImage.validate")).toBe("chat.imageRejected");
    expect(chatSendStageMessageKey("chatImage.normalizeMime")).toBe(
      "chat.imageRejected"
    );
    expect(chatSendStageMessageKey("getDownloadURL.chat-images")).toBe(
      "chat.imageUrlFail"
    );
    expect(chatSendStageMessageKey("addDoc.messages")).toBe("chat.messageWriteFail");
    expect(chatSendStageMessageKey("setDoc.conversations")).toBe(
      "chat.conversationUpdateFail"
    );
    expect(chatSendStageMessageKey("updateDoc.conversations.lastMessage")).toBe(
      "chat.conversationUpdateFail"
    );
  });
});

describe("formatChatImageDiagnostic", () => {
  it("distinguishes createBlob empty_bytes from uploadBytes unauthorized", () => {
    expect(
      formatChatImageDiagnostic({
        code: "invalid-argument",
        pujuOperation: "chatImage.createBlob",
        pujuReason: "empty_bytes",
        pujuPayload: { byteLength: 0, contentType: "image/jpeg" },
      })
    ).toBe(
      [
        "CHAT DIAGNOSTIC",
        "operation: chatImage.createBlob",
        "code: invalid-argument",
        "pujuReason: empty_bytes",
        "byteLength: 0",
        "contentType: image/jpeg",
      ].join("\n")
    );

    expect(
      formatChatImageDiagnostic({
        code: "storage/unauthorized",
        pujuOperation: "uploadBytes.chat-images",
        pujuPayload: { byteLength: 2456789, contentType: "image/jpeg" },
      })
    ).toBe(
      [
        "CHAT DIAGNOSTIC",
        "operation: uploadBytes.chat-images",
        "code: storage/unauthorized",
        "pujuReason:",
        "byteLength: 2456789",
        "contentType: image/jpeg",
      ].join("\n")
    );
  });

  it("labels download, message, and lastMessage stages without leaking extra error fields", () => {
    const noisy = {
      code: "storage/unauthorized",
      pujuOperation: "getDownloadURL.chat-images",
      pujuPayload: { byteLength: 12, contentType: "image/jpeg" },
      idToken: "secret-token",
      conversationId: "house-1__owner-a__tenant-a",
      customData: { serverResponse: "token=abc" },
    };

    const text = formatChatImageDiagnostic(noisy);
    expect(text).toContain("operation: getDownloadURL.chat-images");
    expect(text).not.toContain("secret-token");
    expect(text).not.toContain("house-1__owner-a__tenant-a");
    expect(text).not.toContain("token=abc");

    expect(
      formatChatImageDiagnostic({
        code: "permission-denied",
        pujuOperation: "addDoc.messages",
      })
    ).toContain("operation: addDoc.messages");
    expect(
      formatChatImageDiagnostic(
        { code: "permission-denied" },
        "updateDoc.conversations.lastMessage"
      )
    ).toContain("operation: updateDoc.conversations.lastMessage");
  });

  it("keeps the generic user message in front of the diagnostic", () => {
    const alertText = formatChatSendFailureAlert(
      "The photo could not be uploaded, so the message was not sent. Use a JPG, PNG, WEBP or GIF under 10 MB.",
      {
        code: "storage/unauthorized",
        pujuOperation: "uploadBytes.chat-images",
        pujuPayload: { byteLength: 6, contentType: "image/jpeg" },
      }
    );
    expect(alertText.startsWith("The photo could not be uploaded")).toBe(true);
    expect(alertText).toContain("CHAT DIAGNOSTIC");
    expect(alertText).toContain("operation: uploadBytes.chat-images");
  });
});
