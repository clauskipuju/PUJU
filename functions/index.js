import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2";
import {
  ADMIN_AUDIT_ACTIONS,
  BROADCAST_MIN_INTERVAL_MS,
  BROADCAST_USER_PAGE_SIZE,
  BROADCAST_WRITE_BATCH_SIZE,
  PRIVILEGED_MIN_INTERVAL_MS,
  authorizeAdminCallable,
  buildBroadcastNotificationFields,
  getBroadcastRecipientRole,
  getBroadcastRecipientScope,
  isEligibleBroadcastRecipient,
  validateBroadcastInput,
  validateSuspendInput,
} from "./lib/policy.js";
import { handleChatMessageCreated } from "./lib/chatNotifications.js";
import { loadAuthUsersByUid } from "./lib/broadcastEmail.js";
import { resolveMailerConfig } from "./lib/mailer.js";
import {
  buildAdminBroadcastHistoryRecord,
  planAdminBroadcastRecipients,
  resolveBroadcastEmailStatus,
  sendAdminBroadcastEmailsSafely,
} from "./lib/adminBroadcast.js";
import {
  PAYMENT_SETTINGS_COLLECTION,
  PAYMENT_SETTINGS_DOC,
  PAYMENTS_COLLECTION,
  SUBSCRIPTIONS_COLLECTION,
} from "./lib/payments/constants.js";
import { getServerPaymentProvider } from "./lib/payments/providers/serverRegistry.js";
import { evaluateListingContactAccess } from "./lib/payments/reveal.js";
import {
  DEFAULT_PAYMENT_SETTINGS,
  sanitizePublicPaymentSettings,
  validatePaymentSettingsUpdate,
} from "./lib/payments/settings.js";
import { requireHouseId, requirePaymentId } from "./lib/payments/validation.js";
import { buildPaymentSettingsAuditMetadata } from "./lib/payments/dashboard.js";
import {
  applyAdminSubscriptionExtension,
  canMarkPaymentRefunded,
  resolveAdminRefundKind,
  validateAdminExtensionInput,
  validateAdminRefundInput,
} from "./lib/payments/adminActions.js";
import { applyRefundToSubscription } from "./lib/payments/subscription.js";
import { isReusablePendingPayment, sanitizeCreatePaymentResponse } from "./lib/payments/checkout.js";
import {
  executeCreateTenantPayment,
  executeRefreshPaymentStatus,
  executeWebhookProcessing,
} from "./lib/payments/callableFlow.js";
import { PROVIDER_UNAVAILABLE } from "./lib/payments/constants.js";
import {
  CLICKPESA_FUNCTION_SECRETS,
  resolveClickpesaRuntimeEnv,
} from "./lib/payments/clickpesaSecretsBinding.js";
import { appCheckFunctionsOptions } from "./lib/payments/appCheckPolicy.js";

initializeApp();
setGlobalOptions({
  region: "us-central1",
  maxInstances: 10,
});

const db = getFirestore();
const auth = getAuth();
const appCheckOptions = appCheckFunctionsOptions(process.env);

const callableOptions = {
  cors: true,
  ...appCheckOptions,
};

/** Payment callables bind ClickPesa Secret Manager names (values unset until approved). */
const paymentCallableOptions = {
  ...callableOptions,
  secrets: CLICKPESA_FUNCTION_SECRETS,
};

const paymentHttpOptions = {
  cors: false,
  invoker: "public",
  region: "us-central1",
  secrets: CLICKPESA_FUNCTION_SECRETS,
};

