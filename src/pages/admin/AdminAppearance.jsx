import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { usePageAppearanceStore } from "../../context/PageAppearanceContext";
import { uploadUnsignedImage } from "../../utils/cloudinary";
import { logFirebaseError } from "../../utils/firebaseError";
import {
  DEFAULT_PAGE_APPEARANCE,
  PAGE_APPEARANCE_COLLECTION,
  PAGE_APPEARANCE_IDS,
  PAGE_APPEARANCE_LABEL_KEYS,
  appearanceBackgroundStyle,
  buildPageAppearanceWrite,
  canWritePageAppearance,
  resetPageAppearanceWrite,
  resolvePageAppearance,
  sanitizePageAppearance,
  validateAppearanceImageFile,
  validatePageAppearance,
} from "../../utils/cms/pageAppearance";
import "../../styles/AdminModeration.css";

function emptyPage() {
  return sanitizePageAppearance({ ...DEFAULT_PAGE_APPEARANCE, _fallback: false });
}

export default function AdminAppearance() {
  const { t } = useLanguage();
  const { user, isAdmin } = useAuth();
  const store = usePageAppearanceStore();
  const [pageId, setPageId] = useState("home");
  const [drafts, setDrafts] = useState(() =>
    Object.fromEntries(PAGE_APPEARANCE_IDS.map((id) => [id, emptyPage()]))
  );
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
      const next = {};
      await Promise.all(
        PAGE_APPEARANCE_IDS.map(async (id) => {
          const snap = await getDoc(doc(db, PAGE_APPEARANCE_COLLECTION, id));
          next[id] = sanitizePageAppearance(snap.exists() ? snap.data() : emptyPage());
        })
      );
      setDrafts(next);
    } catch (err) {
      logFirebaseError("admin.appearance.load", err);
      setError(t("admin.loadFail"));
    }
  };

  const requireAdmin = async () => {
    const tokenResult = await user.getIdTokenResult();
    if (!canWritePageAppearance({ tokenResult })) {
      setError(t("admin.actionDenied"));
      return false;
    }
    return true;
  };

  const patch = (changes) => {
    setDrafts((prev) => ({
      ...prev,
      [pageId]: { ...prev[pageId], ...changes },
    }));
  };

  const current = drafts[pageId] || emptyPage();
  const preview = resolvePageAppearance(current);
  const previewStyle = appearanceBackgroundStyle(preview);

  const save = async () => {
    try {
      setBusy(true);
      setError("");
      setNotice("");
      if (!(await requireAdmin())) {
        return;
      }
      const check = validatePageAppearance(current);
      if (!check.ok) {
        setError(t(check.errors[0]));
        return;
      }
      const write = buildPageAppearanceWrite(check.appearance, user.uid);
      await setDoc(doc(db, PAGE_APPEARANCE_COLLECTION, pageId), write);
      setDrafts((prev) => ({ ...prev, [pageId]: sanitizePageAppearance(write) }));
      store?.setPage?.(pageId, write);
      setNotice(t("admin.appearance.saved"));
    } catch (err) {
      logFirebaseError("admin.appearance.save", err);
      setError(t("admin.appearance.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    try {
      setBusy(true);
      setError("");
      setNotice("");
      if (!(await requireAdmin())) {
        return;
      }
      const write = resetPageAppearanceWrite(user.uid);
      await setDoc(doc(db, PAGE_APPEARANCE_COLLECTION, pageId), write);
      setDrafts((prev) => ({ ...prev, [pageId]: sanitizePageAppearance(write) }));
      store?.setPage?.(pageId, write);
      setNotice(t("admin.appearance.resetOk"));
    } catch (err) {
      logFirebaseError("admin.appearance.reset", err);
      setError(t("admin.appearance.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const fileCheck = validateAppearanceImageFile(file);
    if (!fileCheck.ok) {
      setError(t(fileCheck.reason));
      return;
    }
    try {
      setBusy(true);
      setError("");
      const uploaded = await uploadUnsignedImage(file);
      patch({ imageUrl: uploaded.url, enabled: true });
      setNotice(t("admin.appearance.uploaded"));
    } catch (err) {
      logFirebaseError("admin.appearance.upload", err);
      setError(t("admin.appearance.uploadFail"));
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return null;
  }

  return (
    <div>
      <div className="admin-kicker">{t("admin.panel")}</div>
      <h1 className="admin-title">{t("admin.appearance.title")}</h1>
      <p>{t("admin.appearance.help")}</p>
      {error ? <p className="admin-moderation-error">{error}</p> : null}
      {notice ? <p className="admin-moderation-notice">{notice}</p> : null}

      <div className="admin-moderation-tabs" role="tablist">
        {PAGE_APPEARANCE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={`admin-moderation-tab${pageId === id ? " is-active" : ""}`}
            onClick={() => setPageId(id)}
          >
            {t(PAGE_APPEARANCE_LABEL_KEYS[id])}
          </button>
        ))}
      </div>

      <section className="admin-table-card" style={{ marginTop: 8 }}>
        <h2>{t(PAGE_APPEARANCE_LABEL_KEYS[pageId])}</h2>
        <p style={{ color: "#cbd5f5" }}>{t(`admin.appearance.hint.${pageId}`)}</p>

        <p style={{ fontWeight: 700 }}>{t("admin.appearance.current")}</p>
        <div
          className="admin-appearance-preview"
          style={{
            minHeight: pageId === "home" ? 220 : 160,
            borderRadius: 18,
            border: "1px solid rgba(255,255,255,.12)",
            display: "grid",
            placeItems: "center",
            color: "#fff",
            textAlign: "center",
            padding: 24,
            ...(previewStyle || { background: "rgba(15,23,42,.45)" }),
          }}
        >
          {preview.active ? (
            <div>
              <strong>{preview.title || t(PAGE_APPEARANCE_LABEL_KEYS[pageId])}</strong>
              {preview.subtitle ? <p style={{ marginTop: 8 }}>{preview.subtitle}</p> : null}
            </div>
          ) : (
            <p>{t("admin.appearance.defaultPreview")}</p>
          )}
        </div>

        <label className="admin-moderation-label" style={{ marginTop: 16 }}>
          <input
            type="checkbox"
            checked={current.enabled === true}
            onChange={(event) => patch({ enabled: event.target.checked })}
          />
          {t("admin.appearance.enable")}
        </label>

        <div className="puju-btn-row" style={{ marginTop: 12 }}>
          <label className="puju-btn puju-btn--primary" style={{ cursor: "pointer" }}>
            {current.imageUrl ? t("admin.appearance.replace") : t("admin.appearance.upload")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              disabled={busy}
              onChange={upload}
            />
          </label>
          <button
            type="button"
            className="puju-btn puju-btn--outline"
            disabled={busy || !current.imageUrl}
            onClick={() => patch({ imageUrl: "", enabled: false })}
          >
            {t("admin.appearance.remove")}
          </button>
        </div>

        <label className="admin-moderation-label" style={{ display: "block", marginTop: 16 }}>
          {t("admin.appearance.overlay")}: {current.overlay}%
          <input
            type="range"
            min="0"
            max="100"
            value={current.overlay}
            onChange={(event) => patch({ overlay: Number(event.target.value) })}
            style={{ display: "block", width: "min(420px, 100%)", marginTop: 8 }}
          />
        </label>

        {pageId === "home" ? (
          <>
            <label className="admin-moderation-label">
              {t("admin.appearance.titleField")}
              <input
                value={current.title}
                maxLength={80}
                onChange={(event) => patch({ title: event.target.value })}
              />
            </label>
            <label className="admin-moderation-label">
              {t("admin.appearance.subtitleField")}
              <textarea
                rows={2}
                maxLength={220}
                value={current.subtitle}
                onChange={(event) => patch({ subtitle: event.target.value })}
              />
            </label>
          </>
        ) : null}

        <div className="puju-btn-row" style={{ marginTop: 16 }}>
          <button type="button" className="puju-btn puju-btn--success" disabled={busy} onClick={save}>
            {t("admin.appearance.save")}
          </button>
          <button type="button" className="puju-btn puju-btn--outline" disabled={busy} onClick={reset}>
            {t("admin.appearance.reset")}
          </button>
          {pageId === "home" ? (
            <Link to="/" className="puju-btn puju-btn--outline">
              {t("admin.appearance.previewHome")}
            </Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
