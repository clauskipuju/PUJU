import { describe, expect, it } from "vitest";
import {
  canDeleteNotification,
  chunkIds,
  getNotificationOwnerId,
  ownedNotificationIds,
  ownedIdsFromServerDocs,
  shouldApplyNotificationSnapshot,
  shouldShowDeleteAll,
} from "./notificationDelete.js";

const uid = "user-a";

describe("getNotificationOwnerId", () => {
  it("reads the userId ownership field", () => {
    expect(getNotificationOwnerId({ userId: uid })).toBe(uid);
    expect(getNotificationOwnerId({ recipientId: uid })).toBe("");
  });
});

describe("canDeleteNotification", () => {
  it("allows only the owner of that notification", () => {
    expect(
      canDeleteNotification({ id: "n1", userId: uid }, uid)
    ).toBe(true);
    expect(
      canDeleteNotification({ id: "n1", userId: "user-b" }, uid)
    ).toBe(false);
    expect(canDeleteNotification({ id: "n1", userId: uid }, "")).toBe(false);
    expect(canDeleteNotification({ userId: uid }, uid)).toBe(false);
  });
});

describe("ownedNotificationIds", () => {
  it("returns only the current user's notification ids", () => {
    expect(
      ownedNotificationIds(
        [
          { id: "a", userId: uid },
          { id: "b", userId: "other" },
          { id: "c", userId: uid },
          { userId: uid },
        ],
        uid
      )
    ).toEqual(["a", "c"]);
  });

  it("returns an empty list without a uid", () => {
    expect(ownedNotificationIds([{ id: "a", userId: uid }], null)).toEqual([]);
  });
});

describe("shouldShowDeleteAll", () => {
  it("hides Delete All when the list is empty", () => {
    expect(shouldShowDeleteAll([])).toBe(false);
    expect(shouldShowDeleteAll([{ id: "a", userId: uid }])).toBe(true);
  });
});

describe("chunkIds", () => {
  it("splits ids into Firestore-safe batches", () => {
    expect(chunkIds(["a", "b", "c", "d"], 2)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });
});

describe("ownedIdsFromServerDocs", () => {
  it("keeps only docs owned by the signed-in user", () => {
    const docs = [
      { id: "a", data: () => ({ userId: uid }) },
      { id: "b", data: () => ({ userId: "other" }) },
      { id: "c", data: () => ({ userId: uid }) },
    ];
    expect(ownedIdsFromServerDocs(docs, uid)).toEqual(["a", "c"]);
  });
});

describe("shouldApplyNotificationSnapshot", () => {
  it("ignores optimistic pending writes so a rejected delete cannot empty the UI", () => {
    expect(
      shouldApplyNotificationSnapshot({
        metadata: { hasPendingWrites: true },
      })
    ).toBe(false);
    expect(
      shouldApplyNotificationSnapshot({
        metadata: { hasPendingWrites: false },
      })
    ).toBe(true);
  });
});
