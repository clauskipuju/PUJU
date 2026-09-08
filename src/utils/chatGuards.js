/**
 * Generation guard so in-flight snapshots cannot apply after
 * conversationId, account, or unmount changes.
 */
export function createGenerationGuard() {
  let generation = 0;

  return {
    bump() {
      generation += 1;
      return generation;
    },
    current() {
      return generation;
    },
    isStale(token) {
      return token !== generation;
    },
    isCurrent(token) {
      return token === generation;
    },
  };
}

export function emptyChatViewState() {
  return {
    messages: [],
    olderMessages: [],
    ownerId: "",
    ownerName: "",
    tenantId: "",
    agentId: "",
    tenantName: "",
    counterpartyKind: "",
    houseTitle: "",
    resolvedHouseId: "",
    conversationDocId: "",
    typingBy: "",
    selectedMessage: null,
    text: "",
    image: null,
    authorized: false,
    accessFailure: null,
  };
}

export function visibleConversationsForUser(conversations, ownerUid, currentUid) {
  if (!currentUid || ownerUid !== currentUid) {
    return [];
  }

  return Array.isArray(conversations) ? conversations : [];
}

export function mergeMessagePages(liveMessages, olderMessages) {
  const byId = new Map();

  for (const message of olderMessages || []) {
    if (message?.id) {
      byId.set(message.id, message);
    }
  }

  for (const message of liveMessages || []) {
    if (message?.id) {
      byId.set(message.id, message);
    }
  }

  return [...byId.values()].sort((left, right) => {
    const leftMs = left.createdAt?.toMillis
      ? left.createdAt.toMillis()
      : left.createdAt?.toDate
        ? left.createdAt.toDate().getTime()
        : Number(left.createdAt) || 0;
    const rightMs = right.createdAt?.toMillis
      ? right.createdAt.toMillis()
      : right.createdAt?.toDate
        ? right.createdAt.toDate().getTime()
        : Number(right.createdAt) || 0;
    return leftMs - rightMs;
  });
}

export function retainAgedOutLiveMessages(previousLive, nextLive, olderMessages) {
  const nextIds = new Set((nextLive || []).map((item) => item?.id).filter(Boolean));
  const agedOut = (previousLive || []).filter(
    (item) => item?.id && !nextIds.has(item.id)
  );

  if (agedOut.length === 0) {
    return olderMessages || [];
  }

  return mergeMessagePages([], [...(olderMessages || []), ...agedOut]);
}
