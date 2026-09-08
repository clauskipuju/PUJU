import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../../firebase";
import { logFirebaseError } from "../firebaseError";
import {
  BROADCAST_WRITE_BATCH_SIZE,
  BROADCAST_NOTIFICATION_SOURCE,
  authorizeAdminCallable,
  broadcastNotificationDocId,
  buildBroadcastNotificationFields,
  getBroadcastRecipientRole,
  getBroadcastRecipientScope,
  planBroadcastNotifications,
  validateBroadcastInput,
} from "../../../functions/lib/policy.js";

export function buildInAppBroadcastHistoryFields({
  adminUid,
  title,
  message,
  type,
  recipient,
  inAppCount = 0,
  recipientIds = [],
} = {}) {
  const ids = [
    ...new Set(
      (Array.isArray(recipientIds) ? recipientIds : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    ),
  ];
  const count = ids.length || Math.max(0, Number(inAppCount) || 0);
  const fields = {
    adminUid: String(adminUid || "").trim(),
    title,
    message,
    type,
    recipient,
    recipientScope: getBroadcastRecipientScope(recipient),
    recipientCount: count,
    inAppCount: count,
    status: "sent",
  };
  if (ids.length > 0) {
    fields.recipientIds = ids;
  }
  return fields;
}

export function planInAppBroadcastWrites({
  broadcastId,
  historyFields,
  notifications = [],
  batchSize = BROADCAST_WRITE_BATCH_SIZE,
} = {}) {
  const id = String(broadcastId || "").trim();
  const size = Math.max(1, Number(batchSize) || BROADCAST_WRITE_BATCH_SIZE);
  const notificationDocs = (notifications || []).map((item) => ({
    id: broadcastNotificationDocId(id, item.userId),
    data: item,
  }));
  const firstCapacity = Math.max(0, size - 1);
  const batches = [
    {
      broadcast: { id, data: historyFields },
      notifications: notificationDocs.slice(0, firstCapacity),
    },
  ];

  for (let index = firstCapacity; index < notificationDocs.length; index += size) {
    batches.push({
      broadcast: null,
      notifications: notificationDocs.slice(index, index + size),
    });
  }

  return batches;
}

export function broadcastSendMessageKey(reason) {
  if (reason === "unauthenticated") {
    return "admin.broadcast.needSignIn";
  }
  if (reason === "permission-denied") {
    return "admin.broadcast.needAdmin";
  }
  if (reason === "title_required") {
    return "admin.broadcast.needTitle";
  }
  if (reason === "message_required") {
    return "admin.broadcast.needMessage";
  }
  if (reason === "invalid_recipient") {
    return "admin.broadcast.invalidRecipients";
  }
  if (reason === "no_recipients") {
    return "admin.broadcast.noRecipients";
  }
  if (reason === "missing_broadcast") {
    return "admin.broadcast.missing";
  }
  return "admin.broadcast.sendFail";
}

export function mapUsersForBroadcast(docs = []) {
  return docs.map((item) => {
    const data = typeof item.data === "function" ? item.data() : item;
    const id = String(item.id || data?.uid || "").trim();
    return {
      ...data,
      id,
      uid: String(data?.uid || id).trim(),
    };
  });
}

export async function listBroadcastRecipientUsers(dbImpl, recipient) {
  const usersRef = collection(dbImpl, "users");
  const role = getBroadcastRecipientRole(recipient);
  const snap = await getDocs(
    role ? query(usersRef, where("role", "==", role)) : usersRef
  );
  return mapUsersForBroadcast(snap.docs);
}

export async function commitInAppBroadcastBatches({
  db: dbImpl,
  batches = [],
  writeBatchImpl = writeBatch,
  timestampImpl = serverTimestamp,
} = {}) {
  let written = 0;

  for (const batchPlan of batches) {
    const batch = writeBatchImpl(dbImpl);
    if (batchPlan.broadcast) {
      batch.set(doc(dbImpl, "broadcasts", batchPlan.broadcast.id), {
        ...batchPlan.broadcast.data,
        createdAt: timestampImpl(),
      });
      written += 1;
    }
    for (const item of batchPlan.notifications || []) {
      batch.set(doc(dbImpl, "notifications", item.id), {
        ...item.data,
        createdAt: timestampImpl(),
      });
      written += 1;
    }
    await batch.commit();
  }

  return { written };
}

export async function sendInAppAdminBroadcast({
  title,
  message,
  type,
  recipient,
  db: dbImpl = db,
  authUser,
  getTokenResult,
  listUsers = listBroadcastRecipientUsers,
  commitBatches = commitInAppBroadcastBatches,
  broadcastId,
} = {}) {
  const user = authUser || auth.currentUser;
  if (!user?.uid) {
    return { ok: false, reason: "unauthenticated" };
  }

  let tokenClaims = {};
  try {
    const tokenResult = getTokenResult
      ? await getTokenResult()
      : await user.getIdTokenResult();
    tokenClaims = tokenResult?.claims || {};
  } catch (error) {
    logFirebaseError("admin.broadcast.token", error);
    return { ok: false, reason: "permission-denied", error };
  }

  const parsed = validateBroadcastInput({ title, message, type, recipient });
  if (!parsed.ok) {
    return parsed;
  }

  let users = [];
  try {
    users = await listUsers(dbImpl, parsed.recipient);
  } catch (error) {
    logFirebaseError("admin.broadcast.listUsers", error);
    return { ok: false, reason: "firestore", error };
  }

  const planned = planBroadcastNotifications({
    auth: {
      uid: user.uid,
      token: {
        ...tokenClaims,
        admin: tokenClaims.admin === true,
        email_verified:
          tokenClaims.email_verified === true || user.emailVerified === true,
      },
    },
    data: parsed,
    users,
    broadcastId: "pending",
  });
  if (!planned.ok) {
    return {
      ok: false,
      reason: planned.code || planned.reason || "permission-denied",
    };
  }

  if (planned.recipientIds.length === 0) {
    return { ok: false, reason: "no_recipients" };
  }

  const nextBroadcastId =
    String(broadcastId || "").trim() || doc(collection(dbImpl, "broadcasts")).id;
  const notifications = planned.recipientIds.map((userId) =>
    buildBroadcastNotificationFields({
      userId,
      title: parsed.title,
      message: parsed.message,
      type: parsed.type,
      broadcastId: nextBroadcastId,
    })
  );
  const historyFields = buildInAppBroadcastHistoryFields({
    adminUid: user.uid,
    title: parsed.title,
    message: parsed.message,
    type: parsed.type,
    recipient: parsed.recipient,
    inAppCount: notifications.length,
    recipientIds: planned.recipientIds,
  });
  const batches = planInAppBroadcastWrites({
    broadcastId: nextBroadcastId,
    historyFields,
    notifications,
  });

  try {
    await commitBatches({ db: dbImpl, batches });
  } catch (error) {
    logFirebaseError("admin.broadcast.commit", error);
    return { ok: false, reason: "firestore", error };
  }

  return {
    ok: true,
    data: {
      broadcastId: nextBroadcastId,
      recipientCount: notifications.length,
      recipient: parsed.recipient,
    },
  };
}

async function requireAdminUser({ authUser, getTokenResult }) {
  const user = authUser || auth.currentUser;
  if (!user?.uid) {
    return { ok: false, reason: "unauthenticated" };
  }

  let tokenClaims = {};
  try {
    const tokenResult = getTokenResult
      ? await getTokenResult()
      : await user.getIdTokenResult();
    tokenClaims = tokenResult?.claims || {};
  } catch (error) {
    logFirebaseError("admin.broadcast.token", error);
    return { ok: false, reason: "permission-denied", error };
  }

  const authz = authorizeAdminCallable({
    auth: {
      uid: user.uid,
      token: {
        ...tokenClaims,
        admin: tokenClaims.admin === true,
        email_verified:
          tokenClaims.email_verified === true || user.emailVerified === true,
      },
    },
  });
  if (!authz.ok) {
    return { ok: false, reason: authz.code || "permission-denied" };
  }
  return { ok: true, user };
}

export function planBroadcastEditWrites({
  broadcastId,
  recipientIds = [],
  title,
  message,
  type,
} = {}) {
  const id = String(broadcastId || "").trim();
  const ids = (recipientIds || []).map((item) => String(item || "").trim()).filter(Boolean);
  return {
    broadcastId: id,
    notificationIds: ids.map((userId) => broadcastNotificationDocId(id, userId)),
    fields: { title, message, type },
  };
}

export async function listBroadcastNotificationIds({
  db: dbImpl,
  broadcastId,
  recipientIds = [],
} = {}) {
  const id = String(broadcastId || "").trim();
  const fromRecipients = [
    ...new Set(
      (Array.isArray(recipientIds) ? recipientIds : [])
        .map((item) => String(item || "").trim())
        .filter(Boolean)
    ),
  ].map((userId) => broadcastNotificationDocId(id, userId));

  if (fromRecipients.length > 0) {
    return fromRecipients;
  }

  if (!id || !dbImpl) {
    return [];
  }

  const snap = await getDocs(
    query(
      collection(dbImpl, "notifications"),
      where("source", "==", BROADCAST_NOTIFICATION_SOURCE),
      where("broadcastId", "==", id)
    )
  );
  return snap.docs.map((item) => item.id);
}

export async function updateInAppAdminBroadcast({
  broadcastId,
  title,
  message,
  type,
  db: dbImpl = db,
  authUser,
  getTokenResult,
  timestampImpl = serverTimestamp,
} = {}) {
  const admin = await requireAdminUser({ authUser, getTokenResult });
  if (!admin.ok) {
    return admin;
  }

  const parsed = validateBroadcastInput({ title, message, type, recipient: "all" });
  if (!parsed.ok) {
    return parsed;
  }

  const id = String(broadcastId || "").trim();
  if (!id) {
    return { ok: false, reason: "missing_broadcast" };
  }

  let existing;
  try {
    existing = await getDoc(doc(dbImpl, "broadcasts", id));
  } catch (error) {
    logFirebaseError("admin.broadcast.get", error);
    return { ok: false, reason: "firestore", error };
  }
  if (!existing.exists()) {
    return { ok: false, reason: "missing_broadcast" };
  }

  const recipientIds = Array.isArray(existing.data()?.recipientIds)
    ? existing.data().recipientIds
    : [];
  let notificationIds = [];
  try {
    notificationIds = await listBroadcastNotificationIds({
      db: dbImpl,
      broadcastId: id,
      recipientIds,
    });
  } catch (error) {
    logFirebaseError("admin.broadcast.listNotifications", error);
    notificationIds = planBroadcastEditWrites({
      broadcastId: id,
      recipientIds,
      title: parsed.title,
      message: parsed.message,
      type: parsed.type,
    }).notificationIds;
  }
  const plan = {
    broadcastId: id,
    notificationIds,
    fields: { title: parsed.title, message: parsed.message, type: parsed.type },
  };

  try {
    await updateDoc(doc(dbImpl, "broadcasts", id), {
      title: parsed.title,
      message: parsed.message,
      type: parsed.type,
      updatedAt: timestampImpl(),
      updatedBy: admin.user.uid,
    });
    for (const notificationId of plan.notificationIds) {
      try {
        await updateDoc(doc(dbImpl, "notifications", notificationId), {
          title: parsed.title,
          message: parsed.message,
          type: parsed.type,
        });
      } catch (error) {
        if (String(error?.code || "") !== "not-found") {
          throw error;
        }
      }
    }
  } catch (error) {
    logFirebaseError("admin.broadcast.update", error);
    return { ok: false, reason: "firestore", error };
  }

  return { ok: true, data: { broadcastId: id, updatedCount: plan.notificationIds.length } };
}

export async function deleteInAppAdminBroadcast({
  broadcastId,
  db: dbImpl = db,
  authUser,
  getTokenResult,
} = {}) {
  const admin = await requireAdminUser({ authUser, getTokenResult });
  if (!admin.ok) {
    return admin;
  }

  const id = String(broadcastId || "").trim();
  if (!id) {
    return { ok: false, reason: "missing_broadcast" };
  }

  let existing;
  try {
    existing = await getDoc(doc(dbImpl, "broadcasts", id));
  } catch (error) {
    logFirebaseError("admin.broadcast.get", error);
    return { ok: false, reason: "firestore", error };
  }
  if (!existing.exists()) {
    return { ok: false, reason: "missing_broadcast" };
  }

  const recipientIds = Array.isArray(existing.data()?.recipientIds)
    ? existing.data().recipientIds
    : [];
  let notificationIds = [];
  try {
    notificationIds = await listBroadcastNotificationIds({
      db: dbImpl,
      broadcastId: id,
      recipientIds,
    });
  } catch (error) {
    logFirebaseError("admin.broadcast.listNotifications", error);
    notificationIds = recipientIds
      .map((userId) => broadcastNotificationDocId(id, userId))
      .filter(Boolean);
  }

  try {
    for (let index = 0; index < notificationIds.length; index += BROADCAST_WRITE_BATCH_SIZE) {
      const chunk = notificationIds.slice(index, index + BROADCAST_WRITE_BATCH_SIZE);
      const batch = writeBatch(dbImpl);
      chunk.forEach((notificationId) => {
        batch.delete(doc(dbImpl, "notifications", notificationId));
      });
      await batch.commit();
    }
    await deleteDoc(doc(dbImpl, "broadcasts", id));
  } catch (error) {
    logFirebaseError("admin.broadcast.delete", error);
    return { ok: false, reason: "firestore", error };
  }

  return { ok: true, data: { broadcastId: id, deletedCount: notificationIds.length } };
}