function requireAdmin(request) {
  const result = authorizeAdminCallable({
    auth: request.auth,
    app: request.app,
    enforceAppCheck: appCheckOptions.enforceAppCheck,
  });

  if (result.ok) {
    return result.uid;
  }

  if (result.code === "unauthenticated") {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  if (result.code === "failed-precondition") {
    throw new HttpsError("failed-precondition", "App Check required.");
  }
  throw new HttpsError("permission-denied", "Admin access required.");
}

function httpsErrorFromReason(reason) {
  if (reason === "self_target") {
    return new HttpsError("failed-precondition", "You cannot change your own account this way.");
  }
  if (reason === "target_required") {
    return new HttpsError("invalid-argument", "A target user is required.");
  }
  if (reason === "title_required" || reason === "message_required") {
    return new HttpsError("invalid-argument", "Title and message are required.");
  }
  if (reason === "invalid_recipient") {
    return new HttpsError("invalid-argument", "Invalid recipient.");
  }
  return new HttpsError("invalid-argument", "Invalid request.");
}

async function consumeRateLimit(adminUid, field, windowMs) {
  const ref = db.collection("adminRateLimits").doc(adminUid);
  const now = Date.now();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const last = Number(snap.exists ? snap.data()?.[field] || 0 : 0);
    if (last && now - last < windowMs) {
      throw new HttpsError(
        "resource-exhausted",
        "Please wait before trying this action again."
      );
    }
    tx.set(
      ref,
      {
        [field]: now,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });
}

async function writeAudit({
  adminUid,
  action,
  targetUid = "",
  reason = "",
  result = "ok",
  metadata = {},
}) {
  await db.collection("adminAudit").add({
    adminUid,
    action,
    targetUid: String(targetUid || ""),
    reason: String(reason || ""),
    result,
    metadata,
    timestamp: FieldValue.serverTimestamp(),
  });
}

async function assertTargetIsNotAdmin(targetUid) {
  try {
    const user = await auth.getUser(targetUid);
    if (user.customClaims?.admin === true) {
      throw new HttpsError(
        "failed-precondition",
        "Administrator accounts cannot be changed this way."
      );
    }
  } catch (error) {
    if (error instanceof HttpsError) {
      throw error;
    }
    if (error?.code === "auth/user-not-found") {
      throw new HttpsError("not-found", "User was not found.");
    }
    throw new HttpsError("internal", "Could not verify the target account.");
  }
}

function statusUpdate(nextStatus, { adminUid, reason }) {
  const now = FieldValue.serverTimestamp();
  const update = {
    accountStatus: nextStatus,
    accountStatusReason: reason,
    statusUpdatedAt: now,
  };

  if (nextStatus === "suspended" || nextStatus === "removed") {
    update.suspensionReason = reason;
    update.suspendedAt = now;
    update.suspendedBy = adminUid;
    if (nextStatus === "removed") {
      update.removedAt = now;
      update.removedBy = adminUid;
    } else {
      update.removedAt = null;
      update.removedBy = null;
    }
  } else {
    update.suspensionReason = "";
    update.suspendedAt = null;
    update.suspendedBy = null;
    update.removedAt = null;
    update.removedBy = null;
  }

  return update;
}

async function applyAccountRestriction({
  adminUid,
  targetUid,
  nextStatus,
  reason,
  disableAuth,
}) {
  await assertTargetIsNotAdmin(targetUid);
  await db.collection("users").doc(targetUid).set(
    statusUpdate(nextStatus, { adminUid, reason }),
    { merge: true }
  );

  await auth.updateUser(targetUid, { disabled: disableAuth });
  await auth.revokeRefreshTokens(targetUid);
}

async function listEligibleBroadcastRecipients(recipient) {
  const recipients = [];
  const roleFilter = getBroadcastRecipientRole(recipient);
  let lastDoc = null;

  while (true) {
    let usersQuery = db.collection("users");
    if (roleFilter) {
      usersQuery = usersQuery.where("role", "==", roleFilter);
    }
    usersQuery = usersQuery
      .select("accountStatus", "role", "uid")
      .limit(BROADCAST_USER_PAGE_SIZE);
    if (lastDoc) {
      usersQuery = usersQuery.startAfter(lastDoc);
    }

    const usersSnap = await usersQuery.get();
    if (usersSnap.empty) {
      break;
    }

    const pageUsers = usersSnap.docs.map((docSnap) => ({
      id: docSnap.id,
      uid: String(docSnap.get("uid") || docSnap.id).trim(),
      accountStatus: docSnap.get("accountStatus"),
      role: docSnap.get("role"),
    }));
    recipients.push(
      ...pageUsers.filter((user) => isEligibleBroadcastRecipient(user, recipient))
    );

    lastDoc = usersSnap.docs[usersSnap.docs.length - 1];
    if (usersSnap.size < BROADCAST_USER_PAGE_SIZE) {
      break;
    }
  }

  return recipients;
}

async function smtpSendImpl(options) {
  const nodemailer = await import("nodemailer");
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: Number(options.port) === 465,
    auth: {
      user: options.user,
      pass: options.pass,
    },
  });
  const info = await transporter.sendMail({
    from: options.from,
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text,
  });
  return info.messageId;
}

