import { Link, NavLink, useLocation } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useActivityCounts } from "../context/ActivityCountsContext";
import { useUnreadMessageCount } from "../hooks/useUnreadMessageCount";
import { useLatestListings } from "../context/LatestListingsContext";
import { getRoleDashboardPath } from "../utils/authState";
import {
  formatNewListingsBadge,
  shouldShowNewListingsBadge,
} from "../utils/latestListings";
import "../styles/puju.css";

function NavCountBadge({ count, label, display }) {
  if (!count) {
    return null;
  }

  return (
    <span className="navbar-unread">
      <span className="navbar-unread-badge" aria-label={label}>
        {display || (count > 99 ? "99+" : count)}
      </span>
    </span>
  );
}

function primaryClass({ isActive }) {
  return `navbar-primary-link${isActive ? " is-active" : ""}`;
}

function desktopClass({ isActive }) {
  return isActive ? "is-active" : undefined;
}

function AccountDropdownLinks({
  dashboardLink,
  requestsLink,
  showTenantRequestsLink,
  showAdminLink,
  unreadCount,
  unreadLabel,
  unreadNotifications,
  unreadNotificationsLabel,
  favoritesCount,
  favoritesLabel,
  verified,
  t,
  onNavigate,
  onLogout,
}) {
  if (!verified) {
    return (
      <div className="dropdown-menu">
        <Link to="/verify-email" onClick={onNavigate}>
          ✉️ {t("nav.verifyEmail")}
        </Link>
        <button
          type="button"
          className="logout-dropdown"
          onClick={onLogout}
        >
          🚪 {t("nav.logout")}
        </button>
      </div>
    );
  }

  return (
    <div className="dropdown-menu">
      {showAdminLink ? (
        <Link to="/admin" onClick={onNavigate}>
          🛡️ {t("nav.adminDashboard")}
        </Link>
      ) : null}

      <Link to={dashboardLink} onClick={onNavigate}>
        🏠 {t("nav.dashboard")}
      </Link>

      <Link to="/favorites" onClick={onNavigate}>
        ❤️ {t("nav.favorites")}
        <NavCountBadge count={favoritesCount} label={favoritesLabel} />
      </Link>

      <Link to="/messages" onClick={onNavigate}>
        💬 {t("nav.messages")}
          <NavCountBadge count={unreadCount} label={unreadLabel} />
      </Link>

      {showTenantRequestsLink && (
        <Link to={requestsLink} onClick={onNavigate}>
          📝 {t("nav.requests")}
        </Link>
      )}

      <Link to="/notifications" onClick={onNavigate}>
        🔔 {t("nav.notifications")}
        <NavCountBadge
          count={unreadNotifications}
          label={unreadNotificationsLabel}
        />
      </Link>

      <Link to="/profile" onClick={onNavigate}>
        👤 {t("nav.profile")}
      </Link>

      <Link to="/settings" onClick={onNavigate}>
        ⚙️ {t("nav.settings")}
      </Link>

      <button
        type="button"
        className="logout-dropdown"
        onClick={onLogout}
      >
        🚪 {t("nav.logout")}
      </button>
    </div>
  );
}

