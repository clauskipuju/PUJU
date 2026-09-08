import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { usePageAppearance } from "../../context/PageAppearanceContext";
import HomePageContent from "../../components/home/HomePageContent";
import { logFirebaseError } from "../../utils/firebaseError";
import { LISTING_DATE_FILTERS, filterAndSortListings, toListingDate } from "../../utils/listingDisplay";
import "../../styles/AdminModeration.css";
import { isPubliclyVisibleListing } from "../../utils/moderation/listingModeration";
import {
  CMS_ANNOUNCEMENT_DOC,
  CMS_ANNOUNCEMENT_DRAFT_DOC,
  CMS_COLLECTION,
  CMS_FEATURED_DOC,
  CMS_HOME_DOC,
  CMS_HOME_DRAFT_DOC,
  DEFAULT_ANNOUNCEMENT,
  DEFAULT_FEATURED,
  DEFAULT_HOME_CONFIG,
  addFeaturedHouseId,
  buildAnnouncementWrite,
  buildFeaturedWrite,
  buildHomeConfigWrite,
  canFeatureHouse,
  canWriteCms,
  moveFeaturedHouseId,
  removeFeaturedHouseId,
  sanitizeAnnouncement,
  sanitizeFeatured,
  sanitizeHomeConfig,
  selectFeaturedHouses,
  validateAnnouncement,
  validateHomeConfig,
} from "../../utils/cms/homeCms";