export const adminBroadcast = onCall(
  { ...callableOptions, timeoutSeconds: 360, memory: "512MiB" },
  async (request) => {
    const adminUid = requireAdmin(request);
    const payload = request.data || {};
    const parsed = validateBroadcastInput({
      title: payload.title,
      message: payload.message,
      type: payload.type,
      recipient: payload.recipient,
    });
    if (!parsed.ok) {
      throw httpsErrorFromReason(parsed.reason);
    }

    await consumeRateLimit(adminUid, "lastBroadcastAt", BROADCAST_MIN_INTERVAL_MS);

    const broadcastRef = db.collection("broadcasts").doc();
    const users = await listEligibleBroadcastRecipients(parsed.recipient);
    const { recipientIds } = planAdminBroadcastRecipients({
      users,
      recipient: parsed.recipient,
    });

    let inAppCount = 0;
    for (let index = 0; index < recipientIds.length; index += BROADCAST_WRITE_BATCH_SIZE) {
      const chunk = recipientIds.slice(index, index + BROADCAST_WRITE_BATCH_SIZE);
      const batch = db.batch();
      for (const uid of chunk) {
        const notificationRef = db.collection("notifications").doc();
        batch.set(notificationRef, {
          ...buildBroadcastNotificationFields({
            userId: uid,
            title: parsed.title,
            message: parsed.message,
            type: parsed.type,
            broadcastId: broadcastRef.id,
          }),
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
      inAppCount += chunk.length;
    }

    const mailConfig = resolveMailerConfig(process.env);
    if (mailConfig.provider === "none") {
      console.error("[adminBroadcast] email provider is not configured");
    }

    let emailResult = {
      acceptedCount: 0,
      failedCount: 0,
      failures: [],
    };
    try {
      const authUsers = await loadAuthUsersByUid(
        (identifiers) => auth.getUsers(identifiers),
        recipientIds
      );
      const { emailTargets } = planAdminBroadcastRecipients({
        users,
        authUsers,
        recipient: parsed.recipient,
      });
      emailResult = await sendAdminBroadcastEmailsSafely({
        title: parsed.title,
        message: parsed.message,
        targets: emailTargets,
        mailConfig,
        smtpSendImpl,
      });
    } catch (error) {
      console.error("[adminBroadcast] email channel failed", {
        broadcastId: broadcastRef.id,
        message: error?.message || "send_failed",
      });
      emailResult = {
        acceptedCount: 0,
        failedCount: Math.max(inAppCount, 1),
        failures: [
          {
            email: "",
            reason: error?.message || "send_failed",
          },
        ],
      };
    }

    const emailStatus = resolveBroadcastEmailStatus({
      provider: mailConfig.provider,
      acceptedCount: emailResult.acceptedCount,
      failedCount: emailResult.failedCount,
    });

    console.info("[adminBroadcast] delivery result", {
      broadcastId: broadcastRef.id,
      inAppCount,
      provider: mailConfig.provider,
      emailAccepted: emailResult.acceptedCount,
      emailFailed: emailResult.failedCount,
      emailStatus,
    });

    await broadcastRef.set({
      ...buildAdminBroadcastHistoryRecord({
        adminUid,
        title: parsed.title,
        message: parsed.message,
        type: parsed.type,
        recipient: parsed.recipient,
        inAppCount,
        emailAccepted: emailResult.acceptedCount,
        emailFailed: emailResult.failedCount,
        emailStatus,
        failures: emailResult.failures,
      }),
      createdAt: FieldValue.serverTimestamp(),
    });

    await writeAudit({
      adminUid,
      action: ADMIN_AUDIT_ACTIONS.BROADCAST_SENT,
      reason: parsed.title,
      result: "ok",
      metadata: {
        broadcastId: broadcastRef.id,
        recipient: parsed.recipient,
        recipientScope: getBroadcastRecipientScope(parsed.recipient),
        recipientCount: inAppCount,
        inAppCount,
        emailAccepted: emailResult.acceptedCount,
        emailFailed: emailResult.failedCount,
        emailStatus,
        type: parsed.type,
      },
    });

    return {
      ok: true,
      broadcastId: broadcastRef.id,
      recipient: parsed.recipient,
      recipientCount: inAppCount,
      inAppCount,
      emailAccepted: emailResult.acceptedCount,
      emailFailed: emailResult.failedCount,
      emailStatus,
    };
  }
);

export const adminSuspendUser = onCall(callableOptions, async (request) => {
  const adminUid = requireAdmin(request);
  const parsed = validateSuspendInput({
    ...(request.data || {}),
    actorUid: adminUid,
  });
  if (!parsed.ok) {
    throw httpsErrorFromReason(parsed.reason);
  }

  await consumeRateLimit(adminUid, "lastPrivilegedAt", PRIVILEGED_MIN_INTERVAL_MS);
  await applyAccountRestriction({
    adminUid,
    targetUid: parsed.targetUid,
    nextStatus: "suspended",
    reason: parsed.reason,
    disableAuth: true,
  });
  await writeAudit({
    adminUid,
    action: ADMIN_AUDIT_ACTIONS.USER_SUSPENDED,
    targetUid: parsed.targetUid,
    reason: parsed.reason,
    result: "ok",
  });

  return { ok: true, status: "suspended" };
});

export const adminRestoreUser = onCall(callableOptions, async (request) => {
  const adminUid = requireAdmin(request);
  const parsed = validateSuspendInput({
    ...(request.data || {}),
    actorUid: adminUid,
  });
  if (!parsed.ok) {
    throw httpsErrorFromReason(parsed.reason);
  }

  await consumeRateLimit(adminUid, "lastPrivilegedAt", PRIVILEGED_MIN_INTERVAL_MS);
  await applyAccountRestriction({
    adminUid,
    targetUid: parsed.targetUid,
    nextStatus: "active",
    reason: parsed.reason,
    disableAuth: false,
  });
  await writeAudit({
    adminUid,
    action: ADMIN_AUDIT_ACTIONS.USER_RESTORED,
    targetUid: parsed.targetUid,
    reason: parsed.reason,
    result: "ok",
  });

  return { ok: true, status: "active" };
});

export const adminRemoveUser = onCall(callableOptions, async (request) => {
  const adminUid = requireAdmin(request);
  const parsed = validateSuspendInput({
    ...(request.data || {}),
    actorUid: adminUid,
  });
  if (!parsed.ok) {
    throw httpsErrorFromReason(parsed.reason);
  }

  await consumeRateLimit(adminUid, "lastPrivilegedAt", PRIVILEGED_MIN_INTERVAL_MS);
  await applyAccountRestriction({
    adminUid,
    targetUid: parsed.targetUid,
    nextStatus: "removed",
    reason: parsed.reason || "removed",
    disableAuth: true,
  });
  await writeAudit({
    adminUid,
    action: ADMIN_AUDIT_ACTIONS.USER_REMOVED,
    targetUid: parsed.targetUid,
    reason: parsed.reason,
    result: "ok",
  });

  return { ok: true, status: "removed", deleted: false };
});

async function loadPaymentSettings() {
  const snap = await db
    .collection(PAYMENT_SETTINGS_COLLECTION)
    .doc(PAYMENT_SETTINGS_DOC)
    .get();
  if (!snap.exists) {
    return { ...DEFAULT_PAYMENT_SETTINGS };
  }
  return sanitizePublicPaymentSettings(snap.data());
}

function paymentDoc(paymentId) {
  return db.collection(PAYMENTS_COLLECTION).doc(paymentId);
}

async function loadRecentPendingPayment(tenantId) {
  const snap = await db
    .collection(PAYMENTS_COLLECTION)
    .where("tenantId", "==", tenantId)
    .orderBy("createdAt", "desc")
    .limit(10)
    .get();
  const nowMs = Date.now();
  for (const item of snap.docs) {
    const data = { paymentId: item.id, ...item.data() };
    if (isReusablePendingPayment(data, { tenantId, nowMs })) {
      return data;
    }
  }
  return null;
}

async function persistPaymentRecord(record) {
  const payload = { ...record };
  await paymentDoc(record.paymentId).create(payload);
}

async function updatePaymentRecord(record) {
  if (!record?.paymentId) {
    return;
  }
  const { paymentId, createdAt, ...rest } = record;
  void createdAt;
  await paymentDoc(paymentId).update({
    ...rest,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

async function persistPaymentDecision(paymentId, tenantId, decision) {
  if (!decision?.persist && !decision?.write) {
    return;
  }
  const batch = db.batch();
  if (decision.paymentPatch && paymentId) {
    batch.update(paymentDoc(paymentId), {
      ...decision.paymentPatch,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  if (decision.subscription && tenantId) {
    batch.set(
      db.collection(SUBSCRIPTIONS_COLLECTION).doc(tenantId),
      {
        ...decision.subscription,
        tenantId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
  await batch.commit();
}

function serializeSubscription(data) {
  if (!data) {
    return null;
  }
  const expiresAt = data.expiresAt?.toDate?.() || data.expiresAt || null;
  return {
    ...data,
    expiresAt,
    startedAt: data.startedAt?.toDate?.() || data.startedAt || null,
  };
}

export const revealListingContact = onCall(callableOptions, async (request) => {
  const parsed = requireHouseId(request.data?.houseId);
  if (!parsed.ok) {
    throw new HttpsError("invalid-argument", "A listing is required.");
  }

  const [settings, houseSnap, contactSnap] = await Promise.all([
    loadPaymentSettings(),
    db.collection("houses").doc(parsed.houseId).get(),
    db.collection("listingContacts").doc(parsed.houseId).get(),
  ]);

  if (!houseSnap.exists) {
    throw new HttpsError("not-found", "Listing was not found.");
  }

  let caller = null;
  if (request.auth?.uid) {
    const [userSnap, subscriptionSnap] = await Promise.all([
      db.collection("users").doc(request.auth.uid).get(),
      db.collection(SUBSCRIPTIONS_COLLECTION).doc(request.auth.uid).get(),
    ]);
    caller = {
      uid: request.auth.uid,
      isAdmin:
        request.auth.token?.admin === true &&
        request.auth.token?.email_verified === true,
      role: userSnap.exists ? userSnap.data()?.role : "",
      subscription: subscriptionSnap.exists
        ? serializeSubscription(subscriptionSnap.data())
        : null,
    };
  }

  return evaluateListingContactAccess({
    settings,
    house: { id: parsed.houseId, ...houseSnap.data() },
    listingContact: contactSnap.exists ? contactSnap.data() : null,
    caller,
    nowMs: Date.now(),
    clientInput: request.data || {},
  });
});

export const createTenantPayment = onCall(paymentCallableOptions, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }

  const settings = await loadPaymentSettings();
  const clickpesaEnv = resolveClickpesaRuntimeEnv(process.env);
  const adapter = getServerPaymentProvider(
    settings.provider,
    clickpesaEnv,
    settings
  );
  const [recentPending, userSnap] = await Promise.all([
    loadRecentPendingPayment(request.auth.uid),
    db.collection("users").doc(request.auth.uid).get(),
  ]);
  const result = await executeCreateTenantPayment({
    settings,
    tenantId: request.auth.uid,
    clientInput: request.data || {},
    recentPending,
    adapter,
    now: new Date(),
    tenantProfile: userSnap.exists ? userSnap.data() : null,
    persistPendingPayment: async (record) => {
      await persistPaymentRecord(record);
    },
  });

  // PENDING row is created inside executeCreateTenantPayment before any
  // provider HTTP. After checkout, update the same document only.
  if (result.persistUpdate && result.record) {
    await updatePaymentRecord(result.record);
    if (result.subscription) {
      await persistPaymentDecision(result.record.paymentId, request.auth.uid, {
        persist: true,
        subscription: result.subscription,
      });
    }
  }

  return sanitizeCreatePaymentResponse(result);
});

export const refreshPaymentStatus = onCall(paymentCallableOptions, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }

  const parsed = requirePaymentId(request.data?.paymentId);
  if (!parsed.ok) {
    throw new HttpsError("invalid-argument", "A payment is required.");
  }

  const settings = await loadPaymentSettings();
  const paymentSnap = await paymentDoc(parsed.paymentId).get();
  const payment = paymentSnap.exists
    ? { paymentId: paymentSnap.id, ...paymentSnap.data() }
    : null;
  const adapter = getServerPaymentProvider(
    settings.provider,
    resolveClickpesaRuntimeEnv(process.env),
    settings
  );
  const providerResult = await adapter.queryStatus(payment);
  const subscriptionSnap = payment?.tenantId
    ? await db.collection(SUBSCRIPTIONS_COLLECTION).doc(payment.tenantId).get()
    : null;
  const decision = executeRefreshPaymentStatus({
    settings,
    adapter,
    callerUid: request.auth.uid,
    payment,
    providerResult,
    subscription: subscriptionSnap?.exists
      ? serializeSubscription(subscriptionSnap.data())
      : null,
    now: new Date(),
  });

  if (decision.action === "deny") {
    throw new HttpsError("not-found", "Payment was not found.");
  }

  if (decision.persist) {
    await persistPaymentDecision(parsed.paymentId, payment.tenantId, decision);
  }

  return {
    status: decision.status || PROVIDER_UNAVAILABLE.status,
    reason: decision.reason || PROVIDER_UNAVAILABLE.reason,
    paymentId: parsed.paymentId,
  };
});

export const paymentProviderWebhook = onRequest(
  paymentHttpOptions,
  async (request, response) => {
    const settings = await loadPaymentSettings();
    const provider = getServerPaymentProvider(
      settings.provider,
      resolveClickpesaRuntimeEnv(process.env),
      settings
    );
    const rawBody = request.rawBody
      ? request.rawBody.toString("utf8")
      : JSON.stringify(request.body || {});
    const verification = await provider.verifyWebhook({
      headers: request.headers,
      rawBody,
      body: request.body,
    });
    const orderRef = String(verification.merchantRef || "").trim();
    const paymentSnap = orderRef ? await paymentDoc(orderRef).get() : null;
    const existingPayment = paymentSnap?.exists
      ? { paymentId: paymentSnap.id, ...paymentSnap.data() }
      : null;
    const subscriptionSnap = existingPayment?.tenantId
      ? await db.collection(SUBSCRIPTIONS_COLLECTION).doc(existingPayment.tenantId).get()
      : null;
    const decision = executeWebhookProcessing({
      settings,
      adapter: provider,
      httpMethod: request.method,
      verification,
      existingPayment,
      subscription: subscriptionSnap?.exists
        ? serializeSubscription(subscriptionSnap.data())
        : null,
      now: new Date(),
    });
    if (decision.persist) {
      await persistPaymentDecision(decision.paymentId, decision.tenantId, decision);
    }
    response.status(decision.httpStatus).json({
      ok: decision.action !== "reject",
      reason: decision.reason || PROVIDER_UNAVAILABLE.reason,
    });
  }
);

export const adminUpdatePaymentSettings = onCall(
  callableOptions,
  async (request) => {
    const adminUid = requireAdmin(request);
    const parsed = validatePaymentSettingsUpdate(request.data || {});
    if (!parsed.ok) {
      throw new HttpsError("invalid-argument", "Invalid payment settings.");
    }

    await consumeRateLimit(adminUid, "lastPrivilegedAt", PRIVILEGED_MIN_INTERVAL_MS);

    const previous = await loadPaymentSettings();

    await db
      .collection(PAYMENT_SETTINGS_COLLECTION)
      .doc(PAYMENT_SETTINGS_DOC)
      .set(
        {
          ...parsed.settings,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: adminUid,
        },
        { merge: true }
      );

    await writeAudit({
      adminUid,
      action: ADMIN_AUDIT_ACTIONS.PAYMENT_SETTINGS_CHANGED,
      reason: "payment_settings",
      result: "ok",
      metadata: buildPaymentSettingsAuditMetadata(previous, parsed.settings),
    });

    return { ok: true, settings: parsed.settings };
  }
);

export const adminRefundPayment = onCall(callableOptions, async (request) => {
  const adminUid = requireAdmin(request);
  const parsed = validateAdminRefundInput(request.data || {});
  if (!parsed.ok) {
    throw new HttpsError("invalid-argument", "A payment and reason are required.");
  }

  await consumeRateLimit(adminUid, "lastPrivilegedAt", PRIVILEGED_MIN_INTERVAL_MS);

  const paymentRef = db.collection(PAYMENTS_COLLECTION).doc(parsed.paymentId);
  const paymentSnap = await paymentRef.get();
  if (!paymentSnap.exists) {
    throw new HttpsError("not-found", "Payment was not found.");
  }

  const payment = { paymentId: paymentSnap.id, ...paymentSnap.data() };
  const allowed = canMarkPaymentRefunded(payment);
  if (!allowed.ok) {
    throw new HttpsError("failed-precondition", "This payment cannot be refunded.");
  }

  const settings = await loadPaymentSettings();
  const refundKind = resolveAdminRefundKind({
    provider: settings.provider,
    providerRefundConfirmed: false,
  });

  const now = new Date();
  await paymentRef.set(
    {
      status: "REFUNDED",
      refundReason: parsed.reason,
      refundKind,
      updatedAt: FieldValue.serverTimestamp(),
      refundedAt: FieldValue.serverTimestamp(),
      refundedBy: adminUid,
    },
    { merge: true }
  );

  const tenantId = String(payment.tenantId || "");
  if (tenantId) {
    const subRef = db.collection(SUBSCRIPTIONS_COLLECTION).doc(tenantId);
    const subSnap = await subRef.get();
    if (subSnap.exists) {
      const refunded = applyRefundToSubscription({
        subscription: subSnap.data(),
        now,
      });
      if (refunded.applied) {
        await subRef.set(
          {
            status: refunded.subscription.status,
            expiresAt: now,
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: adminUid,
            lastActionType: "ADMIN_REFUND",
            lastActionReason: parsed.reason,
          },
          { merge: true }
        );
      }
    }
  }

  await writeAudit({
    adminUid,
    action: ADMIN_AUDIT_ACTIONS.PAYMENT_REFUNDED,
    targetUid: tenantId,
    reason: parsed.reason,
    result: "ok",
    metadata: {
      paymentId: parsed.paymentId,
      amount: Number(payment.amount || 0),
      currency: String(payment.currency || "TZS"),
      refundKind,
    },
  });

  return { ok: true, paymentId: parsed.paymentId, status: "REFUNDED" };
});

export const adminExtendSubscription = onCall(callableOptions, async (request) => {
  const adminUid = requireAdmin(request);
  const parsed = validateAdminExtensionInput(request.data || {});
  if (!parsed.ok) {
    throw new HttpsError("invalid-argument", "A tenant, period, and reason are required.");
  }

  await consumeRateLimit(adminUid, "lastPrivilegedAt", PRIVILEGED_MIN_INTERVAL_MS);

  const subRef = db.collection(SUBSCRIPTIONS_COLLECTION).doc(parsed.tenantId);
  const subSnap = await subRef.get();
  const now = new Date();
  const applied = applyAdminSubscriptionExtension({
    subscription: subSnap.exists ? subSnap.data() : null,
    tenantId: parsed.tenantId,
    periodDays: parsed.periodDays,
    adminUid,
    reason: parsed.reason,
    now,
  });

  await subRef.set(
    {
      ...applied.subscription,
      startedAt: applied.subscription.startedAt || now,
      expiresAt: applied.newExpiresAt,
      previousExpiresAt: applied.previousExpiresAt || null,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: adminUid,
    },
    { merge: true }
  );

  await writeAudit({
    adminUid,
    action: ADMIN_AUDIT_ACTIONS.SUBSCRIPTION_MANUAL_EXTENSION,
    targetUid: parsed.tenantId,
    reason: parsed.reason,
    result: "ok",
    metadata: {
      actionType: applied.actionType,
      periodDays: parsed.periodDays,
      previousExpiresAt: applied.previousExpiresAt
        ? String(applied.previousExpiresAt.toDate?.() || applied.previousExpiresAt)
        : "",
      newExpiresAt: applied.newExpiresAt.toISOString(),
    },
  });

  return {
    ok: true,
    tenantId: parsed.tenantId,
    actionType: applied.actionType,
    newExpiresAt: applied.newExpiresAt.toISOString(),
  };
});

export const onChatMessageCreated = onDocumentCreated(
  {
    document: "conversations/{conversationId}/messages/{messageId}",
    region: "us-central1",
  },
  async (event) => {
    const message = event.data?.data();
    if (!message) {
      return;
    }

    const { conversationId, messageId } = event.params;

    await handleChatMessageCreated({
      conversationId,
      messageId,
      message,
      getConversation: async (id) => {
        const snap = await db.collection("conversations").doc(id).get();
        return snap.exists ? snap.data() : null;
      },
      getUser: async (uid) => {
        const [userSnap, publicSnap] = await Promise.all([
          db.collection("users").doc(uid).get(),
          db.collection("userPublic").doc(uid).get(),
        ]);
        return {
          ...(userSnap.exists ? userSnap.data() : {}),
          ...(publicSnap.exists ? publicSnap.data() : {}),
        };
      },
      createNotification: async (id, fields) => {
        try {
          await db.collection("notifications").doc(id).create(fields);
          return true;
        } catch (error) {
          if (
            error?.code === 6 ||
            error?.code === "already-exists" ||
            String(error?.message || "")
              .toLowerCase()
              .includes("already exists")
          ) {
            return false;
          }
          throw error;
        }
      },
      serverTimestamp: () => FieldValue.serverTimestamp(),
    });
  }
);
