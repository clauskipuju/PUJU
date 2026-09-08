import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "./AuthContext";
import {
  countUnreadNotifications,
  createArrivalGuard,
  isUnreadNotification,
  shouldIgnoreEmptyCacheSnapshot,
} from "../utils/activityCounts";
import { ownedNotificationsQuery } from "../utils/notificationsInbox";
import { logFirebaseError } from "../utils/firebaseError";
import { playNotificationSound, showHiddenTabNotification } from "../utils/notificationSound";
import {
  countAccessibleFavorites,
  favoriteIdsFromDocs,
} from "../utils/favorites";

const ActivityCountsContext = createContext(null);

export function ActivityCountsProvider({ children }) {
  const { user } = useAuth();
  const value = useActivityCountsSource(user);

  return (
    <ActivityCountsContext.Provider value={value}>
      {children}
    </ActivityCountsContext.Provider>
  );
}

export function useActivityCountsSource(user) {
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [favoritesCount, setFavoritesCount] = useState(0);
  const notificationGuardRef = useRef(null);

  useEffect(() => {
    if (!user?.uid) {
      notificationGuardRef.current?.reset();
      notificationGuardRef.current = null;
      setUnreadNotifications(0);
      setFavoritesCount(0);
      return;
    }

    const uid = user.uid;
    const notificationGuard = createArrivalGuard();
    notificationGuardRef.current = notificationGuard;
    let favoritesGeneration = 0;

    const unsubscribeNotifications = onSnapshot(
      ownedNotificationsQuery(collection(db, "notifications"), uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot?.metadata?.hasPendingWrites) {
          return;
        }
        if (shouldIgnoreEmptyCacheSnapshot(
          snapshot,
          notificationGuard.isPrimed("notifications")
        )) {
          return;
        }

        const docs = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));
        setUnreadNotifications(countUnreadNotifications(docs));

        const arrived = notificationGuard.take(
          "notifications",
          docs.map((item) => item.id)
        );
        const unreadArrived = arrived
          .map((id) => docs.find((item) => item.id === id))
          .filter((item) => item && isUnreadNotification(item));
        if (unreadArrived.length > 0) {
          playNotificationSound();
          showHiddenTabNotification({
            title: unreadArrived[0].title || "KIPUJU",
            body: unreadArrived[0].message || "",
          });
        }
      },
      (error) => {
        logFirebaseError("useActivityCounts.notifications", error);
      }
    );

    const unsubscribeFavorites = onSnapshot(
      query(collection(db, "favorites"), where("userId", "==", uid)),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (shouldIgnoreEmptyCacheSnapshot(
          snapshot,
          notificationGuard.isPrimed("favorites")
        )) {
          return;
        }
        notificationGuard.take(
          "favorites",
          snapshot.docs.map((item) => item.id)
        );

        const started = ++favoritesGeneration;
        const ids = favoriteIdsFromDocs(
          snapshot.docs.map((item) => item.data())
        );
        countAccessibleFavorites(ids, async (houseId) => {
          try {
            const houseSnap = await getDoc(doc(db, "houses", houseId));
            return houseSnap.exists()
              ? { id: houseSnap.id, ...houseSnap.data() }
              : null;
          } catch (error) {
            logFirebaseError("useActivityCounts.favoriteHouse", error);
            return null;
          }
        }).then((count) => {
          if (started !== favoritesGeneration) {
            return;
          }
          setFavoritesCount(count);
        }).catch((error) => {
          logFirebaseError("useActivityCounts.favoritesCount", error);
        });
      },
      (error) => {
        logFirebaseError("useActivityCounts.favorites", error);
      }
    );

    return () => {
      favoritesGeneration += 1;
      unsubscribeNotifications();
      unsubscribeFavorites();
      notificationGuard.reset();
      if (notificationGuardRef.current === notificationGuard) {
        notificationGuardRef.current = null;
      }
    };
  }, [user?.uid]);

  return { unreadNotifications, favoritesCount };
}

export function useActivityCounts() {
  const shared = useContext(ActivityCountsContext);

  if (shared) {
    return shared;
  }

  return { unreadNotifications: 0, favoritesCount: 0 };
}
