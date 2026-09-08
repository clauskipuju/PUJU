import { useCallback, useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  orderBy,
  startAfter,
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";

import { db } from "../firebase";
import Navbar from "../components/Navbar";
import HomePageContent from "../components/home/HomePageContent";
import {
  logFirebaseError,
} from "../utils/firebaseError";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useLatestListings } from "../context/LatestListingsContext";
import {
  LISTING_DATE_FILTERS,
  filterAndSortListings,
  formatHomeResultCount,
  getListingDateFilterRange,
  listingDateRangeToCreatedAtBounds,
  sortListingsByCreatedAt,
} from "../utils/listingDisplay";
import { toggleUserFavorite } from "../utils/favorites";
import { isStaleListFetch, nextListFetchGeneration } from "../utils/listFetch";
import {
  loadPublicHousePageWithIndexFallback,
  PUBLIC_HOUSE_PAGE_SIZE,
} from "../utils/moderation/listingModeration";
import {
  ADS_COLLECTION,
  CMS_ANNOUNCEMENT_DOC,
  CMS_COLLECTION,
  CMS_FEATURED_DOC,
  CMS_HOME_DOC,
  MAX_FEATURED_HOUSES,
  homeCmsLoadFailedFallback,
  sanitizeAnnouncement,
  sanitizeFeatured,
  sanitizeHomeConfig,
  selectFeaturedHouses,
  selectVisibleAds,
} from "../utils/cms/homeCms";

import { usePageAppearance } from "../context/PageAppearanceContext";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";

import "../styles/Home.css";

