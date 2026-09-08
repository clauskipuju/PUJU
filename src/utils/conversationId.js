export const CONVERSATION_ID_SEPARATOR = "__";
const SEPARATOR = CONVERSATION_ID_SEPARATOR;

export const PARTICIPANT_TYPES = {
  TENANT: "tenant",
  AGENT: "agent",
};

export const CHAT_MESSAGE_PAGE_SIZE = 50;
export const CONVERSATION_LIST_PAGE_SIZE = 100;

function emptyParsed({ isLegacy = false, invalid = true, houseId = null } = {}) {
  return {
    houseId,
    ownerId: null,
    tenantId: null,
    agentId: null,
    participantType: null,
    counterpartyId: null,
    isLegacy,
    invalid,
  };
}

export function normalizeParticipantType(value) {
  return value === PARTICIPANT_TYPES.AGENT
    ? PARTICIPANT_TYPES.AGENT
    : PARTICIPANT_TYPES.TENANT;
}

export function participantTypeFromRole(role) {
  const normalized = String(role || "")
    .trim()
    .toLowerCase();

  if (
    normalized === "dalali" ||
    normalized === "agent" ||
    normalized === "property agent" ||
    normalized === "propertyagent" ||
    normalized === "property_agent"
  ) {
    return PARTICIPANT_TYPES.AGENT;
  }

  return PARTICIPANT_TYPES.TENANT;
}

export function getConversationCounterpartyId(conversationData) {
  if (!conversationData) {
    return "";
  }

  if (conversationData.agentId) {
    return conversationData.agentId;
  }

  return conversationData.tenantId || "";
}

/**
 * Deterministic conversation ID: houseId + ownerId + counterparty.
 * Tenant threads keep the existing 3-part id so current chats stay reachable.
 * Agent threads add an `agent` marker so they never collide with a tenant
 * thread for the same houseId.
 */
export function buildConversationId(
  houseId,
  ownerId,
  counterpartyId,
  participantType = PARTICIPANT_TYPES.TENANT
) {
  if (!houseId || !ownerId || !counterpartyId) {
    throw new Error(
      "buildConversationId requires houseId, ownerId, and counterpartyId"
    );
  }

  const type = normalizeParticipantType(participantType);
  if (type === PARTICIPANT_TYPES.AGENT) {
    return `${houseId}${SEPARATOR}${ownerId}${SEPARATOR}agent${SEPARATOR}${counterpartyId}`;
  }

  return `${houseId}${SEPARATOR}${ownerId}${SEPARATOR}${counterpartyId}`;
}

/**
 * Legacy conversations used the house ID alone as the document ID.
 */
export function isLegacyConversationId(conversationId) {
  return (
    typeof conversationId === "string" &&
    conversationId.length > 0 &&
    !conversationId.includes(SEPARATOR)
  );
}

/**
 * Parse a conversation ID into its parts.
 */
export function parseConversationId(conversationId) {
  if (!conversationId) {
    return emptyParsed();
  }

  if (isLegacyConversationId(conversationId)) {
    return {
      ...emptyParsed({ isLegacy: true, invalid: false, houseId: conversationId }),
    };
  }

  const parts = conversationId.split(SEPARATOR);

  if (parts.some((part) => !part)) {
    return emptyParsed();
  }

  // Only the agent marker is a valid 4-part id.
  // H1__O1__tenant__T1 is not canonical and must not parse as a tenant thread.
  if (parts.length === 4) {
    if (parts[2] !== PARTICIPANT_TYPES.AGENT) {
      return emptyParsed();
    }

    const counterpartyId = parts[3];
    return {
      houseId: parts[0],
      ownerId: parts[1],
      tenantId: "",
      agentId: counterpartyId,
      participantType: PARTICIPANT_TYPES.AGENT,
      counterpartyId,
      isLegacy: false,
      invalid: false,
    };
  }

  if (parts.length !== 3) {
    return emptyParsed();
  }

  return {
    houseId: parts[0],
    ownerId: parts[1],
    tenantId: parts[2],
    agentId: "",
    participantType: PARTICIPANT_TYPES.TENANT,
    counterpartyId: parts[2],
    isLegacy: false,
    invalid: false,
  };
}

