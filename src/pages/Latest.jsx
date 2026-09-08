import { useCallback, useEffect, useRef, useState } from "react";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import Navbar from "../components/Navbar";
import HouseCard from "../components/HouseCard";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useLatestListings } from "../context/LatestListingsContext";
import { usePageAppearance } from "../context/PageAppearanceContext";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";
import { toggleUserFavorite } from "../utils/favorites";
import { logFirebaseError } from "../utils/firebaseError";
import LocationSelects from "../components/LocationSelects";
import {
  PUBLIC_HOUSE_PAGE_SIZE,
  loadPublicHousePage,
} from "../utils/moderation/listingModeration";
import "../styles/Home.css";
import "../styles/MyFavorites.css";

export default function Latest() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const browseAppearance = usePageAppearance("browse");
  const browseBackground = appearanceBackgroundStyle(browseAppearance);
  const { markLatestViewed } = useLatestListings();
  const markedViewed = useRef(false);
  const cursorRef = useRef(null);
  const [houses, setHouses] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("");
  const [selectedDistrict, setSelectedDistrict] = useState("");
  const [favorites, setFavorites] = useState([]);
  const [busyHouseId, setBusyHouseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState("");

  const fetchPage = useCallback(async ({ append = false } = {}) => {
    try {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadError("");
        setLoading(true);
        cursorRef.current = null;
      }

      const page = await loadPublicHousePage({
        getDocsImpl: getDocs,
        queryImpl: query,
        whereImpl: where,
        orderByImpl: orderBy,
        limitImpl: limit,
        startAfterImpl: startAfter,
        housesRef: collection(db, "houses"),
        location: { region: selectedRegion, district: selectedDistrict },
        pageSize: PUBLIC_HOUSE_PAGE_SIZE,
        cursor: append ? cursorRef.current : null,
      });

      cursorRef.current = page.cursor;
      setHasMore(page.hasMore);
      setHouses((prev) => (append ? [...prev, ...page.houses] : page.houses));

      if (!append && !markedViewed.current) {
        markedViewed.current = true;
        markLatestViewed();
      }
    } catch (error) {
      logFirebaseError(append ? "Latest.loadMore" : "Latest.loadPage", error);
      setLoadError("latest.loadError");
      if (!append) {
        setHouses([]);
        setHasMore(false);
        cursorRef.current = null;
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [selectedRegion, selectedDistrict, markLatestViewed]);

  useEffect(() => {
    fetchPage({ append: false });
  }, [fetchPage]);

  useEffect(() => {
    const loadFavorites = async () => {
      if (!user?.uid) {
        setFavorites([]);
        return;
      }

      try {
        const snapshot = await getDocs(
          query(collection(db, "favorites"), where("userId", "==", user.uid))
        );
        setFavorites(
          snapshot.docs.map((favoriteDoc) => favoriteDoc.data().houseId)
        );
      } catch (error) {
        logFirebaseError("Latest.loadFavorites", error);
      }
    };

    loadFavorites();
  }, [user?.uid]);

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
      logFirebaseError("Latest.toggleFavorite", error);
      setFavorites((prev) => {
        const without = prev.filter((id) => id !== houseId);
        return wasFavorite ? [...without, houseId] : without;
      });
      alert(t("home.favoriteFail"));
    } finally {
      setBusyHouseId("");
    }
  };

  const hasLocationFilter = Boolean(selectedRegion || selectedDistrict);

  return (
    <div
      className={`favorites-page latest-page puju-app-shell${
        browseBackground ? " page-appearance-active" : ""
      }`}
      style={browseBackground || undefined}
    >
      <Navbar />
      <h1>🏠 {t("latest.title")}</h1>
      <p className="latest-lead">{t("latest.subtitle")}</p>

      <div className="search-box latest-location-filters">
        <LocationSelects
          allowAll
          region={selectedRegion}
          district={selectedDistrict}
          onChange={({ region, district }) => {
            setSelectedRegion(region);
            setSelectedDistrict(district);
          }}
          regionLabel={t("home.region")}
          districtLabel={t("home.district")}
          allRegionsLabel={t("home.allRegions")}
          allDistrictsLabel={t("home.allDistricts")}
          regionId="latest-region"
          districtId="latest-district"
        />
      </div>

      {loading ? (
        <p className="empty">{t("latest.loading")}</p>
      ) : loadError ? (
        <p className="empty puju-error">{t(loadError)}</p>
      ) : houses.length === 0 ? (
        <div className="puju-empty">
          {hasLocationFilter ? t("latest.noLocationMatches") : t("latest.empty")}
        </div>
      ) : (
        <>
          <div className="house-grid">
            {houses.map((house) => (
              <HouseCard
                key={house.id}
                house={house}
                isFavorite={favorites.includes(house.id)}
                onToggleFavorite={toggleFavorite}
                favoriteBusy={busyHouseId === house.id}
              />
            ))}
          </div>
          {hasMore ? (
            <div className="listing-load-more">
              <button
                type="button"
                className="puju-btn puju-btn--primary"
                disabled={loadingMore}
                onClick={() => fetchPage({ append: true })}
              >
                {loadingMore ? t("latest.loading") : t("listings.loadMore")}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
