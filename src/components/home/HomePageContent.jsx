import HouseCard from "../HouseCard";
import LocationSelects from "../LocationSelects";
import { LISTING_DATE_FILTERS } from "../../utils/listingDisplay";
import {
  heroCopy,
  isAnnouncementActive,
  isSafeHttpsImageUrl,
  isSafeHttpsUrl,
  pickLocalized,
  resolveHomeSections,
} from "../../utils/cms/homeCms";
import { appearanceBackgroundStyle } from "../../utils/cms/pageAppearance";

export default function HomePageContent({
  preview = false,
  config,
  announcement,
  ads = [],
  featuredHouses = [],
  latestHouses = [],
  search,
  onSearchChange,
  selectedType,
  onTypeChange,
  selectedRegion,
  onRegionChange,
  selectedDistrict,
  onDistrictChange,
  dateFilter,
  onDateFilterChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
  onSearchSubmit,
  resultCountLabel = "",
  favorites = [],
  onToggleFavorite,
  favoriteBusyHouseId = "",
  loading = false,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  loadError = "",
  hasActiveFilters = false,
  t,
  language,
  now = new Date(),
  appearance = null,
}) {
  const sections = resolveHomeSections(config);
  const copy = heroCopy(config, language, t);
  const title = String(appearance?.title || "").trim() || copy.title;
  const subtitle = String(appearance?.subtitle || "").trim() || copy.subtitle;
  const heroStyle = appearanceBackgroundStyle(appearance);
  const showAnnouncement =
    sections.announcement && isAnnouncementActive(announcement, now);
  const announcementTitle = pickLocalized(announcement, "title", language);
  const announcementMessage = pickLocalized(announcement, "message", language);

  return (
    <div className={preview ? "home-cms-preview" : undefined}>
      {preview ? (
        <div className="admin-preview-banner" role="status">
          {t("admin.cms.previewBanner")}
        </div>
      ) : null}

      <div className="hero" style={heroStyle || undefined}>
        {(sections.hero || sections.forcedFallback) && (
          <>
            <h1>🏠 {title}</h1>
            <p>{subtitle}</p>
          </>
        )}

        <form
          className="search-box"
          onSubmit={(event) => {
            event.preventDefault();
            onSearchSubmit?.();
          }}
        >
          <input
            type="search"
            placeholder={t("home.searchPlaceholder")}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label={t("home.search")}
          />

          <LocationSelects
            allowAll
            allowDistrictWithoutRegion
            region={selectedRegion}
            district={selectedDistrict}
            onChange={({ region, district }) => {
              onRegionChange?.(region);
              onDistrictChange?.(district);
            }}
            regionLabel={t("home.region")}
            districtLabel={t("home.district")}
            allRegionsLabel={t("home.allRegions")}
            allDistrictsLabel={t("home.allDistricts")}
            regionId="home-region"
            districtId="home-district"
          />

          <select
            className="date-filter-select"
            value={dateFilter}
            onChange={(e) => onDateFilterChange(e.target.value)}
            aria-label={t("home.dateFilter")}
          >
            <option value={LISTING_DATE_FILTERS.ALL}>{t("home.dateAll")}</option>
            <option value={LISTING_DATE_FILTERS.TODAY}>{t("home.dateToday")}</option>
            <option value={LISTING_DATE_FILTERS.WEEK}>{t("home.dateWeek")}</option>
            <option value={LISTING_DATE_FILTERS.LAST_WEEK}>
              {t("home.dateLastWeek")}
            </option>
            <option value={LISTING_DATE_FILTERS.MONTH}>{t("home.dateMonth")}</option>
            <option value={LISTING_DATE_FILTERS.LAST_MONTH}>
              {t("home.dateLastMonth")}
            </option>
            <option value={LISTING_DATE_FILTERS.CUSTOM}>
              {t("home.dateCustom")}
            </option>
          </select>

          <select
            value={selectedType}
            onChange={(e) => onTypeChange(e.target.value)}
            aria-label={t("home.allProperties")}
          >
            <option value="">{t("home.allProperties")}</option>
            <option value="Single Room">{t("type.singleRoom")}</option>
            <option value="Self Contained">{t("type.selfContained")}</option>
            <option value="Apartment">{t("type.apartment")}</option>
            <option value="Business Premises">{t("type.business")}</option>
          </select>

          <button type="submit">🔎 {t("home.search")}</button>

          {dateFilter === LISTING_DATE_FILTERS.CUSTOM && (
            <div className="date-range-row">
              <label className="date-range-field">
                <span>{t("home.dateFrom")}</span>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => onCustomFromChange(e.target.value)}
                  aria-label={t("home.dateFrom")}
                />
              </label>
              <label className="date-range-field">
                <span>{t("home.dateTo")}</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => onCustomToChange(e.target.value)}
                  aria-label={t("home.dateTo")}
                />
              </label>
            </div>
          )}
        </form>
      </div>

      {showAnnouncement ? (
        <section className={`home-cms-banner home-cms-banner--${announcement.type || "info"}`}>
          <p className="home-cms-kicker">{t("home.announcementKicker")}</p>
          {announcementTitle ? <h2>{announcementTitle}</h2> : null}
          {announcementMessage ? <p>{announcementMessage}</p> : null}
        </section>
      ) : null}

      {ads.length > 0 ? (
        <section className="home-cms-ads" aria-label={t("home.adsTitle")}>
          {ads.map((ad) => {
            const title = pickLocalized(ad, "title", language);
            const description = pickLocalized(ad, "description", language);
            const button = pickLocalized(ad, "buttonText", language) || t("home.adExplore");
            const href = isSafeHttpsUrl(ad.targetUrl) ? ad.targetUrl : "";
            const image = isSafeHttpsImageUrl(ad.imageUrl) ? ad.imageUrl : "";
            return (
              <article key={ad.id || title} className="home-cms-ad puju-card--3d">
                {image ? <img src={image} alt="" /> : null}
                <div>
                  <p className="home-cms-kicker">{t("home.adKicker")}</p>
                  <h3>{title}</h3>
                  {description ? <p>{description}</p> : null}
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {button}
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </section>
      ) : null}

      {sections.featured && featuredHouses.length > 0 ? (
        <section className="house-section home-featured-section">
          <h2>⭐ {t("home.featured")}</h2>
          <div className="house-grid">
            {featuredHouses.map((house) => (
              <HouseCard
                key={`featured-${house.id}`}
                house={house}
                isFavorite={favorites.includes(house.id)}
                onToggleFavorite={onToggleFavorite}
                favoriteBusy={favoriteBusyHouseId === house.id}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="house-section">
        {sections.latest ? <h2>🏠 {t("home.latest")}</h2> : null}

        {resultCountLabel && !loading ? (
          <p className="home-result-count">{resultCountLabel}</p>
        ) : null}

        {loadError && (
          <p className="puju-error" style={{ maxWidth: 720, margin: "0 auto 16px" }}>
            {loadError}
          </p>
        )}

        {sections.latest && loading ? (
          <p className="puju-loading">{t("home.loading")}</p>
        ) : null}

        {sections.latest && !loading && latestHouses.length === 0 ? (
          <div className="puju-empty" style={{ maxWidth: 720, margin: "0 auto" }}>
            <p style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: 8 }}>
              {t("home.noneFound")}
            </p>
            <p>
              {hasActiveFilters ? t("home.tryChange") : t("home.noneYet")}
            </p>
          </div>
        ) : null}

        {sections.latest && !loading && latestHouses.length > 0 ? (
          <>
            <div className="house-grid">
              {latestHouses.map((house) => (
                <HouseCard
                  key={house.id}
                  house={house}
                  isFavorite={favorites.includes(house.id)}
                  onToggleFavorite={onToggleFavorite}
                  favoriteBusy={favoriteBusyHouseId === house.id}
                />
              ))}
            </div>
            {hasMore ? (
              <div className="listing-load-more">
                <button
                  type="button"
                  className="puju-btn puju-btn--primary"
                  disabled={loadingMore || preview}
                  onClick={() => onLoadMore?.()}
                >
                  {loadingMore ? t("home.loading") : t("listings.loadMore")}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {!sections.latest && featuredHouses.length === 0 ? (
          <div className="puju-empty" style={{ maxWidth: 720, margin: "0 auto" }}>
            <p style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: 8 }}>
              {t("home.cmsFallback")}
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
