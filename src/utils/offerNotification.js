export function offerResponseDocId(requestId, ownerUid) {
  const request = String(requestId || "").trim();
  const owner = String(ownerUid || "").trim();
  if (!request || !owner) {
    return "";
  }
  return `${request}_${owner}`;
}

export function buildOfferNotificationFields({
  tenantId,
  requestId,
  houseId,
  houseTitle,
  ownerName,
} = {}) {
  return {
    userId: String(tenantId || "").trim(),
    requestId: String(requestId || "").trim(),
    houseId: String(houseId || "").trim(),
    title: "House Offer Mpya",
    message: `${ownerName || "Mwenye nyumba"} amekutumia offer ya ${
      houseTitle || "nyumba"
    }.`,
    type: "offer",
    read: false,
  };
}
