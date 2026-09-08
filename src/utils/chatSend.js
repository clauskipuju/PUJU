import {
  buildOutgoingMessage,
  isConversationParticipant,
  resolveMessageReceiver,
} from "./conversationId.js";

export const CHAT_IMAGE_SEND_STAGES = [
  "setDoc.conversations",
  "chatImage.validate",
  "chatImage.normalizeMime",
  "chatImage.createBlob",
  "uploadBytes.chat-images",
  "getDownloadURL.chat-images",
  "addDoc.messages",
  "updateDoc.conversations.lastMessage",
];

export function tagFirebaseOperation(error, operation) {
  if (error && typeof error === "object" && !error.pujuOperation) {
    error.pujuOperation = operation;
  }
  return error;
}

export function chatSendStageMessageKey(operation) {
  const op = String(operation || "");
  if (
    op.startsWith("chatImage.validate") ||
    op.startsWith("chatImage.normalizeMime")
  ) {
    return "chat.imageRejected";
  }
  if (
    op.startsWith("chatImage.createBlob") ||
    op.startsWith("uploadBytes.chat-images")
  ) {
    return "chat.imageUploadFail";
  }
  if (op.startsWith("getDownloadURL.chat-images")) {
    return "chat.imageUrlFail";
  }
  if (op.startsWith("addDoc.messages")) {
    return "chat.messageWriteFail";
  }
  if (op.includes("conversations")) {
    return "chat.conversationUpdateFail";
  }
  return "chat.sendFail";
}

function diagnosticField(value) {
  if (value == null) {
    return "";
  }
  return String(value);
}

function diagnosticLine(label, value) {
  const text = diagnosticField(value);
  return text ? `${label}: ${text}` : `${label}:`;
}

/**
 * Temporary production diagnostic. Includes only stage identifiers, never
 * tokens, credentials, conversation IDs, or file/user payloads.
 */
export function formatChatImageDiagnostic(error, fallbackOperation = "") {
  const payload =
    error?.pujuPayload && typeof error.pujuPayload === "object"
      ? error.pujuPayload
      : {};
  const byteLength =
    payload.byteLength === 0 || Number.isFinite(payload.byteLength)
      ? String(payload.byteLength)
      : "";

  return [
    "CHAT DIAGNOSTIC",
    diagnosticLine("operation", error?.pujuOperation || fallbackOperation),
    diagnosticLine("code", error?.code),
    diagnosticLine("pujuReason", error?.pujuReason),
    diagnosticLine("byteLength", byteLength),
    diagnosticLine("contentType", payload.contentType),
  ].join("\n");
}

export function formatChatSendFailureAlert(userMessage, error, fallbackOperation) {
  return `${userMessage}\n\n${formatChatImageDiagnostic(error, fallbackOperation)}`;
}

export function pickConversationString(data, key, fallback = "") {
  if (data && Object.prototype.hasOwnProperty.call(data, key)) {
    return typeof data[key] === "string" ? data[key] : "";
  }
  return typeof fallback === "string" ? fallback : "";
}

/**
 * Resolve message identity from the conversation document first.
 * Empty tenantId/agentId on the document must not be replaced by leftover
 * React state, or owner→agent sends write the wrong receiverId.
 */
export function resolveChatSendFields({
  senderId,
  conversationData = {},
  fallbacks = {},
} = {}) {
  const ownerId = pickConversationString(
    conversationData,
    "ownerId",
    fallbacks.ownerId || ""
  );
  const tenantId = pickConversationString(
    conversationData,
    "tenantId",
    fallbacks.tenantId || ""
  );
  const agentId = pickConversationString(
    conversationData,
    "agentId",
    fallbacks.agentId || ""
  );
  const houseId = pickConversationString(
    conversationData,
    "houseId",
    fallbacks.houseId || ""
  );

  return {
    ownerId,
    tenantId,
    agentId,
    houseId,
    receiverId: resolveMessageReceiver(senderId, ownerId, tenantId, agentId),
    participant: isConversationParticipant(senderId, {
      ownerId,
      tenantId,
      agentId,
    }),
  };
}

export function buildChatOutgoingMessage({
  text = "",
  imageUrl = "",
  senderId,
  receiverId,
  houseId,
  createdAt,
}) {
  return buildOutgoingMessage({
    text,
    imageUrl,
    senderId,
    receiverId,
    houseId,
    createdAt,
  });
}
