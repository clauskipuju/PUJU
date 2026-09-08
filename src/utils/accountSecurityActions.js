import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../firebase";
import { logFirebaseError } from "./firebaseError";
import { clearLocalSessionId } from "./session";
import {
  OWNED_DATA_DELETE_QUERIES,
  canDeleteOwnedDocument,
  canDeleteOwnedHouses,
  chunkDeleteRefs,
  validateDeleteConfirmation,
  validatePasswordChange,
} from "./accountSecurity";

async function reauthenticateWithPassword(user, currentPassword) {
  if (!user?.email) {
    throw Object.assign(new Error("Missing email for re-authentication."), {
      code: "auth/invalid-credential",
    });
  }

  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  return user;
}

export async function changePasswordWithReauth({
  user,
  currentPassword,
  newPassword,
  confirmPassword,
} = {}) {
  const validation = validatePasswordChange({
    currentPassword,
    newPassword,
    confirmPassword,
  });

  if (!validation.ok) {
    return validation;
  }

  if (!user) {
    return { ok: false, reason: "unauthenticated" };
  }

  try {
    await reauthenticateWithPassword(user, currentPassword);
    await updatePassword(user, newPassword);
    return { ok: true, reason: null };
  } catch (error) {
    logFirebaseError("AccountSecurity.changePassword", error);
    return { ok: false, reason: "firebase", error };
  }
}

async function deleteMatchingDocs(collectionName, field, uid) {
  const snapshot = await getDocs(
    query(collection(db, collectionName), where(field, "==", uid))
  );

  const refs = snapshot.docs
    .filter((docSnap) => canDeleteOwnedDocument(docSnap.data(), field, uid))
    .map((docSnap) => docSnap.ref);

  for (const group of chunkDeleteRefs(refs)) {
    const batch = writeBatch(db);
    group.forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  return refs.length;
}

async function deleteOwnedFirestoreData(uid, role) {
  const deleted = {};

  for (const item of OWNED_DATA_DELETE_QUERIES) {
    try {
      deleted[`${item.collection}:${item.field}`] = await deleteMatchingDocs(
        item.collection,
        item.field,
        uid
      );
    } catch (error) {
      logFirebaseError(
        `AccountSecurity.delete.${item.collection}.${item.field}`,
        error
      );
    }
  }

  if (canDeleteOwnedHouses(role)) {
    try {
      deleted["houses:ownerId"] = await deleteMatchingDocs(
        "houses",
        "ownerId",
        uid
      );
    } catch (error) {
      logFirebaseError("AccountSecurity.delete.houses", error);
    }
  }

  for (const collectionName of ["users", "userPublic"]) {
    try {
      await deleteDoc(doc(db, collectionName, uid));
      deleted[collectionName] = 1;
    } catch (error) {
      logFirebaseError(`AccountSecurity.delete.${collectionName}`, error);
    }
  }

  return deleted;
}

export async function deleteCurrentAccount({
  user,
  currentPassword,
  confirmation,
  role,
} = {}) {
  if (!validateDeleteConfirmation(confirmation)) {
    return { ok: false, reason: "confirm_mismatch" };
  }

  if (!String(currentPassword || "")) {
    return { ok: false, reason: "missing_current" };
  }

  if (!user) {
    return { ok: false, reason: "unauthenticated" };
  }

  try {
    const freshUser = await reauthenticateWithPassword(user, currentPassword);
    await deleteOwnedFirestoreData(freshUser.uid, role);
    await deleteUser(freshUser);
    clearLocalSessionId(freshUser.uid);
    return { ok: true, reason: null };
  } catch (error) {
    logFirebaseError("AccountSecurity.deleteAccount", error);
    try {
      if (!auth.currentUser) {
        clearLocalSessionId(user.uid);
      }
    } catch {
      clearLocalSessionId(user.uid);
    }
    return { ok: false, reason: "firebase", error };
  }
}
