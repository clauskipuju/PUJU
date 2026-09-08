import {
  PARTICIPANT_TYPES,
  buildConversationId,
  participantTypeFromRole,
} from "./conversationId";

export const GOLD_HOUSE_ID = "H1";
export const GOLD_OWNER_ID = "O1";

export function goldContactList() {
  const tenants = Array.from({ length: 18 }, (_, index) => ({
    uid: `T${index + 1}`,
    role: "Mpangaji",
    participantType: PARTICIPANT_TYPES.TENANT,
  }));
  const owners = Array.from({ length: 5 }, (_, index) => ({
    uid: `O${index + 2}`,
    role: "Mmiliki wa Nyumba",
    participantType: participantTypeFromRole("Mmiliki wa Nyumba"),
  }));
  const agents = Array.from({ length: 6 }, (_, index) => ({
    uid: `A${index + 1}`,
    role: "Dalali",
    participantType: PARTICIPANT_TYPES.AGENT,
  }));

  return [...tenants, ...owners, ...agents];
}

export function goldConversationForContact(contact, houseId = GOLD_HOUSE_ID, ownerId = GOLD_OWNER_ID) {
  const isAgent = contact.participantType === PARTICIPANT_TYPES.AGENT;
  return {
    conversationId: buildConversationId(
      houseId,
      ownerId,
      contact.uid,
      contact.participantType
    ),
    houseId,
    ownerId,
    tenantId: isAgent ? "" : contact.uid,
    agentId: isAgent ? contact.uid : "",
    participantType: contact.participantType,
    uniqueMessage: `MESSAGE_${contact.uid}`,
  };
}

export function goldConversations(houseId = GOLD_HOUSE_ID, ownerId = GOLD_OWNER_ID) {
  return goldContactList().map((contact) =>
    goldConversationForContact(contact, houseId, ownerId)
  );
}

export function highVolumeContactList({
  tenants = 100,
  owners = 50,
  agents = 50,
} = {}) {
  const tenantContacts = Array.from({ length: tenants }, (_, index) => ({
    uid: `HV_T${index + 1}`,
    role: "Mpangaji",
    participantType: PARTICIPANT_TYPES.TENANT,
  }));
  const ownerContacts = Array.from({ length: owners }, (_, index) => ({
    uid: `HV_O${index + 1}`,
    role: "Mmiliki wa Nyumba",
    participantType: participantTypeFromRole("Mmiliki wa Nyumba"),
  }));
  const agentContacts = Array.from({ length: agents }, (_, index) => ({
    uid: `HV_A${index + 1}`,
    role: "Dalali",
    participantType: PARTICIPANT_TYPES.AGENT,
  }));

  return [...tenantContacts, ...ownerContacts, ...agentContacts];
}

export function highVolumeConversations(
  counts,
  houseId = "HVH1",
  ownerId = "HVO1"
) {
  return highVolumeContactList(counts).map((contact) =>
    goldConversationForContact(contact, houseId, ownerId)
  );
}
