import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import {
  formatListingLocation,
  formatListingPostedAt,
  getListingPosterName,
  getListingTimestamp,
} from "../utils/listingDisplay";

function formatTypeLabel(type, fallback) {
  const value = String(type || "").trim();
  return value ? value.toUpperCase() : fallback;
}

export default function HouseCard({
  house,
  isFavorite = false,
  onToggleFavorite,
  favoriteBusy = false,
}) {
  const { t } = useLanguage();
  const posted = formatListingPostedAt(getListingTimestamp(house));
  const posterName = getListingPosterName(house, t("card.ownerFallback"));
  const location = formatListingLocation(house, t("card.locationFallback"));
  const rooms = house.rooms === 0 || house.rooms ? house.rooms : "—";
  const bathrooms =
    house.bathrooms === 0 || house.bathrooms ? house.bathrooms : "—";
  const typeLabel = formatTypeLabel(house.type, t("type.property"));
  const price = Number(house.price || 0).toLocaleString();

  const handleFavoriteClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!favoriteBusy && onToggleFavorite) {
      onToggleFavorite(house.id);
    }
  };

  return (
    <article className="house-card">
      <div className="image-wrapper">
        <img
          src={
            house.images?.[0] ||
            "https://via.placeholder.com/320x220?text=No+Image"
          }
          alt={house.title}
        />
        <span className="house-image-overlay" aria-hidden="true" />

        <span className="house-badge">{typeLabel}</span>

        {onToggleFavorite ? (
          <button
            type="button"
            className={`favorite-btn ${isFavorite ? "is-active" : ""}`}
            onClick={handleFavoriteClick}
            disabled={favoriteBusy}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite ? t("card.favoriteRemove") : t("card.favoriteAdd")
            }
          >
            {isFavorite ? "❤️" : "🤍"}
          </button>
        ) : null}
      </div>

      <div className="house-content">
        <h3>{house.title}</h3>
        <p className="house-location">📍 {location}</p>

        <ul className="house-facts">
          <li>🛏️ {rooms} {t("card.rooms")}</li>
          <li>🚿 {bathrooms} {t("card.bathrooms")}</li>
          {posted ? (
            <li>📅 {posted.date} • {posted.time}</li>
          ) : null}
          <li>👤 {posterName}</li>
        </ul>

        <p className="house-price">
          TZS {price} <span>/ {t("card.perMonth")}</span>
        </p>

        <Link to={`/house/${house.id}`} className="house-btn">
          {t("card.viewDetails")}
        </Link>
      </div>
    </article>
  );
}
