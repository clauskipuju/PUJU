import { shouldSkipBroadcastRecipient } from "./policy.js";

export const CHAT_NOTIFICATION_SOURCE = "chat_message";
export const CHAT_NOTIFICATION_TYPE = "chat";
export const CHAT_NOTIFICATION_PREVIEW_MAX = 140;

export function chatNotificationDocId(conversationId, messageId) {
  const conversation = String(conversationId || "").trim();
  const message = String(messageId || "").trim();
  if (!conversation || !message) {
    return null;
  }

  return `chat_${conversation}_${message}`.replace(/\//g, "_");
}

export function conversationParticipantIds(conversation) {
  const ids = [
    conversation?.ownerId,
    conversation?.tenantId,
    conversation?.agentId,
  ]
    .map((id) => String(id || "").trim())
    .filter(Boolean);

  return [...new Set(ids)];
}

export function isAlreadyExistsError(error) {
  const code = error?.code;
  return (
    code === 6 ||
    code === "already-exists" ||
    code === "firestore/already-exists" ||
    String(error?.message || "").toLowerCase().includes("already exists")
  );
}

export function buildChatMessagePreview(message, max = CHAT_NOTIFICATION_PREVIEW_MAX) {
  const text = String(message?.text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (text) {
    return text.slice(0, Math.max(1, max));
  }
  if (message?.imageUrl) {
    return "📷 Image";
  }
  return "New message";
}

export function deriveChatNotification({
  conversationId,
  messageId,
  message,
  conversation,
} = {}) {
  const id = String(conversationId || "").trim();
  const msgId = String(messageId || "").trim();
  if (!id || !msgId || !message || !conversation) {
    return { ok: false, reason: "missing_input" };
  }

  const tenantId = String(conversation.tenantId || "").trim();
  const agentId = String(conversation.agentId || "").trim();
  if (tenantId && agentId) {
    return { ok: false, reason: "mixed_counterparties" };
  }

  const senderId = String(message.senderId || "").trim();
  if (!senderId) {
    return { ok: false, reason: "missing_sender" };
  }

  const participants = conversationParticipantIds(conversation);
  if (participants.length !== 2) {
    return { ok: false, reason: "invalid_participants" };
  }
  if (!participants.includes(senderId)) {
    return { ok: false, reason: "sender_not_participant" };
  }

  const receiverId = participants.find((participant) => participant !== senderId);
  if (!receiverId) {
    return { ok: false, reason: "missing_receiver" };
  }

  const claimedReceiver = String(message.receiverId || "").trim();
  if (claimedReceiver && claimedReceiver !== receiverId) {
    return { ok: false, reason: "fake_receiver" };
  }

  const conversationHouseId = String(conversation.houseId || "").trim();
  if (!conversationHouseId) {
    return { ok: false, reason: "missing_house" };
  }

  const messageHouseId = String(message.houseId || "").trim();
  if (messageHouseId && messageHouseId !== conversationHouseId) {
    return { ok: false, reason: "house_mismatch" };
  }

  return {
    ok: true,
    conversationId: id,
    messageId: msgId,
    senderId,
    receiverId,
    houseId: conversationHouseId,
    notificationId: chatNotificationDocId(id, msgId),
  };
}

export function buildChatNotificationFields({
  receiverId,
  senderId,
  senderName,
  conversationId,
  houseId,
  messageId,
  preview,
  createdAt,
} = {}) {
  const name = String(senderName || "").trim();
  return {
    userId: String(receiverId || "").trim(),
    conversationId: String(conversationId || "").trim(),
    houseId: String(houseId || "").trim(),
    senderId: String(senderId || "").trim(),
    senderName: name,
    title: name || "New message",
    message: String(preview || "New message"),
    type: CHAT_NOTIFICATION_TYPE,
    source: CHAT_NOTIFICATION_SOURCE,
    read: false,
    createdAt: createdAt ?? null,
    messageId: String(messageId || "").trim(),
  };
}

export function shouldSkipChatNotificationRecipient(accountStatus) {
  return shouldSkipBroadcastRecipient(accountStatus);
}

export async function handleChatMessageCreated({
  conversationId,
  messageId,
  message,
  getConversation,
  getUser,
  createNotification,
  serverTimestamp,
} = {}) {
  if (typeof getConversation !== "function" || typeof createNotification !== "function") {
    return { ok: false, reason: "missing_input" };
  }

  const conversation = await getConversation(conversationId);
  if (!conversation) {
    return { ok: false, reason: "conversation_missing" };
  }

  const derived = deriveChatNotification({
    conversationId,
    messageId,
    message,
    conversation,
  });
  if (!derived.ok) {
    return derived;
  }

  if (typeof getUser === "function") {
    const recipient = await getUser(derived.receiverId);
    if (shouldSkipChatNotificationRecipient(recipient?.accountStatus)) {
      return { ok: false, reason: "recipient_inactive", receiverId: derived.receiverId };
    }
  }

  let senderName = "";
  if (typeof getUser === "function") {
    const sender = await getUser(derived.senderId);
    senderName = String(sender?.fullName || sender?.displayName || "").trim();
  }

  const fields = buildChatNotificationFields({
    receiverId: derived.receiverId,
    senderId: derived.senderId,
    senderName,
    conversationId: derived.conversationId,
    houseId: derived.houseId,
    messageId: derived.messageId,
    preview: buildChatMessagePreview(message),
    createdAt: typeof serverTimestamp === "function" ? serverTimestamp() : null,
  });

  try {
    const created = await createNotification(derived.notificationId, fields);
    return {
      ok: true,
      duplicate: created === false,
      notificationId: derived.notificationId,
      receiverId: derived.receiverId,
      senderId: derived.senderId,
      houseId: derived.houseId,
      conversationId: derived.conversationId,
    };
  } catch (error) {
    if (isAlreadyExistsError(error)) {
      return {
        ok: true,
        duplicate: true,
        notificationId: derived.notificationId,
        receiverId: derived.receiverId,
        senderId: derived.senderId,
        houseId: derived.houseId,
        conversationId: derived.conversationId,
      };
    }
    throw error;
  }
}
