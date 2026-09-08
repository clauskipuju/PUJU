import { describe, expect, it } from "vitest";
import {
  buildAdminBroadcastHistoryRecord,
  planAdminBroadcastRecipients,
  resolveBroadcastEmailStatus,
  sendAdminBroadcastEmailsSafely,
} from "./adminBroadcast.js";

const USERS = [
  { id: "owner-1", uid: "owner-1", role: "Mmiliki wa Nyumba", accountStatus: "active" },
  { id: "tenant-1", uid: "tenant-1", role: "Mpangaji", accountStatus: "active" },
  { id: "agent-1", uid: "agent-1", role: "Dalali", accountStatus: "active" },
  { id: "owner-suspended", uid: "owner-suspended", role: "Mmiliki wa Nyumba", accountStatus: "suspended" },
  { id: "tenant-removed", uid: "tenant-removed", role: "Mpangaji", accountStatus: "removed" },
];

const AUTH_USERS = [
  { uid: "owner-1", email: "owner@example.com", emailVerified: true },
  { uid: "tenant-1", email: "tenant@example.com", emailVerified: false },
  { uid: "agent-1", email: "bad-email", emailVerified: true },
  { uid: "owner-suspended", email: "suspended@example.com", emailVerified: true },
  { uid: "tenant-removed", email: "removed@example.com", emailVerified: true },
];

describe("admin broadcast dual delivery", () => {
  it("uses the same eligible users for in-app notifications and email", () => {
    const plan = planAdminBroadcastRecipients({
      users: USERS,
      authUsers: AUTH_USERS,
      recipient: "all",
    });

    expect(plan.recipientIds).toEqual(["owner-1", "tenant-1", "agent-1"]);
    expect(plan.emailTargets.map((item) => item.uid)).toEqual([
      "owner-1",
      "tenant-1",
      "agent-1",
    ]);
    expect(plan.recipientIds).not.toContain("owner-suspended");
    expect(plan.recipientIds).not.toContain("tenant-removed");
  });

  it("does not skip unverified users for either channel", () => {
    const plan = planAdminBroadcastRecipients({
      users: USERS,
      authUsers: AUTH_USERS,
      recipient: "tenant",
    });

    expect(plan.recipientIds).toEqual(["tenant-1"]);
    expect(plan.emailTargets).toEqual([
      {
        uid: "tenant-1",
        email: "tenant@example.com",
        emailVerified: false,
      },
    ]);
  });

  it("keeps in-app recipients when email sending throws", async () => {
    const plan = planAdminBroadcastRecipients({
      users: USERS,
      authUsers: AUTH_USERS,
      recipient: "owner",
    });
    const email = await sendAdminBroadcastEmailsSafely({
      title: "Notice",
      message: "Hello",
      targets: plan.emailTargets,
      mailConfig: { provider: "resend", apiKey: "re_test", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      sendEmails: async () => {
        throw new Error("provider_down");
      },
    });

    expect(plan.recipientIds).toEqual(["owner-1"]);
    expect(email.acceptedCount).toBe(0);
    expect(email.failedCount).toBe(1);
    expect(email.failures[0].reason).toBe("provider_down");
  });

  it("tracks provider acceptance separately from in-app creation", async () => {
    const plan = planAdminBroadcastRecipients({
      users: USERS,
      authUsers: AUTH_USERS,
      recipient: "all",
    });
    const email = await sendAdminBroadcastEmailsSafely({
      title: "Notice",
      message: "Hello",
      targets: plan.emailTargets,
      mailConfig: { provider: "resend", apiKey: "re_test", from: "KIPUJU <no-reply@kipuju.co.tz>" },
      sendEmails: async ({ targets }) => ({
        acceptedCount: 1,
        failedCount: 2,
        failures: [
          { email: "tenant@example.com", reason: "send_failed" },
          { email: "bad-email", reason: "invalid_recipient" },
        ],
        results: targets,
      }),
    });

    const history = buildAdminBroadcastHistoryRecord({
      adminUid: "admin-1",
      title: "Notice",
      message: "Hello",
      type: "info",
      recipient: "all",
      inAppCount: plan.recipientIds.length,
      emailAccepted: email.acceptedCount,
      emailFailed: email.failedCount,
      emailStatus: resolveBroadcastEmailStatus({
        provider: "resend",
        acceptedCount: email.acceptedCount,
        failedCount: email.failedCount,
      }),
      failures: email.failures,
    });

    expect(history.recipientCount).toBe(3);
    expect(history.inAppCount).toBe(3);
    expect(history.emailAccepted).toBe(1);
    expect(history.emailFailed).toBe(2);
    expect(history.emailStatus).toBe("partial");
    expect(history.status).toBe("sent");
    expect(history.recipientCount).not.toBe(history.emailAccepted);
  });

  it("records email as not configured without blocking in-app delivery", () => {
    expect(
      resolveBroadcastEmailStatus({
        provider: "none",
        acceptedCount: 0,
        failedCount: 3,
      })
    ).toBe("not_configured");

    const history = buildAdminBroadcastHistoryRecord({
      adminUid: "admin-1",
      title: "Notice",
      message: "Hello",
      type: "info",
      recipient: "all",
      inAppCount: 3,
      emailAccepted: 0,
      emailFailed: 3,
      emailStatus: "not_configured",
    });

    expect(history.status).toBe("sent");
    expect(history.inAppCount).toBe(3);
    expect(history.emailAccepted).toBe(0);
  });
});
