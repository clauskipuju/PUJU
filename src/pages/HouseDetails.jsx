import ReviewSection from "../components/ReviewSection";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import { useNavigate, useParams } from "react-router-dom";
import "leaflet/dist/leaflet.css";
import { useEffect, useState } from "react";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import {
  isPlausibleAuthUid,
  participantTypeFromRole,
  startParticipantConversation,
} from "../utils/conversationId";
import { counterpartyKindFromRole } from "../utils/conversationLabel";
import {
  describeFirestoreFailure,
  formatFirestoreFailure,
  logFirebaseError,
} from "../utils/firebaseError";
import ListingContactPanel from "../components/ListingContactPanel";
import { omitSensitiveContactFromPublicHouse } from "../utils/addHouse";
import { useLanguage } from "../context/LanguageContext";
import {
  formatListingLocation,
  formatListingPostedAt,
  getListingPosterName,
  getListingTimestamp,
} from "../utils/listingDisplay";
import {
  canViewListing,
  getListingModerationStatus,
  isUnpublishedListingAccessError,
  listingStatusMessageKey,
} from "../utils/moderation/listingModeration";
import { MODERATION_STATUSES } from "../utils/moderation/result";
import { isLegacyUnmoderatedListing } from "../utils/moderation/legacyHouses";
import {
  REPORT_REASONS,
  REPORT_REASON_MESSAGE_KEYS,
  buildReportRecord,
} from "../utils/moderation/reports";
import "../styles/HouseDetails.css";

delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

