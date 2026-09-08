import {
  addDoc,
  collection,
  deleteDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import { isPubliclyVisibleListing } from "./moderation/listingModeration.js";
import { sanitizePublicListings } from "./payments/listingContacts.js";

/**
 * Toggle an existing favorites/{id} document for this user + house.
 * Uses the current fields only: userId, houseId, createdAt.
 * Does not create duplicate favorites or touch the houses collection.
 */
export async function toggleUserFavorite(userId, houseId) {
  if (!userId || !houseId) {
    throw new Error("toggleUserFavorite requires userId and houseId");
  }

  const snapshot = await getDocs(
    query(
      collection(db, "favorites"),
      where("userId", "==", userId),
      where("houseId", "==", houseId)
    )
  );

  if (!snapshot.empty) {
    await deleteDoc(snapshot.docs[0].ref);
    return { favorited: false };
  }

  await addDoc(collection(db, "favorites"), {
    userId,
    houseId,
    createdAt: new Date(),
  });

  return { favorited: true };
}

export function favoriteIdsFromDocs(docs) {
  return (docs || [])
    .map((item) => String(item?.houseId || "").trim())
    .filter(Boolean);
}

/**
 * Load house docs for a user's favorite IDs.
 * Unpublished, deleted, or permission-denied listings are skipped so one
 * inaccessible house cannot fail the whole Favorites page.
 */
export async function loadAccessibleFavoriteHouses(favoriteIds, readHouse) {
  if (typeof readHouse !== "function") {
    return [];
  }

  const ids = Array.isArray(favoriteIds) ? favoriteIds : [];
  const houses = await Promise.all(
    ids.map(async (houseId) => {
      if (!houseId) {
        return null;
      }
      try {
        const house = await readHouse(houseId);
        if (!house || !isPubliclyVisibleListing(house)) {
          return null;
        }
        return house;
      } catch {
        return null;
      }
    })
  );

  return sanitizePublicListings(houses.filter(Boolean));
}

export async function countAccessibleFavorites(favoriteIds, readHouse) {
  const houses = await loadAccessibleFavoriteHouses(favoriteIds, readHouse);
  return houses.length;
}
