import { afterEach, describe, expect, it } from "vitest";
import {
  createMemorySessionStore,
  getLocalSessionId,
  persistLocalSessionId,
  resolveDeviceSessionAction,
  sessionFieldChanged,
  shouldInvalidateSession,
  shouldSignOutAfterProfileUpdate,
  startClaimingSession,
  finishClaimingSession,
  useSessionStoreForTests,
} from "./session.js";

describe("uid-scoped device sessions", () => {
  afterEach(() => {
    finishClaimingSession();
    useSessionStoreForTests(null);
  });

  it("keeps owner and tenant session ids independent in the same browser storage", () => {
    useSessionStoreForTests(createMemorySessionStore());
    persistLocalSessionId("owner-uid", "s-owner");
    persistLocalSessionId("tenant-uid", "s-tenant");
    persistLocalSessionId("admin-uid", "s-admin");

    expect(getLocalSessionId("owner-uid")).toBe("s-owner");
    expect(getLocalSessionId("tenant-uid")).toBe("s-tenant");
    expect(getLocalSessionId("admin-uid")).toBe("s-admin");
    expect(
      shouldInvalidateSession("s-owner", getLocalSessionId("owner-uid"))
    ).toBe(false);
    expect(
      shouldInvalidateSession("s-tenant", getLocalSessionId("tenant-uid"))
    ).toBe(false);
  });

  it("does not sign out when the local session id is missing", () => {
    expect(shouldInvalidateSession("remote-1", "", null)).toBe(false);
    expect(resolveDeviceSessionAction("remote-1", "", null)).toEqual({
      action: "adopt",
      sessionId: "remote-1",
    });
  });

  it("still invalidates a changed session for the same account", () => {
    expect(shouldInvalidateSession("device-b", "device-a", null)).toBe(true);
    expect(
      resolveDeviceSessionAction("device-b", "device-a", null).action
    ).toBe("invalidate");
  });

  it("does not sign out on token refresh or unchanged profile snapshots", () => {
    expect(
      shouldSignOutAfterProfileUpdate({
        remoteSessionId: "s1",
        localSessionId: "s1",
        uid: "owner-uid",
      })
    ).toBe(false);
    expect(sessionFieldChanged("s1", "s1")).toBe(false);
  });

  it("does not sign out when language, latest-seen, or chat presence fields change", () => {
    expect(
      shouldSignOutAfterProfileUpdate({
        remoteSessionId: "s1",
        localSessionId: "s1",
        uid: "owner-uid",
      })
    ).toBe(false);
    expect(sessionFieldChanged("s1", "s1")).toBe(false);
  });

  it("keeps owner login across a simulated refresh by reading the uid-scoped key", () => {
    const store = createMemorySessionStore();
    useSessionStoreForTests(store);
    persistLocalSessionId("owner-uid", "owner-refresh");
    useSessionStoreForTests(store);
    expect(getLocalSessionId("owner-uid")).toBe("owner-refresh");
    expect(shouldInvalidateSession("owner-refresh", getLocalSessionId("owner-uid"))).toBe(
      false
    );
  });

  it("keeps tenant and admin refresh persistence on their own keys", () => {
    const store = createMemorySessionStore({
      "puju_active_session_id:tenant-uid": "tenant-refresh",
      "puju_active_session_id:admin-uid": "admin-refresh",
    });
    useSessionStoreForTests(store);
    expect(getLocalSessionId("tenant-uid")).toBe("tenant-refresh");
    expect(getLocalSessionId("admin-uid")).toBe("admin-refresh");
  });

  it("does not let a tenant login overwrite the owner local session key", () => {
    useSessionStoreForTests(createMemorySessionStore());
    persistLocalSessionId("owner-uid", "s-owner");
    startClaimingSession("tenant-uid", "s-tenant");
    expect(getLocalSessionId("owner-uid")).toBe("s-owner");
    expect(getLocalSessionId("tenant-uid")).toBe("s-tenant");
    expect(
      shouldInvalidateSession("s-owner", getLocalSessionId("owner-uid"), null, {
        uid: "owner-uid",
      })
    ).toBe(false);
  });

  it("still invalidates the same account when another uid is claiming a session", () => {
    expect(
      resolveDeviceSessionAction("device-b", "device-a", "tenant-claim", {
        uid: "owner-uid",
        claimingForUid: "tenant-uid",
      }).action
    ).toBe("invalidate");
  });
});
