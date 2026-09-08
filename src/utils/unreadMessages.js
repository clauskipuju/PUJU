import { shouldCountUnreadMessage } from "./conversationId";

/**
 * A message counts as unread only when it was sent to the current user
 * and explicitly marked read: false. Missing `read` is legacy data and
 * is not counted (Firestore cannot query missing fields).
 */
export function isUnreadForCurrentUser(messageData, currentUserId) {
  if (!messageData || !currentUserId) {
    return false;
  }

  if (messageData.senderId === currentUserId) {
    return false;
  }

  return (
    messageData.receiverId === currentUserId &&
    messageData.read === false
  );
}

export function isParticipantConversation(conversationData, currentUserId) {
  if (!conversationData || !currentUserId) {
    return false;
  }

  return (
    conversationData.ownerId === currentUserId ||
    conversationData.tenantId === currentUserId ||
    conversationData.agentId === currentUserId
  );
}

export function filterParticipantConversations(
  conversationsById,
  currentUserId
) {
  const result = {};

  for (const [conversationId, data] of Object.entries(
    conversationsById || {}
  )) {
    if (isParticipantConversation(data, currentUserId)) {
      result[conversationId] = data;
    }
  }

  return result;
}

export function tallyUnreadMessages({
  messageDocs,
  currentUserId,
  conversationsById,
}) {
  const counts = {};
  let total = 0;

  for (const item of messageDocs || []) {
    const conversationId = item.conversationId;
    const data = item.data;

    if (!isUnreadForCurrentUser(data, currentUserId)) {
      continue;
    }

    if (!conversationId || !conversationsById?.[conversationId]) {
      continue;
    }

    if (
      !isParticipantConversation(
        conversationsById[conversationId],
        currentUserId
      )
    ) {
      continue;
    }

    if (
      !shouldCountUnreadMessage(
        data,
        conversationsById[conversationId],
        currentUserId
      )
    ) {
      continue;
    }

    counts[conversationId] = (counts[conversationId] || 0) + 1;
    total += 1;
  }

  return { total, counts };
}

/**
 * Incremental unread tracker: one listener per participant conversation.
 * Callers add/remove conversations without recreating unrelated listeners.
 */
export function createParticipantUnreadTracker({
  currentUserId,
  subscribeUnread,
  onChange,
}) {
  const listeners = new Map();
  const docsByConversation = {};
  const counts = {};
  let conversationsById = {};

  function publish() {
    const total = Object.values(counts).reduce(
      (sum, count) => sum + count,
      0
    );
    const next = { total, counts: { ...counts } };
    onChange?.(next);
    return next;
  }

  function retally(conversationId) {
    if (!conversationsById[conversationId]) {
      counts[conversationId] = 0;
      return;
    }

    const result = tallyUnreadMessages({
      messageDocs: docsByConversation[conversationId] || [],
      currentUserId,
      conversationsById,
    });

    counts[conversationId] = result.counts[conversationId] || 0;
  }

  function applyMessages(conversationId, messageDocs) {
    if (!listeners.has(conversationId) && !conversationsById[conversationId]) {
      return publish();
    }

    docsByConversation[conversationId] = messageDocs || [];
    retally(conversationId);
    return publish();
  }

  function syncConversations(nextConversationsById) {
    conversationsById = filterParticipantConversations(
      nextConversationsById,
      currentUserId
    );
    const nextIds = new Set(Object.keys(conversationsById));

    for (const existingId of [...listeners.keys()]) {
      if (nextIds.has(existingId)) {
        continue;
      }

      listeners.get(existingId)?.();
      listeners.delete(existingId);
      delete docsByConversation[existingId];
      delete counts[existingId];
    }

    for (const conversationId of nextIds) {
      retally(conversationId);

      if (listeners.has(conversationId)) {
        continue;
      }

      counts[conversationId] = counts[conversationId] || 0;
      const unsubscribe = subscribeUnread(
        conversationId,
        (messageDocs) => applyMessages(conversationId, messageDocs)
      );
      listeners.set(conversationId, unsubscribe || (() => {}));
    }

    if (nextIds.size === 0 && listeners.size === 0) {
      return publish();
    }

    return publish();
  }

  function dispose() {
    for (const unsubscribe of listeners.values()) {
      unsubscribe?.();
    }
    listeners.clear();
    for (const key of Object.keys(docsByConversation)) {
      delete docsByConversation[key];
    }
    for (const key of Object.keys(counts)) {
      delete counts[key];
    }
    conversationsById = {};
    return publish();
  }

  return {
    syncConversations,
    applyMessages,
    dispose,
    getListenerIds: () => [...listeners.keys()].sort(),
    getState: () => ({
      total: Object.values(counts).reduce((sum, count) => sum + count, 0),
      counts: { ...counts },
    }),
  };
}
