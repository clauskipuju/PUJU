import { isEligibleBroadcastRecipient } from "./policy.js";
import {
  buildBroadcastEmailContent,
  isDeliverableEmail,
  normalizeRecipientEmail,
  sendTransactionalEmail,
  summarizeMailResults,
} from "./mailer.js";

const AUTH_LOOKUP_PAGE_SIZE = 100;

export function resolveBroadcastEmailTargets({
  users = [],
  authUsers = [],
  recipient = "all",
} = {}) {
  const authByUid = new Map(
    authUsers.map((item) => [String(item.uid || "").trim(), item])
  );

  const targets = [];
  for (const user of users) {
    if (!isEligibleBroadcastRecipient(user, recipient)) {
      continue;
    }
    const uid = String(user?.uid || user?.id || "").trim();
    const authUser = authByUid.get(uid);
    const email = normalizeRecipientEmail(
      authUser?.email || user?.email || ""
    );
    targets.push({
      uid,
      email,
      emailVerified: authUser?.emailVerified === true,
    });
  }
  return targets;
}

export async function loadAuthUsersByUid(getUsersImpl, uids = []) {
  const unique = [...new Set(uids.filter(Boolean))];
  const found = [];

  for (let index = 0; index < unique.length; index += AUTH_LOOKUP_PAGE_SIZE) {
    const chunk = unique.slice(index, index + AUTH_LOOKUP_PAGE_SIZE);
    const result = await getUsersImpl(chunk.map((uid) => ({ uid })));
    found.push(...(result?.users || []));
  }

  return found;
}

export async function sendBroadcastEmails({
  config,
  title,
  message,
  targets = [],
  sendImpl = sendTransactionalEmail,
  smtpSendImpl,
} = {}) {
  const content = buildBroadcastEmailContent({ title, message });
  const results = [];

  for (const target of targets) {
    if (!isDeliverableEmail(target.email)) {
      results.push({
        ok: false,
        email: target.email || "",
        uid: target.uid || "",
        reason: target.email ? "invalid_recipient" : "missing_email",
      });
      continue;
    }

    const sent = await sendImpl({
      config,
      to: target.email,
      subject: content.subject,
      html: content.html,
      text: content.text,
      smtpSendImpl,
    });
    results.push({
      ...sent,
      uid: target.uid || "",
    });
  }

  return {
    ...summarizeMailResults(results),
    results,
  };
}
