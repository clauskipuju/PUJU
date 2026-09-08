import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLocation } from "react-router-dom";
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "./AuthContext";
import { logFirebaseError } from "../utils/firebaseError";
import { countNewPublicHouses } from "../utils/moderation/listingModeration";
import {
  LATEST_SEEN_PROFILE_FIELD,
  clearLatestViewIds,
  getBrowserStorage,
  readLastSeenMs,
  resolveLastSeenMs,
  writeLastSeenMs,
} from "../utils/latestListings";

const LatestListingsContext = createContext(null);

function browserStorage() {
  return getBrowserStorage();
}

export function LatestListingsProvider({ children }) {
  const { user, profile } = useAuth();
  const { pathname } = useLocation();
  const uid = user?.uid || "";
  const [newCount, setNewCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [lastSeenMs, setLastSeenMs] = useState(() =>
    readLastSeenMs(browserStorage(), uid)
  );

  useEffect(() => {
    const stored = readLastSeenMs(browserStorage(), uid);
    const next = resolveLastSeenMs(
      uid ? profile?.[LATEST_SEEN_PROFILE_FIELD] : null,
      stored
    );
    setLastSeenMs(next);
  }, [uid, profile]);

  const persistLastSeen = useCallback(
    async (ms) => {
      const value = Number(ms);
      if (!Number.isFinite(value) || value <= 0) {
        return;
      }

      writeLastSeenMs(browserStorage(), uid, value);
      setLastSeenMs((prev) => (prev == null ? value : Math.max(prev, value)));

      if (!uid) {
        return;
      }

      try {
        await updateDoc(doc(db, "users", uid), {
          [LATEST_SEEN_PROFILE_FIELD]: new Date(value),
        });
      } catch (error) {
        logFirebaseError("LatestListings.persistLastSeen", error);
      }
    },
    [uid]
  );

  const refreshNewCount = useCallback(async () => {
    try {
      setLoadError("");
      setLoading(true);
      const count = await countNewPublicHouses({
        getDocsImpl: getDocs,
        queryImpl: query,
        whereImpl: where,
        orderByImpl: orderBy,
        limitImpl: limit,
        startAfterImpl: startAfter,
        housesRef: collection(db, "houses"),
        lastSeenMs,
      });
      setNewCount(count);
    } catch (error) {
      logFirebaseError("LatestListings.refreshNewCount", error);
      setLoadError("latest.loadError");
      setNewCount(0);
    } finally {
      setLoading(false);
    }
  }, [lastSeenMs]);

  useEffect(() => {
    refreshNewCount();
  }, [refreshNewCount]);

  useEffect(() => {
    if (pathname === "/latest") {
      return;
    }

    clearLatestViewIds(browserStorage());
  }, [pathname]);

  const markHomeVisited = useCallback(() => {
    persistLastSeen(Date.now());
  }, [persistLastSeen]);

  const markLatestViewed = useCallback(() => {
    persistLastSeen(Date.now());
  }, [persistLastSeen]);

  const value = useMemo(
    () => ({
      houses: [],
      newHouses: [],
      newCount,
      lastSeenMs,
      loading,
      loadError,
      refreshPublicHouses: refreshNewCount,
      refreshNewCount,
      markHomeVisited,
      markLatestViewed,
    }),
    [
      newCount,
      lastSeenMs,
      loading,
      loadError,
      refreshNewCount,
      markHomeVisited,
      markLatestViewed,
    ]
  );

  return (
    <LatestListingsContext.Provider value={value}>
      {children}
    </LatestListingsContext.Provider>
  );
}

export function useLatestListings() {
  const context = useContext(LatestListingsContext);

  if (!context) {
    return {
      houses: [],
      newHouses: [],
      newCount: 0,
      lastSeenMs: null,
      loading: false,
      loadError: "",
      refreshPublicHouses: async () => {},
      refreshNewCount: async () => {},
      markHomeVisited: () => {},
      markLatestViewed: () => {},
    };
  }

  return context;
}