/**
 * Returns true when the user is owner, tenant, or agent on the conversation.
 * houseId alone is never enough.
 */
export function isConversationParticipant(userId, conversationData) {
  if (!userId || !conversationData) {
    return false;
  }

  return (
    userId === conversationData.ownerId ||
    Boolean(conversationData.tenantId && userId === conversationData.tenantId) ||
    Boolean(conversationData.agentId && userId === conversationData.agentId)
  );
}

/**
 * Show a conversation in the list for a user who previously deleted it
 * only when there is new activity after their deletedAt timestamp.
 */
export function shouldShowConversationInList(
  conversationData,
  userId
) {
  if (!conversationData || !userId) {
    return false;
  }

  if (!conversationData.deletedFor?.includes(userId)) {
    return true;
  }

  const deletedAt =
    conversationData.deletedAt?.[userId];
  const lastMessageTime =
    conversationData.lastMessageTime;

  if (
    !deletedAt?.toDate ||
    !lastMessageTime?.toDate
  ) {
    return false;
  }

  return (
    lastMessageTime.toDate() > deletedAt.toDate()
  );
}

/**
 * Whether an unread message should count for the current user,
 * respecting per-user delete-for-me and deletedAt cutoffs.
 */
export function shouldCountUnreadMessage(
  messageData,
  conversationData,
  userId
) {
  if (!messageData || !conversationData || !userId) {
    return false;
  }

  if (messageData.deletedFor?.includes(userId)) {
    return false;
  }

  const deletedAt =
    conversationData.deletedAt?.[userId];
  const userDeletedChat =
    conversationData.deletedFor?.includes(userId);

  if (
    userDeletedChat &&
    deletedAt?.toDate &&
    messageData.createdAt?.toDate
  ) {
    return (
      messageData.createdAt.toDate() >
      deletedAt.toDate()
    );
  }

  if (userDeletedChat) {
    return false;
  }

  if (
    deletedAt?.toDate &&
    messageData.createdAt?.toDate
  ) {
    return (
      messageData.createdAt.toDate() >
      deletedAt.toDate()
    );
  }

  return true;
}

/**
 * Returns true when the user matches the parsed composite ID participants.
 */
export function isUserInParsedConversation(userId, parsed) {
  if (!userId || !parsed || parsed.invalid) {
    return false;
  }

  if (parsed.isLegacy) {
    return false;
  }

  return userId === parsed.ownerId || userId === parsed.counterpartyId;
}

export function isPermissionDeniedError(error) {
  const code = String(error?.code || "");
  return (
    code === "permission-denied" ||
    code === "firestore/permission-denied"
  );
}

/**
 * Firebase Auth UIDs are opaque strings. Names, emails, and phones are not.
 */
export function isPlausibleAuthUid(value) {
  if (typeof value !== "string") {
    return false;
  }

  const id = value.trim();

  if (!id) {
    return false;
  }

  if (id.includes("@") || /\s/.test(id)) {
    return false;
  }

  if (/^[0-9+()\-]{7,20}$/.test(id)) {
    return false;
  }

  return true;
}

