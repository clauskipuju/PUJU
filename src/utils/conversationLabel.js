import { PARTICIPANT_TYPES, participantTypeFromRole } from "./conversationId.js";

export function counterpartyKindFromRole(role, { isAgent = false } = {}) {
  if (isAgent || participantTypeFromRole(role) === PARTICIPANT_TYPES.AGENT) {
    return "agent";
  }

  const normalized = String(role || "")
    .trim()
    .toLowerCase();

  if (
    normalized === "mmiliki wa nyumba" ||
    normalized === "owner" ||
    normalized === "mmiliki"
  ) {
    return "owner";
  }

  return "tenant";
}

export function conversationOtherPartyFallback({ conversation, viewerUid, t }) {
  const translate = typeof t === "function" ? t : (key) => key;
  const viewerIsListingOwner =
    Boolean(viewerUid) && viewerUid === conversation?.ownerId;

  if (!viewerIsListingOwner) {
    return translate("messages.owner");
  }

  if (
    conversation?.agentId ||
    conversation?.participantType === PARTICIPANT_TYPES.AGENT
  ) {
    return translate("messages.agent");
  }

  if (conversation?.counterpartyKind === "owner") {
    return translate("messages.owner");
  }

  return translate("messages.tenant");
}

export function conversationOtherPartyName({ conversation, viewerUid, t }) {
  const fallback = conversationOtherPartyFallback({
    conversation,
    viewerUid,
    t,
  });
  const viewerIsListingOwner =
    Boolean(viewerUid) && viewerUid === conversation?.ownerId;
  const name = viewerIsListingOwner
    ? String(conversation?.tenantName || "").trim()
    : String(conversation?.ownerName || "").trim();

  return name || fallback;
}
