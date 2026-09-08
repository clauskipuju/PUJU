import { useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import "../../styles/AdminModeration.css";
import { useLanguage } from "../../context/LanguageContext";
import { logFirebaseError } from "../../utils/firebaseError";
import { toListingDate } from "../../utils/listingDisplay";
import {
  ADS_COLLECTION,
  AD_PLACEMENTS,
  buildAdvertisementWrite,
  canDeleteCms,
  canWriteCms,
  isAdvertisementActive,
  validateAdvertisement,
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

const EMPTY_AD = {
  titleEn: "",
  titleSw: "",
  descriptionEn: "",
  descriptionSw: "",
  imageUrl: "",
  buttonTextEn: "Explore",
  buttonTextSw: "Chunguza",
  targetUrl: "",
  enabled: false,
  startAt: null,
  endAt: null,
  priority: 1,
  placement: "home_banner",
};

export default function AdminAdvertisements() {
  const { t } = useLanguage();
  const { user, isAdmin } = useAuth();
  const [ads, setAds] = useState([]);
  const [form, setForm] = useState(EMPTY_AD);
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    try {
      setError("");
      const snap = await getDocs(collection(db, ADS_COLLECTION));
      setAds(snap.docs.map((adDoc) => ({ id: adDoc.id, ...adDoc.data() })));
    } catch (err) {
      logFirebaseError("admin.ads.load", err);
      setError(t("admin.loadFail"));
    }
  };

  const requireAdmin = async () => {
    const tokenResult = await user.getIdTokenResult();
    if (!canWriteCms({ tokenResult })) {
      setError(t("admin.actionDenied"));
      return false;
    }
    return true;
  };

  const save = async () => {
    try {
      setBusy(true);
      setError("");
      if (!(await requireAdmin())) {
        return;
      }
      const check = validateAdvertisement(form);
      if (!check.ok) {
        setError(t(check.errors[0]));
        return;
      }
      const write = buildAdvertisementWrite(form, user.uid);
      if (!write) {
        setError(t("admin.cms.adInvalid"));
        return;
      }
      if (editingId) {
        const { createdAt, createdBy, ...update } = write;
        await updateDoc(doc(db, ADS_COLLECTION, editingId), update);
      } else {
        await addDoc(collection(db, ADS_COLLECTION), write);
      }
      setForm(EMPTY_AD);
      setEditingId("");
      setNotice(t("admin.cms.adSaved"));
      await load();
    } catch (err) {
      logFirebaseError("admin.ads.save", err);
      setError(t("admin.cms.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const toggleEnabled = async (ad) => {
    try {
      if (!(await requireAdmin())) {
        return;
      }
      await updateDoc(doc(db, ADS_COLLECTION, ad.id), {
        enabled: !ad.enabled,
        updatedAt: new Date(),
      });
      await load();
    } catch (err) {
      logFirebaseError("admin.ads.toggle", err);
      setError(t("admin.cms.saveFail"));
    }
  };

  const remove = async (ad) => {
    try {
      const tokenResult = await user.getIdTokenResult();
      if (!canDeleteCms({ tokenResult })) {
        setError(t("admin.actionDenied"));
        return;
      }
      await deleteDoc(doc(db, ADS_COLLECTION, ad.id));
      await load();
      setNotice(t("admin.cms.adDeleted"));
    } catch (err) {
      logFirebaseError("admin.ads.delete", err);
      setError(t("admin.cms.saveFail"));
    }
  };

  if (!isAdmin) {
    return null;
  }

  const now = new Date();

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.cms.adsTitle")}</h1>
      <p className="admin-moderation-hint">{t("admin.cms.imageUrlHint")}</p>
      {error ? <p className="admin-moderation-error">{error}</p> : null}
      {notice ? <p className="admin-moderation-notice">{notice}</p> : null}

      <section className="admin-table-card">
        <h2>{editingId ? t("admin.cms.editAd") : t("admin.cms.createAd")}</h2>
        <label className="admin-moderation-label">
          {t("admin.cms.titleEn")}
          <input value={form.titleEn} onChange={(e) => setForm((prev) => ({ ...prev, titleEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.titleSw")}
          <input value={form.titleSw} onChange={(e) => setForm((prev) => ({ ...prev, titleSw: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.descriptionEn")}
          <textarea rows={2} value={form.descriptionEn} onChange={(e) => setForm((prev) => ({ ...prev, descriptionEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.descriptionSw")}
          <textarea rows={2} value={form.descriptionSw} onChange={(e) => setForm((prev) => ({ ...prev, descriptionSw: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.imageUrl")}
          <input value={form.imageUrl} onChange={(e) => setForm((prev) => ({ ...prev, imageUrl: e.target.value }))} placeholder="https://" />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.buttonEn")}
          <input value={form.buttonTextEn} onChange={(e) => setForm((prev) => ({ ...prev, buttonTextEn: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.buttonSw")}
          <input value={form.buttonTextSw} onChange={(e) => setForm((prev) => ({ ...prev, buttonTextSw: e.target.value }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.targetUrl")}
          <input value={form.targetUrl} onChange={(e) => setForm((prev) => ({ ...prev, targetUrl: e.target.value }))} placeholder="https://" />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.placement")}
          <select value={form.placement} onChange={(e) => setForm((prev) => ({ ...prev, placement: e.target.value }))}>
            {AD_PLACEMENTS.map((placement) => (
              <option key={placement} value={placement}>
                {t(`admin.cms.placement.${placement}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.priority")}
          <input
            type="number"
            min="0"
            max="100"
            value={form.priority}
            onChange={(e) => setForm((prev) => ({ ...prev, priority: Number(e.target.value) }))}
          />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.startAt")}
          <input type="datetime-local" value={toDatetimeLocal(form.startAt)} onChange={(e) => setForm((prev) => ({ ...prev, startAt: fromDatetimeLocal(e.target.value) }))} />
        </label>
        <label className="admin-moderation-label">
          {t("admin.cms.endAt")}
          <input type="datetime-local" value={toDatetimeLocal(form.endAt)} onChange={(e) => setForm((prev) => ({ ...prev, endAt: fromDatetimeLocal(e.target.value) }))} />
        </label>
        <label className="admin-moderation-label">
          <input
            type="checkbox"
            checked={form.enabled === true}
            onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
          />
          {t("admin.cms.enabled")}
        </label>
        <div className="puju-btn-row">
          <button type="button" className="puju-btn puju-btn--success" disabled={busy} onClick={save}>
            {t("admin.cms.saveAd")}
          </button>
          <button type="button" className="puju-btn puju-btn--outline" onClick={() => { setForm(EMPTY_AD); setEditingId(""); }}>
            {t("common.cancel")}
          </button>
        </div>
      </section>

      <div className="admin-moderation-grid" style={{ marginTop: 16 }}>
        {ads.map((ad) => (
          <article key={ad.id} className="admin-moderation-card">
            <h2>{ad.titleEn || ad.titleSw}</h2>
            <p>{ad.placement}</p>
            <p>{t("admin.cms.priority")}: {ad.priority}</p>
            <p>{ad.enabled ? t("admin.cms.enabled") : t("admin.cms.disabled")}</p>
            <p>{isAdvertisementActive(ad, now) ? t("admin.cms.adActive") : t("admin.cms.adInactive")}</p>
            <div className="puju-btn-row">
              <button type="button" className="puju-btn puju-btn--primary" onClick={() => { setEditingId(ad.id); setForm({ ...EMPTY_AD, ...ad }); }}>
                {t("admin.cms.editAd")}
              </button>
              <button type="button" className="puju-btn puju-btn--outline" onClick={() => toggleEnabled(ad)}>
                {ad.enabled ? t("admin.cms.disable") : t("admin.cms.enable")}
              </button>
              <button type="button" className="puju-btn puju-btn--danger" onClick={() => remove(ad)}>
                {t("admin.cms.deleteAd")}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
