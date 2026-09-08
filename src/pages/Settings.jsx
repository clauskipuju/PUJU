import { useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import AccountSecurity from "../components/AccountSecurity";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import {
  isNotificationSoundEnabled,
  setNotificationSoundsEnabled,
} from "../utils/notificationSound";
import { getRoleDashboardPath } from "../utils/authState";

function Settings() {
  const { role, isAdmin } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const [soundsEnabled, setSoundsEnabled] = useState(isNotificationSoundEnabled);
  const [browserPermission, setBrowserPermission] = useState(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );

  const dashboardLink = getRoleDashboardPath(role);

  const toggleSounds = () => {
    setSoundsEnabled(setNotificationSoundsEnabled(!soundsEnabled));
  };

  return (
    <div className="puju-app-shell">
    <div className="puju-page puju-page--narrow">
      <Navbar />

      <h1 className="puju-page-title">⚙️ {t("settings.title")}</h1>

      <div className="puju-card puju-card--3d" style={{ textAlign: "left" }}>
        <p style={{ color: "var(--puju-text-muted)", lineHeight: 1.7, marginBottom: 20 }}>
          {t("settings.intro")}
        </p>

        <h2 className="puju-section-title">{t("settings.language")}</h2>
        <div className="puju-lang-switch">
          <button
            type="button"
            className={`puju-lang-btn ${language === "sw" ? "is-active" : ""}`}
            onClick={() => setLanguage("sw")}
          >
            {t("settings.kiswahili")} 🇹🇿
          </button>
          <button
            type="button"
            className={`puju-lang-btn ${language === "en" ? "is-active" : ""}`}
            onClick={() => setLanguage("en")}
          >
            {t("settings.english")} 🇬🇧
          </button>
        </div>

        <div className="puju-setting-row">
          <div className="puju-setting-copy">
            <h2 className="puju-section-title">{t("settings.sounds")}</h2>
            <p>{t("settings.soundsHelp")}</p>
          </div>
          <button
            type="button"
            className={`puju-switch${soundsEnabled ? " is-on" : ""}`}
            role="switch"
            aria-checked={soundsEnabled}
            aria-label={t("settings.sounds")}
            onClick={toggleSounds}
          >
            <span className="puju-switch-knob" aria-hidden="true" />
          </button>
        </div>

        <div className="puju-setting-row">
          <div className="puju-setting-copy">
            <h2 className="puju-section-title">{t("settings.browserAlerts")}</h2>
            <p>{t("settings.browserAlertsHelp")}</p>
          </div>
          {browserPermission !== "unsupported" && browserPermission !== "granted" ? (
            <button
              type="button"
              className="puju-btn puju-btn--outline"
              onClick={() => {
                Notification.requestPermission()
                  .then((value) => setBrowserPermission(value))
                  .catch(() => {});
              }}
            >
              {t("settings.browserAlertsEnable")}
            </button>
          ) : null}
        </div>

        <div style={{ display: "grid", gap: 12, marginTop: 24 }}>
          <Link to="/edit-profile" className="puju-btn puju-btn--primary">
            ✏️ {t("settings.editProfile")}
          </Link>

          <Link to="/notifications" className="puju-btn puju-btn--outline">
            🔔 {t("settings.notifications")}
          </Link>

          <Link to="/about-puju" className="puju-btn puju-btn--outline">
            🏠 {t("settings.about")}
          </Link>

          {isAdmin ? (
            <Link to="/admin" className="puju-btn puju-btn--primary">
              {t("admin.panel")}
            </Link>
          ) : null}

          <Link to={dashboardLink} className="puju-btn puju-btn--outline">
            🏠 {t("settings.dashboard")}
          </Link>

          <Link to="/profile" className="puju-btn puju-btn--outline">
            ⬅ {t("settings.backProfile")}
          </Link>
        </div>

        <AccountSecurity />
      </div>
    </div>
    </div>
  );
}

export default Settings;
