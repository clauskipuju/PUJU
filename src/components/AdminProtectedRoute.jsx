import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import AccessDenied from "../pages/admin/AccessDenied";
import { resolveAdminRouteAccess } from "../utils/admin/userManagement";

function AdminProtectedRoute({ children }) {
  const { t } = useLanguage();
  const { user, loading, isAdmin, accountBlocked } = useAuth();
  const access = resolveAdminRouteAccess({ loading, user, isAdmin });

  if (access.status === "loading") {
    return <h2 style={{ textAlign: "center" }}>{t("common.checking")}</h2>;
  }

  if (access.status === "unauthenticated") {
    return <Navigate to="/login" replace />;
  }

  if (access.status === "unverified") {
    return <Navigate to="/verify-email" replace />;
  }

  if (accountBlocked) {
    return <Navigate to="/account-blocked" replace />;
  }

  if (access.status === "denied") {
    return <AccessDenied />;
  }

  return children;
}

export default AdminProtectedRoute;
