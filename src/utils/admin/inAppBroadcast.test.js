import { describe, expect, it } from "vitest";
import {
  BROADCAST_NOTIFICATION_SOURCE,
  BROADCAST_WRITE_BATCH_SIZE,
  broadcastNotificationDocId,
} from "../../../functions/lib/policy.js";
import {
  broadcastSendMessageKey,
  buildInAppBroadcastHistoryFields,
  mapUsersForBroadcast,
  planBroadcastEditWrites,
  planInAppBroadcastWrites,
  listBroadcastNotificationIds,
  sendInAppAdminBroadcast,
} from "./inAppBroadcast.js";

const USERS = [
  { uid: "owner-1", role: "Mmiliki wa Nyumba", accountStatus: "active" },
  { uid: "tenant-1", role: "Mpangaji", accountStatus: "active" },
  { uid: "agent-1", role: "Dalali", accountStatus: "active" },
  { uid: "tenant-suspended", role: "Mpangaji", accountStatus: "suspended" },
];

const COPY = {
  title: "Kipuju beta test notification — please ignore.",
  message: "Closed beta in-app broadcast check.",
  type: "important",
  recipient: "tenant",
};

describe("in-app admin broadcast", () => {
  it("builds history fields without email delivery", () => {
    expect(
      buildInAppBroadcastHistoryFields({
        adminUid: "admin-1",
        title: COPY.title,
        message: COPY.message,
        type: COPY.type,
        recipient: "tenant",
        inAppCount: 2,
      })
    ).toEqual({
      adminUid: "admin-1",
      title: COPY.title,
      message: COPY.message,
      type: "important",
      recipient: "tenant",
      recipientScope: "tenants",
      recipientCount: 2,
      inAppCount: 2,
      status: "sent",
    });
  });

  it("maps Firestore user docs and keeps tenant role Mpangaji", () => {
    const mapped = mapUsersForBroadcast([
      {
        id: "t1",
        data: () => ({ uid: "t1", role: "Mpangaji", accountStatus: "active" }),
      },
      {
        id: "o1",
        data: () => ({ role: "Mmiliki wa Nyumba", accountStatus: "active" }),
      },
    ]);
    expect(mapped[0]).toEqual(
      expect.objectContaining({ uid: "t1", role: "Mpangaji" })
    );
    expect(mapped[1].uid).toBe("o1");
  });

  it("puts the broadcast in the first batch and chunks leftover notifications", () => {
    const notifications = Array.from({ length: BROADCAST_WRITE_BATCH_SIZE + 2 }, (_, index) => ({
      userId: `u${index}`,
      title: COPY.title,
      message: COPY.message,
      type: COPY.type,
      read: false,
      source: BROADCAST_NOTIFICATION_SOURCE,
      broadcastId: "b1",
    }));
    const batches = planInAppBroadcastWrites({
      broadcastId: "b1",
      historyFields: { title: COPY.title },
      notifications,
    });

    expect(batches).toHaveLength(2);
    expect(batches[0].broadcast.id).toBe("b1");
    expect(batches[0].notifications).toHaveLength(BROADCAST_WRITE_BATCH_SIZE - 1);
    expect(batches[1].broadcast).toBeNull();
    expect(batches[1].notifications).toHaveLength(3);
    expect(batches[0].notifications[0].id).toBe(broadcastNotificationDocId("b1", "u0"));
  });

  it("sends tenant-only in-app notifications and skips owners, agents, and suspended tenants", async () => {
    const committed = [];
    const result = await sendInAppAdminBroadcast({
      ...COPY,
      db: {},
      authUser: { uid: "admin-1" },
      getTokenResult: async () => ({
        claims: { admin: true, email_verified: true },
      }),
      listUsers: async () => USERS,
      commitBatches: async ({ batches }) => {
        committed.push(batches);
        return { written: 2 };
      },
      broadcastId: "b-tenant",
    });

    expect(result).toEqual({
      ok: true,
      data: {
        broadcastId: "b-tenant",
        recipientCount: 1,
        recipient: "tenant",
      },
    });
    const first = committed[0][0];
    expect(first.broadcast.data.recipientCount).toBe(1);
    expect(first.broadcast.data.recipientIds).toEqual(["tenant-1"]);
    expect(first.notifications.map((item) => item.data.userId)).toEqual(["tenant-1"]);
    expect(first.notifications[0].data.source).toBe(BROADCAST_NOTIFICATION_SOURCE);
    expect(first.notifications[0].id).toBe("b-tenant__tenant-1");
  });

  it("blocks a non-admin and does not write", async () => {
    let wrote = false;
    const result = await sendInAppAdminBroadcast({
      ...COPY,
      db: {},
      authUser: { uid: "owner-1" },
      getTokenResult: async () => ({ claims: {} }),
      listUsers: async () => USERS,
      commitBatches: async () => {
        wrote = true;
      },
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe("permission-denied");
    expect(wrote).toBe(false);
  });

  it("blocks an unverified admin and does not write", async () => {
    let wrote = false;
    const result = await sendInAppAdminBroadcast({
      ...COPY,
      db: {},
      authUser: { uid: "admin-1", emailVerified: false },
      getTokenResult: async () => ({
        claims: { admin: true, email_verified: false },
      }),
      listUsers: async () => USERS,
      commitBatches: async () => {
        wrote = true;
      },
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe("permission-denied");
    expect(wrote).toBe(false);
  });

  it("does not report success when there are no eligible recipients", async () => {
    let wrote = false;
    const result = await sendInAppAdminBroadcast({
      ...COPY,
      db: {},
      authUser: { uid: "admin-1" },
      getTokenResult: async () => ({
        claims: { admin: true, email_verified: true },
      }),
      listUsers: async () => [
        { uid: "owner-1", role: "Mmiliki wa Nyumba", accountStatus: "active" },
      ],
      commitBatches: async () => {
        wrote = true;
      },
    });

    expect(result).toEqual({ ok: false, reason: "no_recipients" });
    expect(wrote).toBe(false);
  });

  it("does not report success when Firestore commit fails", async () => {
    const result = await sendInAppAdminBroadcast({
      ...COPY,
      db: {},
      authUser: { uid: "admin-1" },
      getTokenResult: async () => ({
        claims: { admin: true, email_verified: true },
      }),
      listUsers: async () => USERS,
      commitBatches: async () => {
        throw Object.assign(new Error("Missing or insufficient permissions."), {
          code: "permission-denied",
        });
      },
      broadcastId: "b-fail",
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe("firestore");
    expect(result.error?.code).toBe("permission-denied");
  });

  it("maps send failures to admin copy keys", () => {
    expect(broadcastSendMessageKey("no_recipients")).toBe(
      "admin.broadcast.noRecipients"
    );
    expect(broadcastSendMessageKey("permission-denied")).toBe(
      "admin.broadcast.needAdmin"
    );
    expect(broadcastSendMessageKey("missing_broadcast")).toBe(
      "admin.broadcast.missing"
    );
    expect(broadcastSendMessageKey("firestore")).toBe("admin.broadcast.sendFail");
  });

  it("plans edit writes against deterministic notification ids and does not retarget recipients", () => {
    expect(
      planBroadcastEditWrites({
        broadcastId: "b-tenant",
        recipientIds: ["tenant-1", "owner-1"],
        title: "Updated",
        message: "Body",
        type: "warning",
      })
    ).toEqual({
      broadcastId: "b-tenant",
      notificationIds: ["b-tenant__tenant-1", "b-tenant__owner-1"],
      fields: { title: "Updated", message: "Body", type: "warning" },
    });
  });

  it("lists notification ids from stored recipients without querying", async () => {
    const ids = await listBroadcastNotificationIds({
      db: { unused: true },
      broadcastId: "b-old",
      recipientIds: ["tenant-1", "tenant-1", ""],
    });
    expect(ids).toEqual(["b-old__tenant-1"]);
  });
});
