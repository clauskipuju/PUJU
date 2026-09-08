import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { getAccountStatus } from "../utils/admin/accountStatus";

export default function AccountBlocked() {
  const { profile, logout } = useAuth();
  const { t } = useLanguage();
  const status = getAccountStatus(profile);

  return (
    <div className="puju-app-shell">
      <div className="puju-page puju-page--narrow">
        <div className="puju-card puju-card--3d">
          <h1 className="puju-page-title">{t("account.blockedTitle")}</h1>
          <p>
            {status === "removed"
              ? t("account.removedText")
              : t("account.suspendedText")}
          </p>
          <p style={{ color: "var(--puju-text-muted)", marginTop: 12 }}>
            {t("account.blockedNote")}
          </p>
          <div className="puju-btn-row" style={{ marginTop: 20 }}>
            <Link to="/" className="puju-btn puju-btn--outline">
              {t("admin.nav.home")}
            </Link>
            <button type="button" className="puju-btn puju-btn--primary" onClick={logout}>
              {t("nav.logout")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
