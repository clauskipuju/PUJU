import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { resolveVerifiedRouteAccess } from "../utils/emailVerification";

function ProtectedRoute({ children }) {
  const { t } = useLanguage();
  const { user, loading, accountBlocked } = useAuth();
  const access = resolveVerifiedRouteAccess({ loading, user });

  if (access.status === "loading") {
    return <h2 style={{ textAlign: "center" }}>{t("common.loading")}</h2>;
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

  return children;
}

export default ProtectedRoute;
