import { Link } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import "../../styles/AdminPanel.css";

export default function AccessDenied() {
  const { t } = useLanguage();

  return (
    <div className="admin-shell">
      <main className="admin-main">
        <div className="admin-stat" style={{ maxWidth: 520, margin: "12vh auto" }}>
          <div className="admin-kicker">{t("admin.panel")}</div>
          <h1 className="admin-title">{t("admin.accessDenied")}</h1>
          <p>{t("admin.accessDeniedText")}</p>
          <p>
            <Link to="/" className="admin-home">
              {t("admin.nav.home")}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
