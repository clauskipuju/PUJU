import { describe, expect, it } from "vitest";
import {
  BROADCAST_NOTIFICATION_SOURCE,
  broadcastNotificationRequiresHouseId,
  buildBroadcastNotificationFields,
  planBroadcastNotifications,
} from "../../functions/lib/policy.js";
import {
  countOwnedUnreadNotifications,
  filterNotificationsForUser,
  inboxIncludesBroadcast,
  isOwnedNotification,
  sortNotificationsNewestFirst,
} from "./notificationsInbox.js";

const USERS = [
  { uid: "owner-1", role: "Mmiliki wa Nyumba", accountStatus: "active" },
  { uid: "tenant-1", role: "Mpangaji", accountStatus: "active" },
  { uid: "agent-1", role: "Dalali", accountStatus: "active" },
  { uid: "owner-suspended", role: "Mmiliki wa Nyumba", accountStatus: "suspended" },
];

const COPY = {
  title: "PUJU announcement",
  message: "Please review the latest updates.",
  type: "info",
};

describe("broadcast delivery to the notifications inbox", () => {
  const adminAuth = { uid: "admin-1", token: { admin: true, email_verified: true } };

  it("lets an admin broadcast and blocks a non-admin", () => {
    expect(
      planBroadcastNotifications({
        auth: adminAuth,
        data: COPY,
        users: USERS,
      }).ok
    ).toBe(true);
    expect(
      planBroadcastNotifications({
        auth: { uid: "owner-1", token: {} },
        data: COPY,
        users: USERS,
      })
    ).toEqual({ ok: false, code: "permission-denied" });
  });

  it("delivers owner, tenant, agent, and all-user broadcasts with the recipient userId", () => {
    const owner = planBroadcastNotifications({
      auth: adminAuth,
      data: { ...COPY, recipient: "owner" },
      users: USERS,
      broadcastId: "b-owner",
    });
    const tenant = planBroadcastNotifications({
      auth: adminAuth,
      data: { ...COPY, recipient: "tenant" },
      users: USERS,
      broadcastId: "b-tenant",
    });
    const agent = planBroadcastNotifications({
      auth: adminAuth,
      data: { ...COPY, recipient: "agent" },
      users: USERS,
      broadcastId: "b-agent",
    });
    const all = planBroadcastNotifications({
      auth: adminAuth,
      data: { ...COPY, recipient: "all" },
      users: USERS,
      broadcastId: "b-all",
    });

    expect(owner.notifications).toEqual([
      expect.objectContaining({ userId: "owner-1", source: BROADCAST_NOTIFICATION_SOURCE }),
    ]);
    expect(tenant.notifications.map((item) => item.userId)).toEqual(["tenant-1"]);
    expect(agent.notifications.map((item) => item.userId)).toEqual(["agent-1"]);
    expect(all.notifications.map((item) => item.userId)).toEqual([
      "owner-1",
      "tenant-1",
      "agent-1",
    ]);
    expect(all.notifications.every((item) => item.userId)).toBe(true);
  });

  it("does not require houseId for admin broadcasts", () => {
    expect(broadcastNotificationRequiresHouseId()).toBe(false);
    const record = buildBroadcastNotificationFields({
      userId: "owner-1",
      title: COPY.title,
      message: COPY.message,
      type: COPY.type,
      broadcastId: "b1",
    });
    expect(record).not.toHaveProperty("houseId");
    expect(record).not.toHaveProperty("conversationId");
    expect(record.userId).toBe("owner-1");
  });

  it("returns owner-targeted broadcasts from the Notifications query and navbar unread count", () => {
    const delivered = planBroadcastNotifications({
      auth: adminAuth,
      data: { ...COPY, recipient: "owner" },
      users: USERS,
      broadcastId: "b-owner",
    }).notifications;
    const offer = {
      userId: "owner-1",
      title: "Offer",
      type: "offer",
      read: true,
      houseId: "house-1",
    };
    const otherUser = {
      userId: "tenant-1",
      title: COPY.title,
      source: BROADCAST_NOTIFICATION_SOURCE,
      read: false,
    };
    const inbox = sortNotificationsNewestFirst(
      filterNotificationsForUser([...delivered, offer, otherUser], "owner-1")
    );

    expect(inbox.map((item) => item.userId)).toEqual(["owner-1", "owner-1"]);
    expect(inboxIncludesBroadcast(inbox, "owner-1")).toBe(true);
    expect(isOwnedNotification(delivered[0], "owner-1")).toBe(true);
    expect(countOwnedUnreadNotifications(inbox, "owner-1")).toBe(1);
  });
});
