import { describe, expect, it } from "vitest";
import {
  BROADCAST_WRITE_BATCH_SIZE,
  FIRESTORE_WRITE_BATCH_LIMIT,
  authorizeAdminCallable,
  broadcastNotificationRequiresHouseId,
  buildBroadcastNotificationFields,
  collectEligibleBroadcastRecipientIds,
  getBroadcastRecipientRole,
  getBroadcastRecipientScope,
  isAllowedProductRole,
  isListingPublisherRole,
  isPrivilegedRoleAlias,
  normalizeBroadcastRecipient,
  planBroadcastNotifications,
  sanitizeAdminText,
  shouldSkipBroadcastRecipient,
  validateBroadcastInput,
  validateSuspendInput,
} from "./policy.js";

const BROADCAST_USERS = [
  { id: "owner-1", role: "Mmiliki wa Nyumba", accountStatus: "active" },
  { id: "tenant-1", role: "Mpangaji", accountStatus: "active" },
  { id: "agent-1", role: "Dalali", accountStatus: "active" },
  { id: "tenant-2", role: "Mpangaji" },
  { id: "owner-suspended", role: "Mmiliki wa Nyumba", accountStatus: "suspended" },
  { id: "tenant-removed", role: "Mpangaji", accountStatus: "removed" },
  { id: "agent-suspended", role: "Dalali", accountStatus: "suspended" },
];

function planBroadcast({ auth, data, users = BROADCAST_USERS } = {}) {
  const authz = authorizeAdminCallable({ auth });
  if (!authz.ok) {
    return authz;
  }

  const parsed = validateBroadcastInput({
    title: data?.title,
    message: data?.message,
    type: data?.type,
    recipient: data?.recipient,
  });
  if (!parsed.ok) {
    return parsed;
  }

  return {
    ok: true,
    adminUid: authz.uid,
    recipient: parsed.recipient,
    recipientScope: getBroadcastRecipientScope(parsed.recipient),
    recipientIds: collectEligibleBroadcastRecipientIds(users, parsed.recipient),
  };
}

describe("admin callable authorization", () => {
  it("rejects missing auth, missing admin claim, and missing App Check when enforced", () => {
    expect(authorizeAdminCallable({ auth: null })).toEqual({
      ok: false,
      code: "unauthenticated",
    });
    expect(
      authorizeAdminCallable({
        auth: { uid: "u1", token: {} },
      })
    ).toEqual({ ok: false, code: "permission-denied" });
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: true } },
        enforceAppCheck: true,
        app: null,
      })
    ).toEqual({ ok: false, code: "failed-precondition" });
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: true } },
        enforceAppCheck: true,
        app: { appId: "debug" },
      })
    ).toEqual({ ok: true, uid: "a1" });
  });

  it("does not trust a Firestore role in place of the admin claim", () => {
    expect(
      authorizeAdminCallable({
        auth: { uid: "u1", token: { role: "admin" } },
      }).ok
    ).toBe(false);
  });

  it("rejects an admin claim without a verified email", () => {
    expect(
      authorizeAdminCallable({
        auth: { uid: "a1", token: { admin: true, email_verified: false } },
      }).ok
    ).toBe(false);
  });
});

describe("broadcast and suspend validation", () => {
  it("sanitizes and rejects empty broadcast copy", () => {
    expect(validateBroadcastInput({ title: "  ", message: "Hello" }).ok).toBe(
      false
    );
    expect(
      validateBroadcastInput({
        title: "PUJU Important Announcement",
        message: "We have improved the PUJU application.",
        type: "important",
      })
    ).toMatchObject({
      ok: true,
      type: "important",
    });
    expect(sanitizeAdminText("  Hello\n\nWorld  ", 20)).toBe("Hello World");
  });

  it("blocks self-suspension and empty targets", () => {
    expect(
      validateSuspendInput({ targetUid: "u1", actorUid: "u1" }).reason
    ).toBe("self_target");
    expect(validateSuspendInput({ targetUid: "", actorUid: "a1" }).ok).toBe(
      false
    );
    expect(
      validateSuspendInput({
        targetUid: "u2",
        actorUid: "a1",
        reason: "spam",
      })
    ).toEqual({ ok: true, targetUid: "u2", reason: "spam" });
  });

  it("keeps product roles and rejects privileged aliases", () => {
    expect(isAllowedProductRole("Mpangaji")).toBe(true);
    expect(isAllowedProductRole("admin")).toBe(false);
    expect(isPrivilegedRoleAlias("admin")).toBe(true);
    expect(isPrivilegedRoleAlias("moderator")).toBe(true);
    expect(isPrivilegedRoleAlias("Mpangaji")).toBe(false);
    expect(isListingPublisherRole("Mmiliki wa Nyumba")).toBe(true);
    expect(isListingPublisherRole("Dalali")).toBe(true);
    expect(isListingPublisherRole("Mpangaji")).toBe(false);
  });

  it("does not notify already blocked accounts", () => {
    expect(shouldSkipBroadcastRecipient("suspended")).toBe(true);
    expect(shouldSkipBroadcastRecipient("removed")).toBe(true);
    expect(shouldSkipBroadcastRecipient("active")).toBe(false);
  });

  it("keeps broadcast write batches within the Firestore limit", () => {
    expect(BROADCAST_WRITE_BATCH_SIZE).toBeLessThanOrEqual(
      FIRESTORE_WRITE_BATCH_LIMIT
    );
  });
});