export function validateConversationStart({
  currentUserId,
  houseId,
  ownerId,
  tenantId,
  agentId,
  participantType,
}) {
  const type = normalizeParticipantType(participantType);
  const counterpartyId =
    type === PARTICIPANT_TYPES.AGENT
      ? agentId || tenantId
      : tenantId || agentId;
  const missingCounterpartyReason =
    type === PARTICIPANT_TYPES.AGENT ? "missing_agent" : "missing_tenant";

  if (!currentUserId) {
    return { ok: false, reason: "unauthenticated" };
  }

  if (!houseId) {
    return { ok: false, reason: "missing_house" };
  }

  if (!ownerId) {
    return { ok: false, reason: "missing_owner" };
  }

  if (!isPlausibleAuthUid(ownerId)) {
    return { ok: false, reason: "missing_owner" };
  }

  if (!counterpartyId) {
    return { ok: false, reason: missingCounterpartyReason };
  }

  if (!isPlausibleAuthUid(counterpartyId)) {
    return { ok: false, reason: missingCounterpartyReason };
  }

  if (ownerId === counterpartyId) {
    return { ok: false, reason: "same_participant" };
  }

  if (currentUserId !== ownerId && currentUserId !== counterpartyId) {
    return { ok: false, reason: "not_participant" };
  }

  const tenantField = type === PARTICIPANT_TYPES.AGENT ? "" : counterpartyId;
  const agentField = type === PARTICIPANT_TYPES.AGENT ? counterpartyId : "";

  return {
    ok: true,
    reason: null,
    houseId,
    ownerId,
    tenantId: tenantField,
    agentId: agentField,
    participantType: type,
    counterpartyId,
    conversationId: buildConversationId(houseId, ownerId, counterpartyId, type),
  };
}

export function buildConversationIdentityData({
  houseId,
  ownerId,
  tenantId = "",
  agentId = "",
  participantType = PARTICIPANT_TYPES.TENANT,
}) {
  const type = normalizeParticipantType(participantType);
  const isAgent = type === PARTICIPANT_TYPES.AGENT;
  return {
    houseId,
    ownerId,
    tenantId: isAgent ? "" : tenantId,
    agentId: isAgent ? agentId : "",
    participantType: type,
  };
}

export function canonicalConversationIdFromFields(fields) {
  const identity = buildConversationIdentityData(fields || {});
  const counterpartyId = identity.agentId || identity.tenantId;
  return buildConversationId(
    identity.houseId,
    identity.ownerId,
    counterpartyId,
    identity.participantType
  );
}

export function isCanonicalConversationId(conversationId, fields) {
  if (!conversationId || !fields) {
    return false;
  }

  try {
    return conversationId === canonicalConversationIdFromFields(fields);
  } catch {
    return false;
  }
}

export function buildConversationCreateData({
  houseId,
  ownerId,
  tenantId = "",
  agentId = "",
  participantType = PARTICIPANT_TYPES.TENANT,
  createdAt,
  updatedAt,
  lastMessageTime,
  counterpartyKind,
}) {
  const data = {
    ...buildConversationIdentityData({
      houseId,
      ownerId,
      tenantId,
      agentId,
      participantType,
    }),
    createdAt,
    updatedAt,
    lastMessageTime: lastMessageTime || updatedAt || createdAt,
  };

  if (counterpartyKind) {
    data.counterpartyKind = counterpartyKind;
  }

  return data;
}

export function isAbsentConversationError(error) {
  const code = String(error?.code || "");
  return (
    code === "not-found" ||
    code === "firestore/not-found" ||
    isPermissionDeniedError(error)
  );
}

export async function ensureConversationDocument(
  setDoc,
  conversationRef,
  fields,
  _serverTimestamp
) {
  if (!conversationRef) {
    throw new Error("ensureConversationDocument requires a conversation ref");
  }

  const houseId = fields?.houseId;
  const ownerId = fields?.ownerId;
  const participantType = normalizeParticipantType(fields?.participantType);
  const isAgent = participantType === PARTICIPANT_TYPES.AGENT;
  const tenantId = isAgent ? "" : fields?.tenantId;
  const agentId = isAgent ? fields?.agentId || fields?.tenantId : "";
  const counterpartyId = isAgent ? agentId : tenantId;

  if (!houseId || !ownerId || !counterpartyId) {
    throw new Error(
      "ensureConversationDocument requires houseId, ownerId, and a counterparty"
    );
  }

  if (ownerId === counterpartyId) {
    throw new Error("Owner and counterparty cannot be the same user");
  }

  const identity = buildConversationIdentityData({
    houseId,
    ownerId,
    tenantId,
    agentId,
    participantType,
  });

  try {
    await setDoc(conversationRef, identity, { merge: true });
  } catch (error) {
    if (error && typeof error === "object") {
      error.pujuOperation = "setDoc.conversations";
      error.pujuPayload = {
        houseId,
        ownerId,
        tenantId,
        agentId,
        participantType,
        conversationId: conversationRef.id,
      };
    }
    throw error;
  }
}