function Navbar() {
  const { user, role, loading, logout, isAdmin, emailVerified } = useAuth();
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const [openMenu, setOpenMenu] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { unreadCount } = useUnreadMessageCount(user);
  const { unreadNotifications, favoritesCount } = useActivityCounts();
  const { newCount } = useLatestListings();
  const newListingsBadge = formatNewListingsBadge(newCount);

  const handleLogout = async () => {
    setOpenMenu(false);
    setMobileNavOpen(false);
    await logout();
  };

  const closeMobileNav = () => {
    setMobileNavOpen(false);
    setOpenMenu(false);
  };

  const dashboardLink = getRoleDashboardPath(role);
  const showAppLinks = !user || emailVerified;

  const requestsLink =
    role === "Mpangaji" ? "/requests" : "/owner-requests";

  const showTenantRequestsLink = role === "Mpangaji";
  const unreadLabel = t("nav.unreadMessages", { count: unreadCount });
  const unreadNotificationsLabel = t("nav.unreadNotifications", {
    count: unreadNotifications,
  });
  const favoritesLabel = t("nav.favoriteCount", { count: favoritesCount });
  const newListingsLabel = t("nav.latestCount", { count: newListingsBadge });
  const homeAria =
    newCount > 0 ? `${t("nav.home")}, ${newListingsLabel}` : t("nav.home");
  const messagesAria =
    unreadCount > 0
      ? `${t("nav.messages")}, ${unreadLabel}`
      : t("nav.messages");
  const notificationsAria =
    unreadNotifications > 0
      ? `${t("nav.notifications")}, ${unreadNotificationsLabel}`
      : t("nav.notifications");
  const favoritesAria =
    favoritesCount > 0
      ? `${t("nav.favorites")}, ${favoritesLabel}`
      : t("nav.favorites");

  const messagesActive =
    pathname.startsWith("/messages") || pathname.startsWith("/chat");
  const requestsActive =
    pathname.startsWith("/requests") ||
    pathname.startsWith("/owner-requests");
  const accountActive =
    pathname.startsWith("/profile") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/edit-profile") ||
    pathname.startsWith("/tenant-dashboard") ||
    pathname.startsWith("/owner-dashboard") ||
    pathname.startsWith("/agent-dashboard") ||
    pathname.startsWith("/admin");

  const accountMenu = (
    <AccountDropdownLinks
      dashboardLink={dashboardLink}
      requestsLink={requestsLink}
      showTenantRequestsLink={showTenantRequestsLink}
      showAdminLink={Boolean(isAdmin && emailVerified)}
      unreadCount={unreadCount}
      unreadLabel={unreadLabel}
      unreadNotifications={unreadNotifications}
      unreadNotificationsLabel={unreadNotificationsLabel}
      favoritesCount={favoritesCount}
      favoritesLabel={favoritesLabel}
      verified={Boolean(emailVerified)}
      t={t}
      onNavigate={closeMobileNav}
      onLogout={handleLogout}
    />
  );

  return (
    <nav className="navbar" aria-label="Main navigation">
      <div className="navbar-bar">
        <div className="navbar-logo">
          <Link
            to="/"
            className="navbar-brand"
            onClick={closeMobileNav}
            aria-label="KIPUJU Home"
          >
            <span className="navbar-brand-mark" aria-hidden="true">
              🏠
            </span>
            <span className="navbar-brand-text">KIPUJU</span>
          </Link>
        </div>

        <button
          type="button"
          className="navbar-toggle"
          aria-expanded={mobileNavOpen}
          aria-controls="navbar-panel"
          aria-label={mobileNavOpen ? t("nav.closeMenu") : t("nav.openMenu")}
          onClick={() => {
            setMobileNavOpen(!mobileNavOpen);
            setOpenMenu(false);
          }}
        >
          {mobileNavOpen ? "✕" : "☰"}
        </button>
      </div>

      <div className="navbar-primary" aria-label="Primary navigation">
        <NavLink
          to="/"
          end
          className={primaryClass}
          onClick={closeMobileNav}
          aria-label={homeAria}
        >
          <span className="navbar-primary-icon-wrap">
            <span className="navbar-primary-icon" aria-hidden="true">
              🏠
            </span>
            <NavCountBadge
              count={shouldShowNewListingsBadge(newCount) ? newCount : 0}
              display={newListingsBadge}
              label={newListingsLabel}
            />
          </span>
          <span className="navbar-primary-label">{t("nav.home")}</span>
        </NavLink>

        {showAppLinks ? (
        <NavLink
          to="/favorites"
          className={primaryClass}
          onClick={closeMobileNav}
          aria-label={favoritesAria}
        >
          <span className="navbar-primary-icon" aria-hidden="true">
            ❤️
          </span>
          <span className="navbar-primary-label">{t("nav.favorites")}</span>
          <NavCountBadge count={favoritesCount} label={favoritesLabel} />
        </NavLink>
        ) : null}

        {showAppLinks ? (
        <NavLink
          to="/messages"
          className={() => primaryClass({ isActive: messagesActive })}
          onClick={closeMobileNav}
          aria-label={messagesAria}
        >
          <span className="navbar-primary-icon" aria-hidden="true">
            💬
          </span>
          <span className="navbar-primary-label">{t("nav.messages")}</span>
          <NavCountBadge count={unreadCount} label={unreadLabel} />
        </NavLink>
        ) : null}

        {showAppLinks ? (
        <NavLink
          to={requestsLink}
          className={() => primaryClass({ isActive: requestsActive })}
          onClick={closeMobileNav}
        >
          <span className="navbar-primary-icon" aria-hidden="true">
            📝
          </span>
          <span className="navbar-primary-label">{t("nav.requests")}</span>
        </NavLink>
        ) : null}

        {showAppLinks ? (
        <NavLink
          to="/notifications"
          className={primaryClass}
          onClick={closeMobileNav}
          aria-label={notificationsAria}
        >
          <span className="navbar-primary-icon-wrap">
            <span className="navbar-primary-icon" aria-hidden="true">
              🔔
            </span>
            <NavCountBadge
              count={unreadNotifications}
              label={unreadNotificationsLabel}
            />
          </span>
          <span className="navbar-primary-label">
            {t("nav.notifications")}
          </span>
        </NavLink>
        ) : (
          user ? (
            <NavLink
              to="/verify-email"
              className={primaryClass}
              onClick={closeMobileNav}
            >
              <span className="navbar-primary-icon" aria-hidden="true">
                ✉️
              </span>
              <span className="navbar-primary-label">{t("nav.verifyEmail")}</span>
            </NavLink>
          ) : null
        )}

        {!loading && user ? (
          <div className="profile-menu navbar-primary-account">
            <button
              type="button"
              className={`navbar-primary-link${accountActive ? " is-active" : ""}`}
              aria-expanded={openMenu}
              aria-haspopup="true"
              onClick={() => {
                setOpenMenu(!openMenu);
                setMobileNavOpen(false);
              }}
            >
              <span className="navbar-primary-icon" aria-hidden="true">
                👤
              </span>
              <span className="navbar-primary-label">{t("nav.account")}</span>
            </button>
            {openMenu && accountMenu}
          </div>
        ) : (
          <NavLink
            to="/login"
            className={primaryClass}
            onClick={closeMobileNav}
          >
            <span className="navbar-primary-icon" aria-hidden="true">
              👤
            </span>
            <span className="navbar-primary-label">{t("nav.account")}</span>
          </NavLink>
        )}
      </div>

      <div
        id="navbar-panel"
        className={`navbar-panel ${mobileNavOpen ? "is-open" : ""}`}
      >
        <div className="navbar-links">
          <NavLink
            to="/"
            end
            className={desktopClass}
            onClick={closeMobileNav}
            aria-label={homeAria}
          >
            🏠 {t("nav.home")}
            <NavCountBadge
              count={shouldShowNewListingsBadge(newCount) ? newCount : 0}
              display={newListingsBadge}
              label={newListingsLabel}
            />
          </NavLink>

          {showAppLinks ? (
          <NavLink
            to="/favorites"
            className={desktopClass}
            onClick={closeMobileNav}
            aria-label={favoritesAria}
          >
            ❤️ {t("nav.favorites")}
            <NavCountBadge count={favoritesCount} label={favoritesLabel} />
          </NavLink>
          ) : null}

          {showAppLinks ? (
          <NavLink
            to="/messages"
            className={() => desktopClass({ isActive: messagesActive })}
            onClick={closeMobileNav}
            aria-label={messagesAria}
          >
            💬 {t("nav.messages")}
            <NavCountBadge count={unreadCount} label={unreadLabel} />
          </NavLink>
          ) : null}

          {showAppLinks && showTenantRequestsLink && (
            <NavLink
              to={requestsLink}
              className={() => desktopClass({ isActive: requestsActive })}
              onClick={closeMobileNav}
            >
              📝 {t("nav.requests")}
            </NavLink>
          )}

          {!loading && user && showAppLinks && (
            <NavLink
              to="/notifications"
              className={desktopClass}
              onClick={closeMobileNav}
              aria-label={notificationsAria}
            >
              🔔 {t("nav.notifications")}
              <NavCountBadge
                count={unreadNotifications}
                label={unreadNotificationsLabel}
              />
            </NavLink>
          )}
        </div>

        <div className="navbar-actions">
          {!loading && !user && (
            <>
              <Link to="/login" onClick={closeMobileNav}>
                <button type="button" className="nav-btn">
                  {t("nav.login")}
                </button>
              </Link>

              <Link to="/register" onClick={closeMobileNav}>
                <button type="button" className="nav-btn register-btn">
                  {t("nav.register")}
                </button>
              </Link>
            </>
          )}

          {!loading && user && (
            <div className="profile-menu">
              <button
                type="button"
                className={`profile-btn${accountActive ? " is-active" : ""}`}
                aria-expanded={openMenu}
                aria-haspopup="true"
                onClick={() => setOpenMenu(!openMenu)}
              >
                👤 {t("nav.account")} ▼
              </button>

              {openMenu && accountMenu}
            </div>
          )}
        </div>

        <div className="navbar-mobile-extra">
          {!loading && !user && (
            <>
              <p className="navbar-mobile-heading">{t("nav.account")}</p>
              <Link to="/login" onClick={closeMobileNav}>
                {t("nav.login")}
              </Link>
              <Link to="/register" onClick={closeMobileNav}>
                {t("nav.register")}
              </Link>
            </>
          )}

          {!loading && user && (
            <>
              <p className="navbar-mobile-heading">{t("nav.account")}</p>
              {emailVerified && isAdmin ? (
                <Link to="/admin" onClick={closeMobileNav}>
                  🛡️ {t("nav.adminDashboard")}
                </Link>
              ) : null}
              {emailVerified ? (
                <Link to={dashboardLink} onClick={closeMobileNav}>
                  🏠 {t("nav.dashboard")}
                </Link>
              ) : (
                <Link to="/verify-email" onClick={closeMobileNav}>
                  ✉️ {t("nav.verifyEmail")}
                </Link>
              )}
              {emailVerified ? (
                <>
                  <Link to="/profile" onClick={closeMobileNav}>
                    👤 {t("nav.profile")}
                  </Link>
                  <Link to="/settings" onClick={closeMobileNav}>
                    ⚙️ {t("nav.settings")}
                  </Link>
                </>
              ) : null}
              <button
                type="button"
                className="logout-dropdown"
                onClick={handleLogout}
              >
                🚪 {t("nav.logout")}
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
