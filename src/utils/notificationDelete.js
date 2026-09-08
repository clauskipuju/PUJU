import {
  describeFirestoreFailure,
  logFirebaseError,
} from "./firebaseError";

export const NOTIFICATION_OWNER_FIELD = "userId";
export const NOTIFICATION_DELETE_BATCH_SIZE = 450;

export function getNotificationOwnerId(notification) {
  if (!notification) {
    return "";
  }

  return String(notification[NOTIFICATION_OWNER_FIELD] || "").trim();
}

export function canDeleteNotification(notification, uid) {
  return Boolean(
    uid &&
      notification?.id &&
      getNotificationOwnerId(notification) === uid
  );
}

export function ownedNotificationIds(notifications, uid) {
  if (!uid || !Array.isArray(notifications)) {
    return [];
  }

  return notifications
    .filter((notification) => canDeleteNotification(notification, uid))
    .map((notification) => notification.id);
}

export function shouldShowDeleteAll(notifications) {
  return Array.isArray(notifications) && notifications.length > 0;
}

export function chunkIds(ids, size = NOTIFICATION_DELETE_BATCH_SIZE) {
  const list = Array.isArray(ids) ? ids : [];
  const chunks = [];
  const chunkSize = Math.max(1, size);

  for (let index = 0; index < list.length; index += chunkSize) {
    chunks.push(list.slice(index, index + chunkSize));
  }

  return chunks;
}

/**
 * Ignore latency-compensated snapshots so a rejected delete cannot
 * empty the UI and then restore the same documents a moment later.
 */
export function shouldApplyNotificationSnapshot(snapshot) {
  return Boolean(snapshot) && !snapshot.metadata?.hasPendingWrites;
}

export function mapNotificationDocs(docs) {
  return (docs || []).map((docItem) => ({
    id: docItem.id,
    ...docItem.data(),
  }));
}

export function ownedIdsFromServerDocs(docs, uid) {
  if (!uid || !Array.isArray(docs)) {
    return [];
  }

  return docs
    .filter((docItem) => {
      const data = typeof docItem?.data === "function" ? docItem.data() : docItem;
      return (
        docItem?.id &&
        data?.[NOTIFICATION_OWNER_FIELD] === uid
      );
    })
    .map((docItem) => docItem.id);
}

function attachOperation(error, operation) {
  if (error && typeof error === "object" && !error.pujuOperation) {
    error.pujuOperation = operation;
  }
  return error;
}

export function reportNotificationDeleteFailure(context, error, operation) {
  const tagged = attachOperation(error, operation);
  const logged = logFirebaseError(context, tagged);
  const failure = describeFirestoreFailure(tagged, operation);
  const isDev =
    typeof import.meta !== "undefined" && import.meta.env && import.meta.env.DEV;

  if (isDev) {
    console.error("[PUJU] Notification delete failed", {
      operation: failure.operation,
      code: failure.code,
      message: failure.message,
      kind: failure.kind,
    });
  }

  return {
    ...logged,
    ...failure,
  };
}