export async function createConversationDocument(
  setDoc,
  conversationRef,
  fields,
  serverTimestamp
) {
  if (!conversationRef) {
    throw new Error("createConversationDocument requires a conversation ref");
  }

  const identity = buildConversationIdentityData(fields);
  const timestamp = serverTimestamp ? serverTimestamp() : null;

  try {
    await setDoc(
      conversationRef,
      buildConversationCreateData({
        ...identity,
        createdAt: timestamp,
        updatedAt: timestamp,
        lastMessageTime: timestamp,
        counterpartyKind: fields?.counterpartyKind,
      }),
      { merge: true }
    );
  } catch (error) {
    if (error && typeof error === "object") {
      error.pujuOperation = "setDoc.conversations.create";
      error.pujuPayload = {
        ...identity,
        conversationId: conversationRef.id,
      };
    }
    throw error;
  }
}

export async function openExistingConversation(updateDoc, conversationRef, fields) {
  if (typeof updateDoc !== "function" || !conversationRef) {
    return false;
  }

  try {
    await updateDoc(
      conversationRef,
      buildConversationIdentityData(fields)
    );
    return true;
  } catch (error) {
    if (isAbsentConversationError(error)) {
      return false;
    }
    throw error;
  }
}

/**
 * Open an existing conversation without touching activity timestamps.
 * Create only when the document is missing, and only then set createdAt /
 * updatedAt / lastMessageTime.
 */
export async function startParticipantConversation({
  setDoc,
  updateDoc,
  doc,
  db,
  serverTimestamp,
  houseId,
  ownerId,
  tenantId,
  agentId,
  participantType,
  currentUserId,
  extraCreateFields = {},
}) {
  const validation = validateConversationStart({
    currentUserId,
    houseId,
    ownerId,
    tenantId,
    agentId,
    participantType,
  });

  if (!validation.ok) {
    const error = new Error(validation.reason);
    error.code =
      validation.reason === "not_participant"
        ? "permission-denied"
        : "invalid-argument";
    error.pujuOperation = "validateConversationStart";
    error.pujuReason = validation.reason;
    error.pujuPayload = {
      houseId: houseId || "",
      ownerId: ownerId || "",
      tenantId: tenantId || "",
      agentId: agentId || "",
      participantType: normalizeParticipantType(participantType),
    };
    throw error;
  }

  const conversationRef = doc(db, "conversations", validation.conversationId);
  const fields = {
    houseId: validation.houseId,
    ownerId: validation.ownerId,
    tenantId: validation.tenantId,
    agentId: validation.agentId,
    participantType: validation.participantType,
    ...(extraCreateFields?.counterpartyKind
      ? { counterpartyKind: extraCreateFields.counterpartyKind }
      : {}),
  };

  const existing = await openExistingConversation(
    updateDoc,
    conversationRef,
    fields
  );

  if (!existing) {
    try {
      await createConversationDocument(
        setDoc,
        conversationRef,
        fields,
        serverTimestamp
      );
    } catch (error) {
      // Document exists; rules freeze timestamps on update. Treat as open.
      if (!isPermissionDeniedError(error)) {
        throw error;
      }
    }
  }

  return {
    conversationId: validation.conversationId,
    ref: conversationRef,
    houseId: validation.houseId,
    ownerId: validation.ownerId,
    tenantId: validation.tenantId,
    agentId: validation.agentId,
    participantType: validation.participantType,
    counterpartyId: validation.counterpartyId,
    initialized: !existing,
  };
}

export function resolveMessageReceiver(senderId, ownerId, tenantId, agentId) {
  const counterpartyId = tenantId || agentId;
  if (!senderId || !ownerId || !counterpartyId || ownerId === counterpartyId) {
    return null;
  }

  if (senderId === counterpartyId) {
    return ownerId;
  }

  if (senderId === ownerId) {
    return counterpartyId;
  }

  return null;
}