function toDatetimeLocal(value) {
  const date = toListingDate(value);
  if (!date) {
    return "";
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Dar_es_Salaam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function fromDatetimeLocal(value) {
  if (!value) {
    return null;
  }
  const date = new Date(`${value}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export default function AdminHome() {
  const { t, language } = useLanguage();
  const { user, isAdmin } = useAuth();
  const homeAppearance = usePageAppearance("home");
  const [config, setConfig] = useState(DEFAULT_HOME_CONFIG);
  const [announcement, setAnnouncement] = useState(DEFAULT_ANNOUNCEMENT);
  const [featured, setFeatured] = useState(DEFAULT_FEATURED);
  const [houses, setHouses] = useState([]);
  const [search, setSearch] = useState("");
  const [picker, setPicker] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewSearch, setPreviewSearch] = useState("");
  const [previewType, setPreviewType] = useState("");
  const [previewRegion, setPreviewRegion] = useState("");
  const [previewDistrict, setPreviewDistrict] = useState("");
  const [previewDate, setPreviewDate] = useState(LISTING_DATE_FILTERS.ALL);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    try {
      setError("");
      const [draftHome, pubHome, draftAnn, pubAnn, featuredSnap] = await Promise.all([
        getDoc(doc(db, CMS_COLLECTION, CMS_HOME_DRAFT_DOC)),
        getDoc(doc(db, CMS_COLLECTION, CMS_HOME_DOC)),
        getDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DRAFT_DOC)),
        getDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DOC)),
        getDoc(doc(db, CMS_COLLECTION, CMS_FEATURED_DOC)),
      ]);
      setConfig(
        sanitizeHomeConfig(
          (draftHome.exists() && draftHome.data()) ||
            (pubHome.exists() && pubHome.data()) ||
            null
        )
      );
      setAnnouncement(
        sanitizeAnnouncement(
          (draftAnn.exists() && draftAnn.data()) ||
            (pubAnn.exists() && pubAnn.data()) ||
            null
        )
      );
      const featuredData = sanitizeFeatured(featuredSnap.exists() ? featuredSnap.data() : null);
      setFeatured(featuredData);

      const approvedSnap = await getDocs(
        query(collection(db, "houses"), where("moderationStatus", "==", "approved"), limit(20))
      );
      const approved = approvedSnap.docs.map((houseDoc) => ({ id: houseDoc.id, ...houseDoc.data() }));
      const extras = [];
      for (const houseId of featuredData.houseIds) {
        if (approved.some((house) => house.id === houseId)) {
          continue;
        }
        try {
          const houseSnap = await getDoc(doc(db, "houses", houseId));
          if (houseSnap.exists()) {
            extras.push({ id: houseSnap.id, ...houseSnap.data() });
          }
        } catch (err) {
          logFirebaseError("admin.homeCms.featuredHouse", err);
        }
      }
      setHouses([...approved, ...extras]);
    } catch (err) {
      logFirebaseError("admin.homeCms.load", err);
      setError(t("admin.loadFail"));
    }
  };

  const requireAdmin = async () => {
    const tokenResult = await user.getIdTokenResult();
    if (!canWriteCms({ tokenResult })) {
      setError(t("admin.actionDenied"));
      return null;
    }
    return tokenResult;
  };

  const saveDraft = async () => {
    try {
      setBusy(true);
      setError("");
      if (!(await requireAdmin())) {
        return;
      }
      await setDoc(
        doc(db, CMS_COLLECTION, CMS_HOME_DRAFT_DOC),
        buildHomeConfigWrite(config, user.uid)
      );
      await setDoc(
        doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DRAFT_DOC),
        buildAnnouncementWrite(announcement, user.uid)
      );
      setNotice(t("admin.cms.draftSaved"));
    } catch (err) {
      logFirebaseError("admin.homeCms.draft", err);
      setError(t("admin.cms.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    try {
      setBusy(true);
      setError("");
      if (!(await requireAdmin())) {
        return;
      }
      const homeCheck = validateHomeConfig(config, { publishing: true });
      const annCheck = validateAnnouncement(announcement, { publishing: true });
      if (!homeCheck.ok || !annCheck.ok) {
        setError(t((homeCheck.errors[0] || annCheck.errors[0])));
        return;
      }
      const homeWrite = buildHomeConfigWrite(config, user.uid);
      const annWrite = buildAnnouncementWrite(announcement, user.uid);
      await setDoc(doc(db, CMS_COLLECTION, CMS_HOME_DRAFT_DOC), homeWrite);
      await setDoc(doc(db, CMS_COLLECTION, CMS_HOME_DOC), homeWrite);
      await setDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DRAFT_DOC), annWrite);
      await setDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DOC), annWrite);
      setNotice(t("admin.cms.published"));
    } catch (err) {
      logFirebaseError("admin.homeCms.publish", err);
      setError(t("admin.cms.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const saveFeatured = async (nextFeatured) => {
    try {
      setBusy(true);
      setError("");
      if (!(await requireAdmin())) {
        return;
      }
      const write = buildFeaturedWrite(nextFeatured, user.uid);
      await setDoc(doc(db, CMS_COLLECTION, CMS_FEATURED_DOC), write);
      setFeatured(sanitizeFeatured(write));
      setNotice(t("admin.cms.featuredSaved"));
    } catch (err) {
      logFirebaseError("admin.homeCms.featured", err);
      setError(t("admin.cms.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const deleteAnnouncement = async () => {
    try {
      setBusy(true);
      if (!(await requireAdmin())) {
        return;
      }
      await deleteDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DOC));
      await deleteDoc(doc(db, CMS_COLLECTION, CMS_ANNOUNCEMENT_DRAFT_DOC));
      setAnnouncement({ ...DEFAULT_ANNOUNCEMENT });
      setNotice(t("admin.cms.announcementDeleted"));
    } catch (err) {
      logFirebaseError("admin.homeCms.deleteAnnouncement", err);
      setError(t("admin.cms.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const searchHouses = async () => {
    const q = String(search || "").trim();
    if (!q) {
      setPicker(houses);
      return;
    }
    try {
      const byId = await getDoc(doc(db, "houses", q));
      if (byId.exists()) {
        setPicker([{ id: byId.id, ...byId.data() }]);
        return;
      }
    } catch (err) {
      logFirebaseError("admin.homeCms.houseId", err);
    }
    const needle = q.toLowerCase();
    setPicker(
      houses.filter((house) => String(house.title || "").toLowerCase().includes(needle))
    );
  };

  const addFeatured = (house) => {
    const result = addFeaturedHouseId(featured.houseIds, house);
    if (!result.ok) {
      setError(t(result.messageKey));
      return;
    }
    saveFeatured({ ...featured, houseIds: result.houseIds });
  };

  if (!isAdmin) {
    return null;
  }

  const featuredHouses = selectFeaturedHouses(
    [...houses, ...picker],
    featured.houseIds
  );

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.cms.homeTitle")}</h1>
      <p>
        <Link to="/admin/appearance" className="puju-btn puju-btn--outline">
          {t("admin.appearance.openFromHome")}
        </Link>
      </p>
      {error ? <p className="admin-moderation-error">{error}</p> : null}
      {notice ? <p className="admin-moderation-notice">{notice}</p> : null}

      <div className="puju-btn-row">
        <button type="button" className="puju-btn puju-btn--outline" disabled={busy} onClick={saveDraft}>
          {t("admin.cms.saveDraft")}
        </button>
        <button type="button" className="puju-btn puju-btn--success" disabled={busy} onClick={publish}>
          {t("admin.cms.publish")}
        </button>
        <button type="button" className="puju-btn puju-btn--primary" onClick={() => setShowPreview((v) => !v)}>
          {t("admin.cms.previewHome")}
        </button>
      </div>

      <section className="admin-table-card" style={{ marginTop: 16 }}>
        <h2>{t("admin.cms.sections")}</h2>
        {[
          ["heroEnabled", "admin.cms.toggleHero"],
          ["announcementEnabled", "admin.cms.toggleAnnouncement"],
          ["featuredEnabled", "admin.cms.toggleFeatured"],
          ["latestEnabled", "admin.cms.toggleLatest"],
        ].map(([key, label]) => (
          <label key={key} className="admin-moderation-label">
            <input
              type="checkbox"
              checked={config[key] !== false}
              onChange={(e) => setConfig((prev) => ({ ...prev, [key]: e.target.checked }))}
            />
            {t(label)}
          </label>
        ))}
      </section>

      <section className="admin-table-card" style={{ marginTop: 16 }}>
        <h2>{t("admin.cms.hero")}</h2>
        <label className="admin-moderation-label">
          {t("admin.cms.heroTitleEn")}
          <input value={config.heroTitleEn} onChange={(e) => setConfig((prev) => ({ ...prev, heroTitleEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.heroTitleSw")}
          <input value={config.heroTitleSw} onChange={(e) => setConfig((prev) => ({ ...prev, heroTitleSw: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.heroSubtitleEn")}
          <textarea rows={2} value={config.heroSubtitleEn} onChange={(e) => setConfig((prev) => ({ ...prev, heroSubtitleEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.heroSubtitleSw")}
          <textarea rows={2} value={config.heroSubtitleSw} onChange={(e) => setConfig((prev) => ({ ...prev, heroSubtitleSw: e.target.value }))} />
        </label>
      </section>

      <section className="admin-table-card" style={{ marginTop: 16 }}>
        <h2>{t("admin.cms.announcement")}</h2>
        <label className="admin-moderation-label">
          <input
            type="checkbox"
            checked={announcement.enabled === true}
            onChange={(e) => setAnnouncement((prev) => ({ ...prev, enabled: e.target.checked }))}
          />
          {t("admin.cms.enabled")}
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.type")}
          <select value={announcement.type} onChange={(e) => setAnnouncement((prev) => ({ ...prev, type: e.target.value }))}>
            <option value="info">{t("admin.cms.type.info")}</option>
            <option value="success">{t("admin.cms.type.success")}</option>
            <option value="warning">{t("admin.cms.type.warning")}</option>
            <option value="important">{t("admin.cms.type.important")}</option>
          </select>
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.titleEn")}
          <input value={announcement.titleEn} onChange={(e) => setAnnouncement((prev) => ({ ...prev, titleEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.titleSw")}
          <input value={announcement.titleSw} onChange={(e) => setAnnouncement((prev) => ({ ...prev, titleSw: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.messageEn")}
          <textarea rows={3} value={announcement.messageEn} onChange={(e) => setAnnouncement((prev) => ({ ...prev, messageEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.messageSw")}
          <textarea rows={3} value={announcement.messageSw} onChange={(e) => setAnnouncement((prev) => ({ ...prev, messageSw: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.startAt")}
          <input type="datetime-local" value={toDatetimeLocal(announcement.startAt)} onChange={(e) => setAnnouncement((prev) => ({ ...prev, startAt: fromDatetimeLocal(e.target.value) }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.endAt")}
          <input type="datetime-local" value={toDatetimeLocal(announcement.endAt)} onChange={(e) => setAnnouncement((prev) => ({ ...prev, endAt: fromDatetimeLocal(e.target.value) }))} />
        </label>
        <p className="admin-moderation-hint">{t("admin.cms.dateFallbackHint")}</p>
        <button type="button" className="puju-btn puju-btn--danger" disabled={busy} onClick={deleteAnnouncement}>
          {t("admin.cms.deleteAnnouncement")}
        </button>
      </section>

      <section className="admin-table-card" style={{ marginTop: 16 }}>
        <h2>{t("admin.cms.featured")}</h2>
        <label className="admin-moderation-label">
          <input
            type="checkbox"
            checked={featured.enabled !== false}
            onChange={(e) => saveFeatured({ ...featured, enabled: e.target.checked })}
          />
          {t("admin.cms.enabled")}
        </label>
        <div className="admin-toolbar">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("admin.cms.searchProperty")} />
          <button type="button" className="puju-btn puju-btn--primary" onClick={searchHouses}>
            {t("admin.search")}
          </button>
        </div>
        <div className="admin-moderation-grid">
          {(picker.length ? picker : houses).slice(0, 12).map((house) => (
            <article key={house.id} className="admin-moderation-card">
              <h2>{house.title}</h2>
              <p>{house.id}</p>
              <p>{house.moderationStatus || "legacy"}</p>
              <button
                type="button"
                className="puju-btn puju-btn--success"
                disabled={!canFeatureHouse(house) || !isPubliclyVisibleListing(house)}
                onClick={() => addFeatured(house)}
              >
                {t("admin.cms.addFeatured")}
              </button>
            </article>
          ))}
        </div>
        <ol className="admin-moderation-history">
          {featured.houseIds.map((id, index) => (
            <li key={id}>
              {id}
              <div className="puju-btn-row">
                <button type="button" className="puju-btn puju-btn--outline" onClick={() => saveFeatured({ ...featured, houseIds: moveFeaturedHouseId(featured.houseIds, index, -1) })}>
                  ↑
                </button>
                <button type="button" className="puju-btn puju-btn--outline" onClick={() => saveFeatured({ ...featured, houseIds: moveFeaturedHouseId(featured.houseIds, index, 1) })}>
                  ↓
                </button>
                <button type="button" className="puju-btn puju-btn--danger" onClick={() => saveFeatured({ ...featured, houseIds: removeFeaturedHouseId(featured.houseIds, id) })}>
                  {t("admin.cms.removeFeatured")}
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {showPreview ? (
        <section className="admin-table-card" style={{ marginTop: 16 }}>
          <HomePageContent
            preview
            config={config}
            announcement={announcement}
            ads={[]}
            featuredHouses={featured.enabled ? featuredHouses : []}
            latestHouses={filterAndSortListings({
              houses,
              search: previewSearch,
              selectedType: previewType,
              selectedRegion: previewRegion,
              selectedDistrict: previewDistrict,
              dateFilter: previewDate,
            })}
            search={previewSearch}
            onSearchChange={setPreviewSearch}
            selectedType={previewType}
            onTypeChange={setPreviewType}
            selectedRegion={previewRegion}
            onRegionChange={setPreviewRegion}
            selectedDistrict={previewDistrict}
            onDistrictChange={setPreviewDistrict}
            dateFilter={previewDate}
            onDateFilterChange={setPreviewDate}
            customFrom=""
            customTo=""
            onCustomFromChange={() => {}}
            onCustomToChange={() => {}}
            favorites={[]}
            loading={false}
            t={t}
            language={language}
            appearance={homeAppearance}
          />
        </section>
      ) : null}
    </div>
  );
}
