export const DELETE_ACCOUNT_CONFIRMATION = "DELETE";
export const MIN_PASSWORD_LENGTH = 8;
export const ACCOUNT_DELETE_BATCH_SIZE = 450;

export const OWNED_DATA_DELETE_QUERIES = [
  { collection: "favorites", field: "userId" },
  { collection: "notifications", field: "userId" },
  { collection: "requests", field: "tenantId" },
  { collection: "reviews", field: "userId" },
  { collection: "requestResponses", field: "tenantId" },
  { collection: "requestResponses", field: "ownerId" },
];

export const HOUSES_DELETE_ROLES = ["Mmiliki wa Nyumba", "Dalali"];

export function validatePasswordChange({
  currentPassword,
  newPassword,
  confirmPassword,
} = {}) {
  if (!String(currentPassword || "")) {
    return { ok: false, reason: "missing_current" };
  }

  if (!String(newPassword || "")) {
    return { ok: false, reason: "missing_new" };
  }

  if (String(newPassword).length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: "too_short" };
  }

  if (String(newPassword) !== String(confirmPassword || "")) {
    return { ok: false, reason: "mismatch" };
  }

  if (String(newPassword) === String(currentPassword)) {
    return { ok: false, reason: "same_as_current" };
  }

  return { ok: true, reason: null };
}

export function validateDeleteConfirmation(typedValue) {
  return String(typedValue || "").trim() === DELETE_ACCOUNT_CONFIRMATION;
}

export function canDeleteOwnedHouses(role) {
  return HOUSES_DELETE_ROLES.includes(role);
}

export function canDeleteOwnedDocument(data, field, uid) {
  return Boolean(uid && data && data[field] === uid);
}

export function chunkDeleteRefs(items, size = ACCOUNT_DELETE_BATCH_SIZE) {
  const list = Array.isArray(items) ? items : [];
  const chunks = [];
  const chunkSize = Math.max(1, size);

  for (let index = 0; index < list.length; index += chunkSize) {
    chunks.push(list.slice(index, index + chunkSize));
  }

  return chunks;
}