export function buildOutgoingMessage({
  text = "",
  imageUrl = "",
  senderId,
  receiverId,
  houseId,
  createdAt,
}) {
  return {
    text,
    imageUrl,
    senderId,
    receiverId,
    houseId,
    createdAt,
    deletedFor: [],
    read: false,
  };
}

export function isReceivedUnreadForMarkRead(messageData, userId) {
  return (
    Boolean(userId) &&
    messageData?.receiverId === userId &&
    messageData?.read !== true
  );
}

/**
 * Resolve which Firestore conversation document to use.
 *
 * Priority:
 * 1. Composite ID document (new format)
 * 2. Legacy houseId document (only if user is a participant)
 *
 * Does NOT migrate or delete legacy data.
 */
export async function resolveConversationDocument(
  db,
  getDoc,
  doc,
  conversationId,
  userId
) {
  const parsed = parseConversationId(conversationId);

  if (parsed.invalid) {
    return {
      authorized: false,
      ref: null,
      data: null,
      houseId: null,
      ownerId: null,
      tenantId: null,
      agentId: null,
      participantType: null,
      isLegacy: false,
      reason: "invalid_id",
    };
  }

  // ----- NEW FORMAT -----
  if (!parsed.isLegacy) {
    const participantFromId = isUserInParsedConversation(
      userId,
      parsed
    );

    if (!participantFromId) {
      return {
        authorized: false,
        ref: null,
        data: null,
        houseId: parsed.houseId,
        ownerId: parsed.ownerId,
        tenantId: parsed.tenantId,
        agentId: parsed.agentId,
        participantType: parsed.participantType,
        isLegacy: false,
        reason: "not_participant",
      };
    }

    if (parsed.ownerId === parsed.counterpartyId) {
      return {
        authorized: false,
        ref: null,
        data: null,
        houseId: parsed.houseId,
        ownerId: parsed.ownerId,
        tenantId: parsed.tenantId,
        agentId: parsed.agentId,
        participantType: parsed.participantType,
        isLegacy: false,
        reason: "same_participant",
      };
    }

    const compositeRef = doc(
      db,
      "conversations",
      conversationId
    );

    // Do not getDoc first. Missing conversations fail the current read rule
    // with permission-denied, which is not proof that the document is missing.
    return {
      authorized: true,
      ref: compositeRef,
      data: null,
      houseId: parsed.houseId,
      ownerId: parsed.ownerId,
      tenantId: parsed.tenantId,
      agentId: parsed.agentId,
      participantType: parsed.participantType,
      isLegacy: false,
      reason: null,
      isNew: true,
    };
  }

  // ----- LEGACY FORMAT (houseId only) -----
  const legacyRef = doc(
    db,
    "conversations",
    conversationId
  );

  const legacySnap = await getDoc(legacyRef);

  if (!legacySnap.exists()) {
    return {
      authorized: false,
      ref: legacyRef,
      data: null,
      houseId: conversationId,
      ownerId: null,
      tenantId: null,
      agentId: null,
      participantType: null,
      isLegacy: true,
      reason: "not_found",
    };
  }

  const data = legacySnap.data();

  if (!isConversationParticipant(userId, data)) {
    return {
      authorized: false,
      ref: legacyRef,
      data,
      houseId: data.houseId || conversationId,
      ownerId: data.ownerId,
      tenantId: data.tenantId,
      agentId: data.agentId || "",
      participantType: data.participantType || PARTICIPANT_TYPES.TENANT,
      isLegacy: true,
      reason: "not_participant",
    };
  }

  return {
    authorized: true,
    ref: legacyRef,
    data,
    houseId: data.houseId || conversationId,
    ownerId: data.ownerId,
    tenantId: data.tenantId,
    agentId: data.agentId || "",
    participantType: data.participantType || PARTICIPANT_TYPES.TENANT,
    isLegacy: true,
    isNew: false,
    reason: null,
  };
}