describe("broadcast recipient filtering", () => {
  const adminAuth = { uid: "admin-1", token: { admin: true, email_verified: true } };
  const basePayload = {
    title: "PUJU announcement",
    message: "Please review the latest updates.",
  };

  it("lets an admin broadcast to all eligible users", () => {
    const result = planBroadcast({
      auth: adminAuth,
      data: basePayload,
    });
    expect(result).toMatchObject({
      ok: true,
      adminUid: "admin-1",
      recipient: "all",
      recipientScope: "all_users",
    });
    expect(result.recipientIds).toEqual([
      "owner-1",
      "tenant-1",
      "agent-1",
      "tenant-2",
    ]);
  });

  it("lets an admin broadcast to owners only", () => {
    const result = planBroadcast({
      auth: adminAuth,
      data: { ...basePayload, recipient: "owner" },
    });
    expect(result.ok).toBe(true);
    expect(result.recipient).toBe("owner");
    expect(result.recipientScope).toBe("owners");
    expect(result.recipientIds).toEqual(["owner-1"]);
    expect(getBroadcastRecipientRole("owner")).toBe("Mmiliki wa Nyumba");
  });

  it("lets an admin broadcast to tenants only", () => {
    const result = planBroadcast({
      auth: adminAuth,
      data: { ...basePayload, recipient: "tenant" },
    });
    expect(result.recipientIds).toEqual(["tenant-1", "tenant-2"]);
    expect(getBroadcastRecipientRole("tenant")).toBe("Mpangaji");
  });

  it("lets an admin broadcast to agents only", () => {
    const result = planBroadcast({
      auth: adminAuth,
      data: { ...basePayload, recipient: "agent" },
    });
    expect(result.recipientIds).toEqual(["agent-1"]);
    expect(getBroadcastRecipientRole("agent")).toBe("Dalali");
  });

  it("blocks a non-admin from broadcasting", () => {
    expect(
      planBroadcast({
        auth: { uid: "user-1", token: {} },
        data: basePayload,
      })
    ).toEqual({ ok: false, code: "permission-denied" });
    expect(
      planBroadcast({
        auth: { uid: "user-1", token: { admin: false, role: "admin" } },
        data: { ...basePayload, recipient: "owner" },
      }).ok
    ).toBe(false);
  });

  it("defaults a missing recipient to all for the existing API", () => {
    expect(normalizeBroadcastRecipient(undefined)).toEqual({
      ok: true,
      recipient: "all",
    });
    expect(normalizeBroadcastRecipient("")).toEqual({
      ok: true,
      recipient: "all",
    });
    expect(
      validateBroadcastInput({
        title: "PUJU announcement",
        message: "Please review the latest updates.",
      }).recipient
    ).toBe("all");
  });

  it("rejects an invalid recipient", () => {
    expect(normalizeBroadcastRecipient("owners")).toEqual({
      ok: false,
      reason: "invalid_recipient",
    });
    expect(
      validateBroadcastInput({
        ...basePayload,
        recipient: "everyone",
      })
    ).toEqual({ ok: false, reason: "invalid_recipient" });
    expect(
      collectEligibleBroadcastRecipientIds(BROADCAST_USERS, "staff")
    ).toEqual([]);
  });

  it("does not accept a client-supplied admin UID as the actor", () => {
    const result = planBroadcast({
      auth: adminAuth,
      data: {
        ...basePayload,
        recipient: "tenant",
        adminUid: "forged-admin",
      },
    });
    expect(result.ok).toBe(true);
    expect(result.adminUid).toBe("admin-1");
    expect(result.adminUid).not.toBe("forged-admin");
    expect(
      validateBroadcastInput({
        ...basePayload,
        adminUid: "forged-admin",
      }).adminUid
    ).toBeUndefined();
  });

  it("keeps suspended and removed accounts out of every recipient group", () => {
    for (const recipient of ["all", "owner", "tenant", "agent"]) {
      const ids = collectEligibleBroadcastRecipientIds(
        BROADCAST_USERS,
        recipient
      );
      expect(ids).not.toContain("owner-suspended");
      expect(ids).not.toContain("tenant-removed");
      expect(ids).not.toContain("agent-suspended");
    }
  });

  it("writes userId-scoped notifications and does not require houseId", () => {
    const result = planBroadcastNotifications({
      auth: adminAuth,
      data: { ...basePayload, recipient: "owner" },
      users: BROADCAST_USERS,
      broadcastId: "b-owner",
    });
    expect(result.ok).toBe(true);
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0].userId).toBe("owner-1");
    expect(result.notifications[0]).not.toHaveProperty("houseId");
    expect(broadcastNotificationRequiresHouseId()).toBe(false);
    expect(
      buildBroadcastNotificationFields({
        userId: "owner-1",
        title: basePayload.title,
        message: basePayload.message,
        type: "info",
        broadcastId: "b-owner",
      }).userId
    ).toBe("owner-1");
    expect(
      collectEligibleBroadcastRecipientIds(
        [
          {
            id: "doc-1",
            uid: "auth-owner",
            role: "Mmiliki wa Nyumba",
            accountStatus: "active",
          },
        ],
        "owner"
      )
    ).toEqual(["auth-owner"]);
  });
});
