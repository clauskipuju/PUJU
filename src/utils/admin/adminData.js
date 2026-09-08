import {
  addDoc,
  collection,
  getCountFromServer,
  query,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { buildAdminActivityRecord } from "./adminActivity";

export async function countQuery(q) {
  const snap = await getCountFromServer(q);
  return snap.data().count || 0;
}

export async function logAdminActivity({
  adminUid,
  action,
  targetUserId,
  targetPropertyId = "",
  metadata = {},
}) {
  const record = buildAdminActivityRecord({
    adminUid,
    action,
    targetUserId,
    targetPropertyId,
    metadata,
  });

  if (!record) {
    return;
  }

  await addDoc(collection(db, "adminActivity"), record);
}

export function usersCollection() {
  return collection(db, "users");
}

export function housesByOwnerQuery(ownerId) {
  return query(collection(db, "houses"), where("ownerId", "==", ownerId));
}