function Home() {
  const { t, language } = useLanguage();
  const { loading: authLoading } = useAuth();
  const { markHomeVisited } = useLatestListings();
  const homeAppearance = usePageAppearance("home");
  const contactAppearance = usePageAppearance("contact");
  const [houses, setHouses] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [selectedRegion, setSelectedRegion] = useState("");
  const [selectedDistrict, setSelectedDistrict] = useState("");
  const [dateFilter, setDateFilter] = useState(LISTING_DATE_FILTERS.ALL);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [favorites, setFavorites] = useState([]);
  const [busyHouseId, setBusyHouseId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [cms, setCms] = useState(homeCmsLoadFailedFallback);
  const [featuredHouses, setFeaturedHouses] = useState([]);
  const cursorRef = useRef(null);
  const fetchGenRef = useRef(0);
  const [indexFallback, setIndexFallback] = useState(false);

  const auth = getAuth();
  const [user, setUser] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    return () => unsubscribe();
  }, [auth]);

  useEffect(() => {
    if (authLoading) {
      return;
    }

    markHomeVisited();
  }, [authLoading, markHomeVisited]);

  const toggleFavorite = async (houseId) => {
    if (!user) {
      alert(t("home.loginFirst"));
      return;
    }

    const wasFavorite = favorites.includes(houseId);

    try {
      setBusyHouseId(houseId);
      setFavorites((prev) =>
        wasFavorite
          ? prev.filter((id) => id !== houseId)
          : [...prev, houseId]
      );

      const result = await toggleUserFavorite(user.uid, houseId);

      setFavorites((prev) => {
        const without = prev.filter((id) => id !== houseId);
        return result.favorited ? [...without, houseId] : without;
      });
    } catch (error) {
      logFirebaseError("Home.toggleFavorite", error);
      setFavorites((prev) => {
        const without = prev.filter((id) => id !== houseId);
        return wasFavorite ? [...without, houseId] : without;
      });
      alert(t("home.favoriteFail"));
    } finally {
      setBusyHouseId("");
    }
  };

  useEffect(() => {
    const fetchCms = async () => {
      try {
        const [homeSnap, announcementSnap, featuredSnap] = await Promise.all([
          getDoc(doc(db, CMS_COLLECTION, CMS_HOME_DOC)),
          getDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DOC)),
          getDoc(doc(db, CMS_COLLECTION, CMS_FEATURED_DOC)),
        ]);

        let ads = [];
        try {
          const adsSnap = await getDocs(
            query(collection(db, ADS_COLLECTION), where("enabled", "==", true), limit(10))
          );
          ads = adsSnap.docs.map((adDoc) => ({ id: adDoc.id, ...adDoc.data() }));
        } catch (adsError) {
          logFirebaseError("Home.ads", adsError);
        }

        setCms({
          config: sanitizeHomeConfig(homeSnap.exists() ? homeSnap.data() : null),
          announcement: sanitizeAnnouncement(
            announcementSnap.exists() ? announcementSnap.data() : null
          ),
          featured: sanitizeFeatured(featuredSnap.exists() ? featuredSnap.data() : null),
          ads,
        });

        const featuredConfig = sanitizeFeatured(
          featuredSnap.exists() ? featuredSnap.data() : null
        );
        if (featuredConfig.enabled && featuredConfig.houseIds.length) {
          const featuredDocs = await Promise.all(
            featuredConfig.houseIds.slice(0, MAX_FEATURED_HOUSES).map(async (houseId) => {
              try {
                const houseSnap = await getDoc(doc(db, "houses", houseId));
                return houseSnap.exists()
                  ? { id: houseSnap.id, ...houseSnap.data() }
                  : null;
              } catch (error) {
                logFirebaseError("Home.featuredHouse", error);
                return null;
              }
            })
          );
          setFeaturedHouses(
            selectFeaturedHouses(
              featuredDocs.filter(Boolean),
              featuredConfig.houseIds
            )
          );
        } else {
          setFeaturedHouses([]);
        }
      } catch (error) {
        logFirebaseError("Home.cms", error);
        setCms(homeCmsLoadFailedFallback());
        setFeaturedHouses([]);
      }
    };

    fetchCms();
  }, []);

  const enrichOwnerNames = async (data) => {
    if (!user) {
      return data;
    }

    const missingOwnerIds = [
      ...new Set(
        data
          .filter((house) => !String(house.ownerName || "").trim() && house.ownerId)
          .map((house) => house.ownerId)
      ),
    ];

    const ownerNames = {};
    await Promise.all(
      missingOwnerIds.map(async (ownerId) => {
        try {
          const ownerSnap = await getDoc(doc(db, "userPublic", ownerId));
          if (ownerSnap.exists()) {
            ownerNames[ownerId] = ownerSnap.data().fullName || "";
          }
        } catch (error) {
          logFirebaseError("Home.ownerName", error);
        }
      })
    );

    return data.map((house) => ({
      ...house,
      ownerName:
        String(house.ownerName || "").trim() || ownerNames[house.ownerId] || "",
    }));
  };

  const fetchHouses = useCallback(
    async ({ append = false } = {}) => {
      const generation = nextListFetchGeneration(fetchGenRef.current, append);
      if (!append) {
        fetchGenRef.current = generation;
      }

      try {
        if (append) {
          setLoadingMore(true);
        } else {
          setLoadError("");
          setLoading(true);
          cursorRef.current = null;
        }

        const dateRange = getListingDateFilterRange(
          dateFilter,
          new Date(),
          customFrom,
          customTo
        );
        const dateBounds = listingDateRangeToCreatedAtBounds(dateRange);

        const page = await loadPublicHousePageWithIndexFallback({
          getDocsImpl: getDocs,
          queryImpl: query,
          whereImpl: where,
          orderByImpl: orderBy,
          limitImpl: limit,
          startAfterImpl: startAfter,
          housesRef: collection(db, "houses"),
          location: { region: selectedRegion, district: selectedDistrict },
          postedFromMs: dateBounds?.fromMs,
          postedToMs: dateBounds?.toMs,
          sortDirection: "desc",
          pageSize: PUBLIC_HOUSE_PAGE_SIZE,
          cursor: append ? cursorRef.current : null,
        });

        if (isStaleListFetch(generation, fetchGenRef.current)) {
          return;
        }

        const data = await enrichOwnerNames(page.houses);
        if (isStaleListFetch(generation, fetchGenRef.current)) {
          return;
        }

        cursorRef.current = page.cursor;
        setHasMore(page.hasMore);
        setIndexFallback(Boolean(page.usedIndexFallback));
        setLoadError(page.usedIndexFallback ? t("home.indexFallback") : "");
        setHouses((prev) =>
          append
            ? sortListingsByCreatedAt([...prev, ...data])
            : sortListingsByCreatedAt(data)
        );
      } catch (error) {
        if (isStaleListFetch(generation, fetchGenRef.current)) {
          return;
        }
        logFirebaseError("Home.fetchHouses", error);
        setLoadError(t("home.loadError"));
        setIndexFallback(false);
        if (!append) {
          setHouses([]);
          setHasMore(false);
          cursorRef.current = null;
        }
      } finally {
        if (!isStaleListFetch(generation, fetchGenRef.current)) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [selectedRegion, selectedDistrict, dateFilter, customFrom, customTo, t, user]
  );

  useEffect(() => {
    fetchHouses({ append: false });
  }, [fetchHouses]);

  useEffect(() => {
    const loadFavorites = async () => {
      if (!user) {
        setFavorites([]);
        return;
      }

      try {
        const favSnapshot = await getDocs(
          query(collection(db, "favorites"), where("userId", "==", user.uid))
        );
        setFavorites(
          favSnapshot.docs.map((favoriteDoc) => favoriteDoc.data().houseId)
        );
      } catch (error) {
        logFirebaseError("Home.favorites", error);
        setFavorites([]);
      }
    };

    loadFavorites();
  }, [user]);

  const filteredHouses = filterAndSortListings({
    houses,
    search,
    selectedType,
    selectedRegion,
    selectedDistrict,
    dateFilter,
    customFrom,
    customTo,
  });

  const hasActiveFilters =
    Boolean(search) ||
    Boolean(selectedType) ||
    Boolean(selectedRegion) ||
    Boolean(selectedDistrict) ||
    dateFilter !== LISTING_DATE_FILTERS.ALL;

  const needsClientFilterScan =
    Boolean(String(search || "").trim()) ||
    Boolean(selectedType) ||
    (indexFallback &&
      (Boolean(selectedRegion) ||
        Boolean(selectedDistrict) ||
        dateFilter !== LISTING_DATE_FILTERS.ALL));

  useEffect(() => {
    const scanLimit = PUBLIC_HOUSE_PAGE_SIZE * 10;
    if (!needsClientFilterScan || loading || loadingMore || !hasMore) {
      return;
    }
    if (houses.length >= scanLimit) {
      return;
    }
    fetchHouses({ append: true });
  }, [
    needsClientFilterScan,
    loading,
    loadingMore,
    hasMore,
    houses.length,
    fetchHouses,
  ]);

  const ads = selectVisibleAds(cms.ads);

  return (
    <div>
      <Navbar />

      <HomePageContent
        config={cms.config}
        announcement={cms.announcement}
        ads={ads}
        featuredHouses={featuredHouses}
        latestHouses={filteredHouses}
        search={search}
        onSearchChange={setSearch}
        selectedType={selectedType}
        onTypeChange={setSelectedType}
        selectedRegion={selectedRegion}
        onRegionChange={setSelectedRegion}
        selectedDistrict={selectedDistrict}
        onDistrictChange={setSelectedDistrict}
        dateFilter={dateFilter}
        onDateFilterChange={setDateFilter}
        customFrom={customFrom}
        customTo={customTo}
        onCustomFromChange={setCustomFrom}
        onCustomToChange={setCustomTo}
        onSearchSubmit={() => fetchHouses({ append: false })}
        resultCountLabel={formatHomeResultCount(filteredHouses.length, t)}
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        favoriteBusyHouseId={busyHouseId}
        loading={loading}
        loadingMore={loadingMore}
        hasMore={hasMore}
        onLoadMore={() => fetchHouses({ append: true })}
        loadError={loadError}
        hasActiveFilters={hasActiveFilters}
        t={t}
        language={language}
        appearance={homeAppearance}
      />

      <section className="why-section">
        <h2>⭐ {t("home.whyTitle")}</h2>

        <div className="why-grid">
          <div className="why-card">
            <h3>🏠 {t("home.whyVerified")}</h3>
            <p>
              {t("home.whyVerifiedText")}
            </p>
          </div>

          <div className="why-card">
            <h3>📍 {t("home.whyMaps")}</h3>
            <p>
              {t("home.whyMapsText")}
            </p>
          </div>

          <div className="why-card">
            <h3>💬 {t("home.whyContact")}</h3>
            <p>
              {t("home.whyContactText")}
            </p>
          </div>

          <div className="why-card">
            <h3>⚡ {t("home.whySearch")}</h3>
            <p>
              {t("home.whySearchText")}
            </p>
          </div>
        </div>
      </section>

      <footer style={appearanceBackgroundStyle(contactAppearance) || undefined}>
        <h2>🏠 {t("home.footerTitle")}</h2>

        <p>
          {t("home.footerText")}
        </p>

        <p style={{ marginTop: "20px", opacity: 0.8 }}>
          © {new Date().getFullYear()} KIPUJU. {t("home.rights")}
        </p>
      </footer>
    </div>
  );
}

export default Home;
