import { NavLink, Link, Outlet } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import "../../styles/AdminPanel.css";

export default function AdminLayout() {
  const { t } = useLanguage();

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div>
          <div className="admin-kicker">{t("admin.panel")}</div>
          <div className="admin-brand">PUJU ADMIN</div>
        </div>
        <nav className="admin-nav">
          <NavLink to="/admin" end className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.dashboard")}
          </NavLink>
          <NavLink to="/admin/users" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.users")}
          </NavLink>
          <NavLink to="/admin/broadcast" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.broadcast")}
          </NavLink>
          <NavLink to="/admin/moderation" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.moderation")}
          </NavLink>
          <NavLink to="/admin/home" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.homeCms")}
          </NavLink>
          <NavLink to="/admin/appearance" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.appearance")}
          </NavLink>
          <NavLink to="/admin/advertisements" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.ads")}
          </NavLink>
          <NavLink to="/admin/payments" className={({ isActive }) => (isActive ? "is-active" : "")}>
            {t("admin.nav.payments")}
          </NavLink>
          <Link to="/" className="admin-home">
            {t("admin.nav.home")}
          </Link>
        </nav>
      </header>
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
