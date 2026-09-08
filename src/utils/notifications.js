import {
  addDoc,
  collection,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { logFirebaseError } from "./firebaseError";
import { buildOfferNotificationFields } from "./offerNotification.js";

export {
  buildOfferNotificationFields,
  offerResponseDocId,
} from "./offerNotification.js";

/**
 * Create a notification for the currently signed-in user only.
 */
export async function createSelfNotification({
  userId,
  title,
  message,
  type = "info",
}) {
  if (!userId || !title || !message) {
    return;
  }

  try {
    await addDoc(collection(db, "notifications"), {
      userId,
      title,
      message,
      type,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    logFirebaseError("notifications.createSelf", error);
  }
}

/**
 * Notify a tenant about a new house offer.
 * Rules require a matching requestResponses/{requestId}_{auth.uid} document
 * and an approved house owned by the sender.
 */
export async function notifyTenantOfOffer({
  tenantId,
  requestId,
  houseId,
  houseTitle,
  ownerName,
}) {
  const fields = buildOfferNotificationFields({
    tenantId,
    requestId,
    houseId,
    houseTitle,
    ownerName,
  });
  if (!fields.userId || !fields.requestId || !fields.houseId) {
    return;
  }

  try {
    await addDoc(collection(db, "notifications"), {
      ...fields,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    logFirebaseError("notifications.notifyTenantOfOffer", error);
  }
}