function HouseDetails() {
  const { id } = useParams();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { user, role, loading: authLoading } = useAuth();
  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState("");

  const [house, setHouse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedImage, setSelectedImage] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("inappropriate_image");
  const [reportDescription, setReportDescription] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [reportSending, setReportSending] = useState(false);

  useEffect(() => {
    const fetchHouse = async () => {
      try {
        setLoadError("");
        const docRef = doc(db, "houses", id);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data();
          const ownListing = Boolean(user?.uid && data.ownerId === user.uid);
          setHouse(
            ownListing ? data : omitSensitiveContactFromPublicHouse(data)
          );
        }
      } catch (error) {
        logFirebaseError("HouseDetails.fetch", error);
        if (!isUnpublishedListingAccessError(error)) {
          setLoadError(t("details.loadError"));
        }
      } finally {
        setLoading(false);
      }
    };

    fetchHouse();
  }, [id, user?.uid]);

  const houseOwnerId = isPlausibleAuthUid(house?.ownerId)
    ? house.ownerId
    : "";

  const handleStartChat = async () => {
    if (!user) {
      return;
    }

    if (authLoading) {
      return;
    }

    if (!houseOwnerId) {
      setChatError(t("chat.noOwner"));
      return;
    }

    setStartingChat(true);
    setChatError("");

    const participantType = participantTypeFromRole(role);

    try {
      const started = await startParticipantConversation({
        setDoc,
        updateDoc,
        doc,
        db,
        serverTimestamp,
        houseId: id,
        ownerId: houseOwnerId,
        tenantId: participantType === "agent" ? "" : user.uid,
        agentId: participantType === "agent" ? user.uid : "",
        participantType,
        currentUserId: user.uid,
        extraCreateFields: {
          counterpartyKind: counterpartyKindFromRole(role, {
            isAgent: participantType === "agent",
          }),
        },
      });

      navigate(`/chat/${started.conversationId}`);
    } catch (error) {
      logFirebaseError("HouseDetails.startChat", error);

      if (error?.pujuReason === "missing_owner") {
        setChatError(t("chat.noOwner"));
        return;
      }

      const failure = describeFirestoreFailure(
        error,
        error?.pujuOperation || "setDoc.conversations"
      );
      setChatError(formatFirestoreFailure(failure));
    } finally {
      setStartingChat(false);
    }
  };

  if (loading) {
    return (
      <div className="puju-app-shell">
        <Navbar />
        <p className="puju-loading">{t("details.loading")}</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="puju-app-shell">
        <Navbar />
        <p className="puju-error">{loadError}</p>
      </div>
    );
  }

  if (!house) {
    return (
      <div className="puju-app-shell">
        <Navbar />
        <div className="puju-empty">{t("details.notFound")}</div>
      </div>
    );
  }

  const isOwner = Boolean(user?.uid && house.ownerId === user.uid);

  if (!canViewListing(house, user?.uid || "")) {
    return (
      <div className="puju-app-shell">
        <Navbar />
        <div className="puju-empty">{t("details.notFound")}</div>
      </div>
    );
  }

  const handleReport = async (event) => {
    event.preventDefault();

    if (!user) {
      setReportMessage(t("details.reportLogin"));
      return;
    }

    if (isOwner) {
      setReportMessage(t("details.reportOwn"));
      return;
    }

    const built = buildReportRecord({
      propertyId: id,
      reporterId: user.uid,
      reason: reportReason,
      description: reportDescription,
      createdAt: new Date(),
    });

    if (!built.ok) {
      setReportMessage(t(built.messageKey || "details.reportFail"));
      return;
    }

    setReportSending(true);
    setReportMessage("");

    try {
      const reportRef = doc(db, "reports", built.id);
      const existing = await getDoc(reportRef);

      if (existing.exists()) {
        setReportMessage(t("details.reportDuplicate"));
        return;
      }

      await setDoc(reportRef, {
        ...built.record,
        createdAt: serverTimestamp(),
      });

      setReportMessage(t("details.reportOk"));
      setReportOpen(false);
      setReportDescription("");
    } catch (error) {
      logFirebaseError("HouseDetails.report", error);
      if (error?.code === "already-exists" || error?.code === "permission-denied") {
        setReportMessage(t("details.reportDuplicate"));
      } else {
        setReportMessage(t("details.reportFail"));
      }
    } finally {
      setReportSending(false);
    }
  };

  const posted = formatListingPostedAt(getListingTimestamp(house));
  const posterName = getListingPosterName(house, t("card.ownerFallback"));
  const location = formatListingLocation(house, t("card.locationFallback"));
  const hasMap =
    house.latitude !== "" &&
    house.latitude != null &&
    house.longitude !== "" &&
    house.longitude != null;

  return (
    <div className="puju-app-shell">
      <Navbar />
      <div className="house-details-page">
      <div className="house-details-card puju-card--3d">

      <h1>{house.title}</h1>

      {isOwner &&
        (isLegacyUnmoderatedListing(house) ||
          getListingModerationStatus(house) !== MODERATION_STATUSES.APPROVED) && (
          <p className="house-details-moderation" role="status">
            {t(listingStatusMessageKey(house))}
            {getListingModerationStatus(house) === MODERATION_STATUSES.REJECTED
              ? ` ${t("houses.moderationRejected")}`
              : isLegacyUnmoderatedListing(house)
                ? ""
                : ` ${t("houses.moderationPending")}`}
          </p>
        )}

      {house.images && house.images.length > 0 && (
        <img
          src={house.images[selectedImage]}
          alt={house.title}
          className="house-details-hero"
        />
      )}

      {house.images && house.images.length > 1 && (
        <div className="house-details-thumbs">
          {house.images.map((image, index) => (
            <img
              key={index}
              src={image}
              alt={`${house.title} photo ${index + 1}`}
              onClick={() => setSelectedImage(index)}
              className={`house-details-thumb ${
                selectedImage === index ? "is-active" : ""
              }`}
            />
          ))}
        </div>
      )}

      <p className="house-details-price">
        TZS {Number(house.price).toLocaleString()}
      </p>

      <div className="house-details-meta">
        <p>📍 {location}</p>
        <p>🏠 {t("details.type")}: {house.type}</p>
        <p>🛏 {t("details.rooms")}: {house.rooms}</p>
        <p>🚿 {t("details.bathrooms")}: {house.bathrooms}</p>
        <p>🚗 {t("details.parking")}: {house.parking === "Yes" ? t("details.parkingYes") : t("details.parkingNo")}</p>
        {posted ? (
          <p>
            🕒 {t("details.posted")}: {posted.date} • {posted.time}
          </p>
        ) : null}
        <p>👤 {t("details.postedBy")}: {posterName}</p>
      </div>

      <div className="house-details-section">
        <h3>{t("details.description")}</h3>
        <p className="house-details-description">
          {house.description || t("details.noDescription")}
        </p>
      </div>

      {hasMap && (
        <div className="house-details-section">
          <h3>{t("details.location")}</h3>

          <div className="house-details-map">
            <MapContainer
              center={[house.latitude, house.longitude]}
              zoom={15}
              style={{ height: "100%", width: "100%" }}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution="&copy; OpenStreetMap contributors"
              />

              <Marker position={[house.latitude, house.longitude]}>
                <Popup>{house.title}</Popup>
              </Marker>
            </MapContainer>
          </div>
        </div>
      )}

      <div className="house-details-section">
        <h3>{t("details.contact")}</h3>
        <ListingContactPanel
          houseId={id}
          fallbackPhone=""
          fallbackWhatsapp=""
          isListingOwner={isOwner}
          canStartChat={Boolean(user && houseOwnerId && houseOwnerId !== user.uid)}
          startingChat={startingChat || authLoading}
          onStartChat={handleStartChat}
          t={t}
        />

        {hasMap ? (
          <div className="puju-btn-row">
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${house.latitude},${house.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="puju-btn puju-btn--outline"
            >
              📍 {t("details.map")}
            </a>
          </div>
        ) : null}

        {user && houseOwnerId !== user.uid && !houseOwnerId ? (
          <p className="puju-error">{t("chat.noOwner")}</p>
        ) : null}

        {user && !isOwner ? (
          <div className="house-details-report">
            {!reportOpen ? (
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                onClick={() => {
                  setReportOpen(true);
                  setReportMessage("");
                }}
              >
                🚩 {t("details.report")}
              </button>
            ) : (
              <form onSubmit={handleReport} className="house-details-report-form">
                <h3>{t("details.reportTitle")}</h3>
                <label>
                  {t("details.reportReason")}
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                  >
                    {REPORT_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {t(REPORT_REASON_MESSAGE_KEYS[reason])}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("details.reportDescription")}
                  <textarea
                    value={reportDescription}
                    onChange={(e) => setReportDescription(e.target.value)}
                    rows="3"
                    maxLength="1000"
                  />
                </label>
                <div className="puju-btn-row">
                  <button
                    type="submit"
                    className="puju-btn puju-btn--primary"
                    disabled={reportSending}
                  >
                    {reportSending
                      ? t("details.reportSending")
                      : t("details.reportSubmit")}
                  </button>
                  <button
                    type="button"
                    className="puju-btn puju-btn--outline"
                    onClick={() => setReportOpen(false)}
                  >
                    {t("details.reportCancel")}
                  </button>
                </div>
              </form>
            )}
            {reportMessage ? (
              <p className="house-details-report-message">{reportMessage}</p>
            ) : null}
          </div>
        ) : null}

        {chatError ? (
          <pre
            style={{
              marginTop: "16px",
              padding: "14px",
              background: "#f8fafc",
              borderRadius: "12px",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              color: "#0f172a",
              fontSize: "14px",
              lineHeight: 1.6,
            }}
          >
            {chatError}
          </pre>
        ) : null}
      </div>

      <ReviewSection houseId={id} />
      </div>
      </div>
    </div>
  );
}

export default HouseDetails;
