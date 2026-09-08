import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "firebase/auth";
import { auth, db } from "../firebase";
import { doc, getDoc } from "firebase/firestore";
import {
  getFirebaseUserMessage,
  logFirebaseError,
} from "../utils/firebaseError";
import { activateDeviceSession } from "../context/AuthContext";
import {
  consumeSessionTaken,
  clearLocalSessionId,
  finishClaimingSession,
  generateSessionId,
  startClaimingSession,
} from "../utils/session";
import { useLanguage } from "../context/LanguageContext";
import { hasAdminClaim } from "../utils/moderation/adminAuth";
import { postAuthDestination, normalizeEmail, sendPasswordResetForAddress } from "../utils/emailVerification";
import { isAccountBlocked } from "../utils/admin/accountStatus";
import { usePageAppearance } from "../context/PageAppearanceContext";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";

function Login() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const loginAppearance = usePageAppearance("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [sessionMessage, setSessionMessage] = useState("");
  const [resetMessage, setResetMessage] = useState("");

  useEffect(() => {
    if (consumeSessionTaken()) {
      setSessionMessage(t("login.sessionTaken"));
    }
  }, [t]);

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      const sessionId = generateSessionId();
      const userCredential = await signInWithEmailAndPassword(
        auth,
        normalizeEmail(email),
        password
      );

      const user = userCredential.user;
      startClaimingSession(user.uid, sessionId);

      const docRef = doc(db, "users", user.uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        if (isAccountBlocked(docSnap.data())) {
          finishClaimingSession();
          clearLocalSessionId(user.uid);
          await signOut(auth);
          alert(t("account.suspendedText"));
          return;
        }

        await activateDeviceSession(user.uid, sessionId);

        let isAdmin = false;
        try {
          const tokenResult = await user.getIdTokenResult(true);
          isAdmin = hasAdminClaim(tokenResult);
        } catch (error) {
          logFirebaseError("Login.adminClaim", error);
        }

        alert(t("login.success"));
        navigate(
          postAuthDestination({
            user,
            role: docSnap.data()?.role,
            isAdmin,
          })
        );
      } else {
        finishClaimingSession();
        clearLocalSessionId(user.uid);
        await signOut(auth);
        alert(t("login.missingProfile"));
      }
    } catch (error) {
      finishClaimingSession();
      clearLocalSessionId(auth.currentUser?.uid);
      logFirebaseError("Login.signIn", error);
      alert(getFirebaseUserMessage(error, t("login.fail")));
    }
  };

  const handleForgotPassword = async () => {
    setResetMessage("");
    const result = await sendPasswordResetForAddress(email, (address) =>
      sendPasswordResetEmail(auth, address)
    );
    if (!result.ok) {
      if (result.reason === "invalid_email") {
        alert(t("login.resetNeedEmail"));
        return;
      }
      logFirebaseError("Login.resetPassword", result.error);
      alert(getFirebaseUserMessage(result.error, t("login.resetFail")));
      return;
    }
    setResetMessage(t("login.resetSent"));
  };

  return (
    <div style={{ ...containerStyle, ...(appearanceBackgroundStyle(loginAppearance) || {}) }}>
      <form onSubmit={handleLogin} style={formStyle}>
        <h1 style={logoStyle}>🏠 KIPUJU</h1>

        <h2>{t("login.title")}</h2>

        <p style={{ color: "#d1d5db" }}>{t("login.welcome")}</p>

        {sessionMessage ? (
          <p
            role="alert"
            style={{
              background: "rgba(239,68,68,.16)",
              border: "1px solid rgba(248,113,113,.45)",
              color: "#fecaca",
              borderRadius: 12,
              padding: "12px 14px",
              marginTop: 16,
              fontWeight: 700,
            }}
          >
            {sessionMessage}
          </p>
        ) : null}

        <input
          type="email"
          placeholder={t("login.email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={inputStyle}
          required
        />

        <input
          type={showPassword ? "text" : "password"}
          placeholder={t("login.password")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
          required
        />

        <div style={{ marginTop: "15px", color: "#fff" }}>
          <input
            type="checkbox"
            onChange={() => setShowPassword(!showPassword)}
          />{" "}
          {t("login.showPassword")}
        </div>

        {resetMessage ? (
          <p role="status" style={{ color: "#bbf7d0", marginTop: 16, fontWeight: 700 }}>
            {resetMessage}
          </p>
        ) : null}

        <button type="submit" style={buttonStyle}>
          {t("login.submit")}
        </button>

        <button
          type="button"
          onClick={handleForgotPassword}
          style={{
            ...buttonStyle,
            background: "transparent",
            border: "1px solid rgba(148,163,184,.45)",
            marginTop: 12,
          }}
        >
          {t("login.forgotPassword")}
        </button>

        <p style={{ marginTop: "20px" }}>
          {t("login.noAccount")}{" "}
          <Link to="/register">{t("login.registerLink")}</Link>
        </p>

        <Link to="/">⬅ {t("login.backHome")}</Link>
      </form>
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

const formStyle = {
  background: "linear-gradient(145deg, rgba(30,41,59,.96), rgba(15,23,42,.94))",
  color: "#fff",
  padding: "clamp(20px, 5vw, 40px)",
  width: "min(420px, 100%)",
  maxWidth: "100%",
  boxSizing: "border-box",
  overflowWrap: "anywhere",
  borderRadius: "22px",
  boxShadow: "0 25px 55px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.06)",
  border: "1px solid rgba(148,163,184,.16)",
  textAlign: "center",
};

const logoStyle = {
  color: "#3b82f6",
  fontSize: "clamp(28px, 10vw, 52px)",
  fontWeight: "bold",
  marginBottom: "10px",
  maxWidth: "100%",
  overflowWrap: "anywhere",
};

const inputStyle = {
  width: "100%",
  padding: "13px",
  marginTop: "15px",
  borderRadius: "8px",
  border: "1px solid #374151",
  background: "#374151",
  color: "#fff",
  boxSizing: "border-box",
};

const buttonStyle = {
  width: "100%",
  padding: "13px",
  marginTop: "20px",
  background: "#2563eb",
  color: "#fff",
  border: "none",
  borderRadius: "8px",
  cursor: "pointer",
  fontSize: "16px",
  fontWeight: "bold",
};

export default Login;
