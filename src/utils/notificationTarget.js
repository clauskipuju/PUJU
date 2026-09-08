import { buildConversationId } from "./conversationId";

function text(value) {
  return String(value || "").trim();
}

/**
 * Resolve where a notification click should go using existing fields only.
 * Does not invent new identifiers or collections.
 */
export function resolveNotificationTarget(notification) {
  if (!notification) {
    return { to: null, kind: "none" };
  }

  const conversationId = text(notification.conversationId);
  if (conversationId) {
    return { to: `/chat/${conversationId}`, kind: "conversation" };
  }

  const houseId = text(notification.houseId);
  const ownerId = text(notification.ownerId);
  const tenantId = text(notification.tenantId);
  const agentId = text(notification.agentId);

  if (houseId && ownerId && (tenantId || agentId)) {
    try {
      return {
        to: `/chat/${buildConversationId(
          houseId,
          ownerId,
          tenantId || agentId,
          agentId ? "agent" : "tenant"
        )}`,
        kind: "conversation",
      };
    } catch {
      // Fall through to other existing fields.
    }
  }

  if (notification.type === "offer" || text(notification.requestId)) {
    return { to: "/house-offers", kind: "offer" };
  }

  return { to: null, kind: "none" };
}
