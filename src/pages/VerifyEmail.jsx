import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import {
  postAuthDestination,
  shouldAllowResendVerification,
  verifyEmailBodyKey,
} from "../utils/emailVerification";
import { getFirebaseUserMessage, logFirebaseError } from "../utils/firebaseError";

function VerifyEmail() {
  const { t } = useLanguage();
  const location = useLocation();
  const {
    user,
    role,
    isAdmin,
    loading,
    emailVerified,
    refreshEmailVerification,
    resendVerificationEmail,
    logout,
  } = useAuth();
  const sendFailedOnArrival = location.state?.verificationSendFailed === true;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() =>
    sendFailedOnArrival ? t("verifyEmail.sendFail") : ""
  );
  const [lastSentAt, setLastSentAt] = useState(
    () => Number(location.state?.verificationSentAt) || 0
  );

  if (loading) {
    return <h2 style={{ textAlign: "center" }}>{t("common.loading")}</h2>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (emailVerified) {
    return (
      <Navigate
        to={postAuthDestination({ user, role, isAdmin })}
        replace
      />
    );
  }

  const handleResend = async () => {
    if (
      !shouldAllowResendVerification({
        lastSentAt,
        now: Date.now(),
      })
    ) {
      setMessage(t("verifyEmail.waitToResend"));
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const result = await resendVerificationEmail();
      if (result.ok) {
        setLastSentAt(Date.now());
        setMessage(t("verifyEmail.sent"));
      } else {
        setMessage(
          getFirebaseUserMessage(result.error, t("verifyEmail.sendFail"))
        );
      }
    } catch (error) {
      logFirebaseError("VerifyEmail.resend", error);
      setMessage(getFirebaseUserMessage(error, t("verifyEmail.sendFail")));
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setMessage("");
    try {
      const verified = await refreshEmailVerification();
      if (!verified) {
        setMessage(t("verifyEmail.stillUnverified"));
      }
    } catch (error) {
      logFirebaseError("VerifyEmail.refresh", error);
      setMessage(getFirebaseUserMessage(error, t("verifyEmail.refreshFail")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <h1 style={{ color: "#60a5fa", marginBottom: 8 }}>🏠 KIPUJU</h1>
        <h2>{t("verifyEmail.title")}</h2>
        <p style={{ color: "#cbd5e1", lineHeight: 1.6 }}>
          {t(verifyEmailBodyKey({ sendFailed: sendFailedOnArrival }), {
            email: user.email || "",
          })}
        </p>

        {message ? (
          <p role="alert" style={alertStyle}>
            {message}
          </p>
        ) : null}

        <button
          type="button"
          style={buttonStyle}
          disabled={busy}
          onClick={handleRefresh}
        >
          {t("verifyEmail.refresh")}
        </button>

        <button
          type="button"
          style={{ ...buttonStyle, background: "#334155" }}
          disabled={busy}
          onClick={handleResend}
        >
          {t("verifyEmail.resend")}
        </button>

        <button
          type="button"
          style={{ ...buttonStyle, background: "#7f1d1d" }}
          disabled={busy}
          onClick={logout}
        >
          {t("nav.logout")}
        </button>

        <p style={{ marginTop: 20 }}>
          <Link to="/">{t("login.backHome")}</Link>
        </p>
      </div>
    </div>
  );
}

const containerStyle = {
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  minHeight: "100vh",
  padding: "20px",
  overflowX: "hidden",
  boxSizing: "border-box",
  background:
    "radial-gradient(circle at 10% 5%, rgba(37,99,235,.28), transparent 28%), radial-gradient(circle at 90% 15%, rgba(124,58,237,.22), transparent 30%), linear-gradient(135deg,#020617,#0f172a 48%,#111827)",
};

const cardStyle = {
  background: "linear-gradient(145deg, rgba(30,41,59,.96), rgba(15,23,42,.94))",
  color: "#fff",
  padding: "clamp(20px, 5vw, 40px)",
  width: "min(460px, 100%)",
  maxWidth: "100%",
  boxSizing: "border-box",
  overflowWrap: "anywhere",
  borderRadius: "22px",
  boxShadow: "0 25px 55px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.06)",
  border: "1px solid rgba(148,163,184,.16)",
  textAlign: "center",
};

const alertStyle = {
  background: "rgba(37,99,235,.16)",
  border: "1px solid rgba(96,165,250,.45)",
  color: "#dbeafe",
  borderRadius: 12,
  padding: "12px 14px",
  marginTop: 16,
  fontWeight: 700,
};

const buttonStyle = {
  width: "100%",
  padding: "13px",
  marginTop: "12px",
  background: "#2563eb",
  color: "#fff",
  border: "none",
  borderRadius: "8px",
  cursor: "pointer",
  fontSize: "16px",
  fontWeight: "bold",
};

export default VerifyEmail;
