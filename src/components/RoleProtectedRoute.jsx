import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { resolveVerifiedRouteAccess } from "../utils/emailVerification";

function RoleProtectedRoute({
  children,
  allowedRoles = [],
}) {
  const { t } = useLanguage();
  const { user, role, loading, accountBlocked, isAdmin } = useAuth();
  const verifiedAccess = resolveVerifiedRouteAccess({ loading, user });

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background:
            "linear-gradient(135deg,#020617,#0f172a)",
          color: "#fff",
          fontSize: "16px",
          fontWeight: "700",
        }}
      >
        {t("common.checking")}
      </div>
    );
  }

  if (verifiedAccess.status === "unauthenticated") {
    return (
      <Navigate
        to="/login"
        replace
      />
    );
  }

  if (verifiedAccess.status === "unverified") {
    return (
      <Navigate
        to="/verify-email"
        replace
      />
    );
  }

  if (accountBlocked) {
    return (
      <Navigate
        to="/account-blocked"
        replace
      />
    );
  }

  const normalizedRole = (role || "")
    .toString()
    .trim()
    .toLowerCase();

  const isTenant =
    normalizedRole === "tenant" ||
    normalizedRole === "mpangaji" ||
    normalizedRole === "renter";

  const isOwner =
    normalizedRole === "owner" ||
    normalizedRole === "property owner" ||
    normalizedRole === "propertyowner" ||
    normalizedRole === "property_owner" ||
    normalizedRole === "landlord" ||
    normalizedRole === "mmiliki" ||
    normalizedRole === "mmiliki wa nyumba";

  const isAgent =
    normalizedRole === "agent" ||
    normalizedRole === "property agent" ||
    normalizedRole === "propertyagent" ||
    normalizedRole === "property_agent" ||
    normalizedRole === "dalali";

  if (allowedRoles.length > 0) {
    const normalizedAllowedRoles =
      allowedRoles.map((item) =>
        item
          .toString()
          .trim()
          .toLowerCase()
      );

    const roleAllowed =
      normalizedAllowedRoles.some(
        (allowedRole) => {
          if (
            allowedRole === "tenant" ||
            allowedRole === "mpangaji"
          ) {
            return isTenant;
          }

          if (
            allowedRole === "owner" ||
            allowedRole === "property owner" ||
            allowedRole === "mmiliki" ||
            allowedRole === "mmiliki wa nyumba"
          ) {
            return isOwner;
          }

          if (
            allowedRole === "agent" ||
            allowedRole === "property agent" ||
            allowedRole === "dalali"
          ) {
            return isAgent;
          }

          return (
            normalizedRole ===
            allowedRole
          );
        }
      );

    if (!roleAllowed) {
      if (isTenant) {
        return (
          <Navigate
            to="/tenant-dashboard"
            replace
          />
        );
      }

      if (isOwner) {
        return (
          <Navigate
            to="/owner-dashboard"
            replace
          />
        );
      }

      if (isAgent) {
        return (
          <Navigate
            to="/agent-dashboard"
            replace
          />
        );
      }

      return (
        <Navigate
          to={isAdmin ? "/admin" : "/"}
          replace
        />
      );
    }
  }

  return children;
}

export default RoleProtectedRoute;
