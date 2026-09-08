import { describe, expect, it } from "vitest";
import {
  countAccessibleFavorites,
  favoriteIdsFromDocs,
  loadAccessibleFavoriteHouses,
} from "./favorites.js";

describe("loadAccessibleFavoriteHouses", () => {
  it("returns an empty list when there is no reader", async () => {
    await expect(loadAccessibleFavoriteHouses(["h1"])).resolves.toEqual([]);
  });

  it("keeps houses that still exist", async () => {
    const houses = await loadAccessibleFavoriteHouses(
      ["keep", "gone"],
      async (houseId) => (houseId === "keep" ? { id: houseId, title: "Stay" } : null)
    );

    expect(houses).toEqual([{ id: "keep", title: "Stay" }]);
  });

  it("skips permission-denied and missing listings instead of failing", async () => {
    const houses = await loadAccessibleFavoriteHouses(
      ["ok", "denied", "", "missing"],
      async (houseId) => {
        if (houseId === "denied") {
          throw Object.assign(new Error("Missing or insufficient permissions."), {
            code: "permission-denied",
          });
        }
        if (houseId === "ok") {
          return { id: houseId };
        }
        return null;
      }
    );

    expect(houses).toEqual([{ id: "ok" }]);
  });

  it("does not treat unpublished listings as visible favorites", async () => {
    const houses = await loadAccessibleFavoriteHouses(
      ["public", "pending", "rejected"],
      async (houseId) => {
        if (houseId === "public") {
          return { id: houseId, moderationStatus: "approved" };
        }
        if (houseId === "pending") {
          return { id: houseId, moderationStatus: "pending" };
        }
        return { id: houseId, moderationStatus: "rejected" };
      }
    );

    expect(houses).toEqual([{ id: "public", moderationStatus: "approved" }]);
  });

  it("strips phone and WhatsApp from favorite house objects", async () => {
    const houses = await loadAccessibleFavoriteHouses(
      ["public"],
      async () => ({
        id: "public",
        title: "Room",
        moderationStatus: "approved",
        phone: "0712000000",
        whatsapp: "0755000000",
        ownerEmail: "secret@example.com",
      })
    );
    expect(houses).toEqual([{ id: "public", title: "Room", moderationStatus: "approved" }]);
  });
});

describe("countAccessibleFavorites", () => {
  it("counts only houses the reader can still see", async () => {
    expect(favoriteIdsFromDocs([{ houseId: "a" }, { houseId: "" }, { houseId: "b" }])).toEqual([
      "a",
      "b",
    ]);
    await expect(
      countAccessibleFavorites(["a", "gone", "pending"], async (houseId) => {
        if (houseId === "a") {
          return { id: "a", moderationStatus: "approved" };
        }
        if (houseId === "pending") {
          return { id: "pending", moderationStatus: "pending" };
        }
        throw Object.assign(new Error("denied"), { code: "permission-denied" });
      })
    ).resolves.toBe(1);
  });
});
