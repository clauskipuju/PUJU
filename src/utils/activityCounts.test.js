import { describe, expect, it } from "vitest";
import {
  countUnreadNotifications,
  createArrivalGuard,
  isUnreadNotification,
  shouldIgnoreEmptyCacheSnapshot,
} from "./activityCounts.js";

describe("unread notifications", () => {
  it("counts missing or false read as unread", () => {
    expect(isUnreadNotification({ id: "a", read: false })).toBe(true);
    expect(isUnreadNotification({ id: "b" })).toBe(true);
    expect(isUnreadNotification({ id: "c", read: true })).toBe(false);
    expect(
      countUnreadNotifications([
        { id: "1", read: false },
        { id: "2", read: true },
        { id: "3" },
      ])
    ).toBe(2);
    expect(
      countUnreadNotifications([
        { id: "1", read: true },
        { id: "2", read: true },
        { id: "3", read: true },
      ])
    ).toBe(0);
  });
});

describe("createArrivalGuard", () => {
  it("does not report ids from the first snapshot", () => {
    const guard = createArrivalGuard();
    expect(guard.take("notifications", ["a", "b"])).toEqual([]);
    expect(guard.take("notifications", ["a", "b"])).toEqual([]);
  });

  it("reports only genuinely new ids after priming", () => {
    const guard = createArrivalGuard();
    guard.take("chat-1", ["m1", "m2"]);
    expect(guard.take("chat-1", ["m1", "m2", "m3"])).toEqual(["m3"]);
    expect(guard.take("chat-1", ["m1", "m2", "m3"])).toEqual([]);
  });

  it("can treat a late first snapshot as new arrivals", () => {
    const guard = createArrivalGuard();
    expect(guard.take("chat-9", ["m9"], { firstSnapshotIsNew: true })).toEqual([
      "m9",
    ]);
  });

  it("re-primes after forget so reconnects do not replay", () => {
    const guard = createArrivalGuard();
    guard.take("chat-1", ["m1"]);
    guard.forget("chat-1");
    expect(guard.take("chat-1", ["m1", "m2"])).toEqual([]);
  });
});

describe("shouldIgnoreEmptyCacheSnapshot", () => {
  it("waits for the server when the first cache snapshot is empty", () => {
    expect(
      shouldIgnoreEmptyCacheSnapshot(
        { empty: true, metadata: { fromCache: true } },
        false
      )
    ).toBe(true);
    expect(
      shouldIgnoreEmptyCacheSnapshot(
        { empty: false, metadata: { fromCache: true } },
        false
      )
    ).toBe(false);
    expect(
      shouldIgnoreEmptyCacheSnapshot(
        { empty: true, metadata: { fromCache: false } },
        false
      )
    ).toBe(false);
    expect(
      shouldIgnoreEmptyCacheSnapshot(
        { empty: true, metadata: { fromCache: true } },
        true
      )
    ).toBe(false);
  });
});
