import {
  collectEligibleBroadcastRecipientIds,
  getBroadcastRecipientScope,
} from "./policy.js";
import {
  resolveBroadcastEmailTargets,
  sendBroadcastEmails,
} from "./broadcastEmail.js";

export function resolveBroadcastEmailStatus({
  provider = "none",
  acceptedCount = 0,
  failedCount = 0,
} = {}) {
  if (!provider || provider === "none") {
    return "not_configured";
  }
  if (acceptedCount > 0 && failedCount > 0) {
    return "partial";
  }
  if (acceptedCount > 0) {
    return "accepted";
  }
  return "failed";
}

export function planAdminBroadcastRecipients({
  users = [],
  authUsers = [],
  recipient = "all",
} = {}) {
  return {
    recipientIds: collectEligibleBroadcastRecipientIds(users, recipient),
    emailTargets: resolveBroadcastEmailTargets({
      users,
      authUsers,
      recipient,
    }),
  };
}

export function buildAdminBroadcastHistoryRecord({
  adminUid,
  title,
  message,
  type,
  recipient,
  inAppCount = 0,
  emailAccepted = 0,
  emailFailed = 0,
  emailStatus = "not_configured",
  failures = [],
} = {}) {
  return {
    adminUid,
    title,
    message,
    type,
    recipient,
    recipientScope: getBroadcastRecipientScope(recipient),
    recipientCount: inAppCount,
    inAppCount,
    emailAccepted,
    emailFailed,
    emailStatus,
    status: "sent",
    failures,
  };
}

export async function sendAdminBroadcastEmailsSafely({
  title,
  message,
  targets = [],
  mailConfig,
  sendEmails = sendBroadcastEmails,
  smtpSendImpl,
} = {}) {
  try {
    const result = await sendEmails({
      config: mailConfig,
      title,
      message,
      targets,
      smtpSendImpl,
    });
    return {
      acceptedCount: Number(result?.acceptedCount || 0),
      failedCount: Number(result?.failedCount || 0),
      failures: result?.failures || [],
    };
  } catch (error) {
    return {
      acceptedCount: 0,
      failedCount: Math.max(targets.length, 1),
      failures: [
        {
          email: "",
          reason: error?.message || "send_failed",
        },
      ],
    };
  }
}
