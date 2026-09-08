import { useEffect, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import Navbar from "../components/Navbar";
import HouseCard from "../components/HouseCard";
import { db } from "../firebase";
import {
  loadAccessibleFavoriteHouses,
  toggleUserFavorite,
} from "../utils/favorites";
import { logFirebaseError } from "../utils/firebaseError";
import { useLanguage } from "../context/LanguageContext";
import "../styles/Home.css";
import "../styles/MyFavorites.css";

function MyFavorites() {
  const { t } = useLanguage();
  const [houses, setHouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyHouseId, setBusyHouseId] = useState("");

  useEffect(() => {
    const fetchFavorites = async () => {
      const auth = getAuth();
      const user = auth.currentUser;

      if (!user) {
        setLoading(false);
        return;
      }

      try {
        setLoadError("");

        const favQuery = query(
          collection(db, "favorites"),
          where("userId", "==", user.uid)
        );

        const favSnapshot = await getDocs(favQuery);

        const favoriteIds = favSnapshot.docs.map(
          (favoriteDoc) => favoriteDoc.data().houseId
        );

        if (favoriteIds.length === 0) {
          setHouses([]);
          setLoading(false);
          return;
        }

        const favoriteHouses = await loadAccessibleFavoriteHouses(
          favoriteIds,
          async (houseId) => {
            try {
              const houseSnap = await getDoc(doc(db, "houses", houseId));
              return houseSnap.exists()
                ? { id: houseSnap.id, ...houseSnap.data() }
                : null;
            } catch (error) {
              logFirebaseError("MyFavorites.house", error);
              return null;
            }
          }
        );

        setHouses(favoriteHouses);
      } catch (error) {
        logFirebaseError("MyFavorites.fetchFavorites", error);
        setLoadError(t("favorites.loadError"));
        setHouses([]);
      } finally {
        setLoading(false);
      }
    };

    fetchFavorites();
  }, [t]);

  const handleToggleFavorite = async (houseId) => {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      setActionError(t("home.loginFirst"));
      return;
    }

    const previousHouses = houses;

    try {
      setActionError("");
      setBusyHouseId(houseId);
      setHouses((prev) => prev.filter((house) => house.id !== houseId));

      const result = await toggleUserFavorite(user.uid, houseId);

      if (result.favorited) {
        setHouses(previousHouses);
      }
    } catch (error) {
      logFirebaseError("MyFavorites.toggleFavorite", error);
      setHouses(previousHouses);
      setActionError(t("favorites.updateFail"));
    } finally {
      setBusyHouseId("");
    }
  };

  return (
    <div className="favorites-page puju-app-shell">
      <Navbar />
      <h1>❤️ {t("favorites.title")}</h1>

      {loading ? (
        <p className="empty">{t("favorites.loading")}</p>
      ) : loadError ? (
        <p className="empty puju-error">{loadError}</p>
      ) : (
        <>
          {actionError ? (
            <p className="empty puju-error">{actionError}</p>
          ) : null}
          {houses.length === 0 ? (
            <div className="puju-empty">
              {t("favorites.empty")}
            </div>
          ) : (
            <div className="house-grid">
              {houses.map((house) => (
                <HouseCard
                  key={house.id}
                  house={house}
                  isFavorite
                  onToggleFavorite={handleToggleFavorite}
                  favoriteBusy={busyHouseId === house.id}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default MyFavorites;
