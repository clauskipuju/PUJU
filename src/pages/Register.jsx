import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";
import { useLanguage } from "../context/LanguageContext";
import { usePageAppearance } from "../context/PageAppearanceContext";
import {
  getFirebaseUserMessage,
  logFirebaseError,
} from "../utils/firebaseError";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";
import { MIN_PASSWORD_LENGTH } from "../utils/accountSecurity";
import { getRegionNames } from "../data/tanzaniaLocations";
import {
  buildVerificationActionCodeSettings,
  sendVerificationEmailForUser,
  validateRegistration,
} from "../utils/emailVerification";
import {
  finishClaimingSession,
  generateSessionId,
  startClaimingSession,
} from "../utils/session";

function Register() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const registerAppearance = usePageAppearance("register");

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [region, setRegion] = useState("");
  const [role, setRole] = useState("Mpangaji");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();

    const validation = validateRegistration({
      email,
      password,
      confirmPassword,
      role,
    });

    if (!validation.ok) {
      const reasons = {
        invalid_email: t("register.invalidEmail"),
        invalid_role: t("register.invalidRole"),
        password_short: t("register.passwordShort"),
        password_mismatch: t("register.passwordMismatch"),
      };
      alert(reasons[validation.reason] || t("register.fail"));
      return;
    }

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        validation.email,
        password
      );

      const user = userCredential.user;
      const sendResult = await sendVerificationEmailForUser(
        user,
        sendEmailVerification,
        buildVerificationActionCodeSettings({
          envOrigin: import.meta.env.VITE_AUTH_CONTINUE_ORIGIN,
          windowOrigin: window.location.origin,
        })
      );
      if (!sendResult.ok) {
        logFirebaseError("Register.sendEmailVerification", sendResult.error);
      }

      const sessionId = generateSessionId();
      startClaimingSession(user.uid, sessionId);

      try {
        await setDoc(doc(db, "users", user.uid), {
          uid: user.uid,
          fullName: String(fullName || "").trim(),
          phone: String(phone || "").trim(),
          email: validation.email,
          region,
          role: validation.role,
          language,
          accountStatus: "active",
          activeSessionId: sessionId,
          createdAt: new Date(),
        });
        await setDoc(doc(db, "userPublic", user.uid), {
          uid: user.uid,
          fullName: String(fullName || "").trim(),
          role: validation.role,
          photo: "",
        });
      } finally {
        finishClaimingSession();
      }

      if (sendResult.ok) {
        alert(t("register.verificationSent"));
      } else {
        alert(
          getFirebaseUserMessage(
            sendResult.error,
            t("register.verificationSendFail")
          )
        );
      }
      navigate("/verify-email", {
        state: {
          verificationSendFailed: !sendResult.ok,
          verificationSentAt: sendResult.ok ? Date.now() : 0,
        },
      });
    } catch (error) {
      finishClaimingSession();
      logFirebaseError("Register.createUser", error);
      alert(getFirebaseUserMessage(error, t("register.fail")));
    }
  };

  return (
    <div
      style={{
        background:
          "radial-gradient(circle at 10% 5%, rgba(37,99,235,.28), transparent 28%), radial-gradient(circle at 90% 15%, rgba(124,58,237,.22), transparent 30%), linear-gradient(135deg,#020617,#0f172a 48%,#111827)",
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        padding: "20px",
        overflowX: "hidden",
        boxSizing: "border-box",
        ...(appearanceBackgroundStyle(registerAppearance) || {}),
      }}
    >
      <form
        onSubmit={handleRegister}
        style={{
          background: "linear-gradient(145deg, rgba(30,41,59,.96), rgba(15,23,42,.94))",
          padding: "clamp(20px, 5vw, 40px)",
          width: "min(420px, 100%)",
          maxWidth: "100%",
          boxSizing: "border-box",
          overflowWrap: "anywhere",
          borderRadius: "22px",
          boxShadow: "0 25px 55px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.06)",
          border: "1px solid rgba(148,163,184,.16)",
          color: "#fff",
        }}
      >
        <h1 style={{ textAlign: "center", color: "#60a5fa", maxWidth: "100%", overflowWrap: "anywhere", fontSize: "clamp(28px, 8vw, 2rem)" }}>
          🏠 KIPUJU
        </h1>

        <h2 style={{ textAlign: "center" }}>
          {t("register.title")}
        </h2>

        <p style={{ textAlign: "center", color: "#94a3b8" }}></p>
        <input
          type="text"
          placeholder={t("register.fullName")}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          style={inputStyle}
          required
        />

        <input
          type="text"
          placeholder={t("register.phone")}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          style={inputStyle}
          required
        />

        <input
          type="email"
          placeholder={t("register.email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={inputStyle}
          required
        />

        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          style={inputStyle}
          required
        >
          <option value="">{t("register.region")}</option>
          {getRegionNames().map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          style={inputStyle}
        >
          <option value="Mpangaji">{t("register.roleTenant")}</option>
          <option value="Dalali">{t("register.roleAgent")}</option>
          <option value="Mmiliki wa Nyumba">{t("register.roleOwner")}</option>
        </select>

        <input
          type={showPassword ? "text" : "password"}
          placeholder={t("register.password")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
          minLength={MIN_PASSWORD_LENGTH}
          required
        />

        <input
          type={showPassword ? "text" : "password"}
          placeholder={t("register.confirmPassword")}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          style={inputStyle}
          minLength={MIN_PASSWORD_LENGTH}
          required
        />

        <label style={{ display: "block", marginTop: "15px" }}>
          <input
            type="checkbox"
            checked={showPassword}
            onChange={() => setShowPassword(!showPassword)}
          />{" "}
          {t("register.showPassword")}
        </label>

        <button
          type="submit"
          style={{
            width: "100%",
            marginTop: "20px",
            padding: "12px",
            background: "#2563eb",
            color: "white",
            border: "none",
            borderRadius: "6px",
            fontSize: "16px",
            cursor: "pointer",
          }}
        >
          {t("register.submit")}
        </button>

        <p style={{ marginTop: "20px", textAlign: "center" }}>
          {t("register.hasAccount")}{" "}
          <Link to="/login">{t("register.loginLink")}</Link>
        </p>

        <p style={{ textAlign: "center" }}>
          <Link to="/">⬅ {t("register.backHome")}</Link>
        </p>
      </form>
    </div>
  );
}

const inputStyle = {
  width: "100%",
  padding: "12px",
  marginTop: "15px",
  borderRadius: "10px",
  border: "1px solid #374151",
  background: "#374151",
  color: "#fff",
  boxSizing: "border-box",
};

export default Register;