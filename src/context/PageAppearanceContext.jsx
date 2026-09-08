import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { logFirebaseError } from "../utils/firebaseError";
import {
  DEFAULT_PAGE_APPEARANCE,
  PAGE_APPEARANCE_COLLECTION,
  PAGE_APPEARANCE_IDS,
  resolvePageAppearance,
} from "../utils/cms/pageAppearance";

const PageAppearanceContext = createContext(null);

export function PageAppearanceProvider({ children }) {
  const [pages, setPages] = useState({});

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const next = {};
      await Promise.all(
        PAGE_APPEARANCE_IDS.map(async (pageId) => {
          try {
            const snap = await getDoc(doc(db, PAGE_APPEARANCE_COLLECTION, pageId));
            next[pageId] = resolvePageAppearance(snap.exists() ? snap.data() : null);
          } catch (error) {
            logFirebaseError("pageAppearance.load", error);
            next[pageId] = resolvePageAppearance(null);
          }
        })
      );
      if (!cancelled) {
        setPages(next);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(
    () => ({
      pages,
      getPage(pageId) {
        return pages[pageId] || resolvePageAppearance(null);
      },
      setPage(pageId, raw) {
        setPages((prev) => ({
          ...prev,
          [pageId]: resolvePageAppearance(raw),
        }));
      },
    }),
    [pages]
  );

  return (
    <PageAppearanceContext.Provider value={value}>
      {children}
    </PageAppearanceContext.Provider>
  );
}

export function usePageAppearance(pageId) {
  const shared = useContext(PageAppearanceContext);
  if (!shared) {
    return resolvePageAppearance(null);
  }
  return shared.getPage(pageId);
}

export function usePageAppearanceStore() {
  return useContext(PageAppearanceContext);
}

export { DEFAULT_PAGE_APPEARANCE };
