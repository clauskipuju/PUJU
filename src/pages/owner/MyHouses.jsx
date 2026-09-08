import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  collection,
  getDocs,
  deleteDoc,
  doc,
  query,
  where,
} from "firebase/firestore";

import { getAuth } from "firebase/auth";

import { db } from "../../firebase";
import { logFirebaseError } from "../../utils/firebaseError";
import { useLanguage } from "../../context/LanguageContext";
import { formatListingLocation } from "../../utils/listingDisplay";
import {
  getListingModerationStatus,
  listingStatusMessageKey,
} from "../../utils/moderation/listingModeration";
import { isLegacyUnmoderatedListing } from "../../utils/moderation/legacyHouses";
import { ownerFacingModerationReason } from "../../utils/admin/moderationDashboard";
import { MODERATION_STATUSES } from "../../utils/moderation/result";

export default function MyHouses() {
  const auth = getAuth();
  const { t } = useLanguage();

  const [houses, setHouses] = useState([]);
  const [loading, setLoading] = useState(true);

  // =====================================================
  // LOAD ONLY MY HOUSES
  // =====================================================

  const fetchHouses = async () => {
    try {
      setLoading(true);

      const user = auth.currentUser;

      // -------------------------------------------------
      // CHECK LOGIN
      // -------------------------------------------------

      if (!user) {
        setHouses([]);
        setLoading(false);

        return;
      }

      // -------------------------------------------------
      // IMPORTANT
      //
      // Only get houses belonging to CURRENT OWNER
      //
      // houses:
      // {
      //   ownerId: user.uid
      // }
      // -------------------------------------------------

      const housesRef = collection(
        db,
        "houses"
      );

      const q = query(
        housesRef,
        where(
          "ownerId",
          "==",
          user.uid
        )
      );

      const querySnapshot =
        await getDocs(q);

      const data =
        querySnapshot.docs.map(
          (houseDoc) => ({
            id: houseDoc.id,
            ...houseDoc.data(),
          })
        );

      setHouses(data);

    } catch (error) {
      logFirebaseError("owner.MyHouses.fetch", error);

      alert(
        t("houses.loadFail")
      );

      setHouses([]);

    } finally {
      setLoading(false);
    }
  };

  // =====================================================
  // LOAD WHEN PAGE OPENS
  // =====================================================

  useEffect(() => {
    fetchHouses();
  }, []);

  // =====================================================
  // DELETE HOUSE
  // =====================================================

  const deleteHouse = async (id) => {
    const confirmDelete =
      window.confirm(
        t("houses.deleteConfirm")
      );

    if (!confirmDelete) {
      return;
    }

    try {
      const user = auth.currentUser;

      // -------------------------------------------------
      // CHECK LOGIN
      // -------------------------------------------------

      if (!user) {
        alert(
          t("houses.loginFirst")
        );

        return;
      }

      // -------------------------------------------------
      // GET HOUSE
      // -------------------------------------------------

      const houseRef = doc(
        db,
        "houses",
        id
      );

      const {
        getDoc,
      } = await import(
        "firebase/firestore"
      );

      const houseSnap =
        await getDoc(houseRef);

      // -------------------------------------------------
      // HOUSE DOES NOT EXIST
      // -------------------------------------------------

      if (!houseSnap.exists()) {
        alert(
          t("houses.notFound")
        );

        fetchHouses();

        return;
      }

      const houseData =
        houseSnap.data();

      // -------------------------------------------------
      // IMPORTANT SECURITY CHECK
      //
      // Owner anaweza kufuta nyumba yake tu.
      // -------------------------------------------------

      if (
        houseData.ownerId !==
        user.uid
      ) {
        alert(
          t("houses.deleteDenied")
        );

        return;
      }

      // -------------------------------------------------
      // DELETE
      // -------------------------------------------------

      await deleteDoc(
        houseRef
      );

      alert(
        t("houses.deleteOk")
      );

      // Reload only MY houses
      fetchHouses();

    } catch (error) {
      logFirebaseError("owner.MyHouses.delete", error);

      alert(
        t("houses.deleteFail")
      );
    }
  };

  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {
    return (
      <div
        style={{
          padding: "40px",
          textAlign: "center",
        }}
      >
        <h3>
          ⏳ {t("houses.loading")}
        </h3>
      </div>
    );
  }

  // =====================================================
  // UI
  // =====================================================

  return (
    <div
      style={{
        padding: "20px",
      }}
    >

      {/* =================================================
          TITLE
      ================================================= */}

      <h2>
        🏘 {t("houses.myTitle")}
      </h2>

      {/* =================================================
          EMPTY
      ================================================= */}

      {houses.length === 0 ? (
        <div
          style={{
            padding: "30px",
            background: "#fff",
            border:
              "1px solid #ddd",
            borderRadius: "10px",
            maxWidth: "500px",
          }}
        >
          <h3>
            🏠 {t("houses.emptyTitle")}
          </h3>

          <p
            style={{
              color: "#666",
            }}
          >
            {t("houses.empty")}
          </p>
        </div>
      ) : (

        /* =================================================
           MY HOUSES
        ================================================= */

        houses.map((house) => (

          <div
            key={house.id}
            style={{
              borderRadius: "16px",
              overflow: "hidden",
              marginBottom: "20px",
              maxWidth: "560px",
              background: "linear-gradient(160deg, rgba(255,255,255,.94), rgba(248,250,252,.88))",
              border: "1px solid rgba(255,255,255,.7)",
              boxShadow: "0 18px 40px rgba(15,23,42,.10)",
            }}
          >

            {/* =================================================
                HOUSE IMAGE
            ================================================= */}

            {house.images &&
              house.images.length > 0 && (

                <img
                  src={
                    house.images[0]
                  }
                  alt={
                    house.title ||
                    "House"
                  }
                  style={{
                    width:
                      "100%",

                    height:
                      "250px",

                    objectFit:
                      "cover",
                  }}
                />

              )}

            {/* =================================================
                HOUSE INFORMATION
            ================================================= */}

            <div
              style={{
                padding:
                  "15px",
              }}
            >

              <h3>
                {house.title}
              </h3>

              {(isLegacyUnmoderatedListing(house) ||
                getListingModerationStatus(house) !==
                  MODERATION_STATUSES.APPROVED) && (
                <p style={{ color: "#9a3412", fontWeight: 700 }}>
                  {t(listingStatusMessageKey(house))}
                  {ownerFacingModerationReason(house, t)
                    ? ` — ${t("houses.ownerRejectReason", {
                        reason: ownerFacingModerationReason(house, t),
                      })}`
                    : ""}
                </p>
              )}

              <p>
                📍{" "}
                {formatListingLocation(house, t("card.locationFallback"))}
              </p>

              <p>
                💰 TZS{" "}
                {Number(
                  house.price || 0
                ).toLocaleString()}
              </p>

              <p>
                🛏{" "}
                {house.rooms || "—"} {t("card.rooms")}
              </p>

              <div
                style={{
                  display:
                    "flex",

                  gap:
                    "10px",

                  flexWrap:
                    "wrap",
                }}
              >

                {/* EDIT */}

                <Link
                  to={`/edit-house/${house.id}`}
                >
                  <button
                    style={{
                      padding:
                        "8px 15px",

                      cursor:
                        "pointer",

                      background:
                        "#1976d2",

                      color:
                        "white",

                      border:
                        "none",

                      borderRadius:
                        "5px",
                    }}
                  >
                    ✏️ {t("houses.edit")}
                  </button>
                </Link>

                {/* DELETE */}

                <button
                  onClick={() =>
                    deleteHouse(
                      house.id
                    )
                  }
                  style={{
                    background:
                      "red",

                    color:
                      "white",

                    padding:
                      "8px 15px",

                    border:
                      "none",

                    borderRadius:
                      "5px",

                    cursor:
                      "pointer",
                  }}
                >
                  🗑 {t("houses.delete")}
                </button>

              </div>

            </div>

          </div>

        ))
      )}

    </div>
  );
}