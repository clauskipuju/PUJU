import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import {
  getFirebaseUserMessage,
} from "../utils/firebaseError";
import {
  DELETE_ACCOUNT_CONFIRMATION,
  MIN_PASSWORD_LENGTH,
} from "../utils/accountSecurity";
import {
  changePasswordWithReauth,
  deleteCurrentAccount,
} from "../utils/accountSecurityActions";

const PASSWORD_REASON_KEYS = {
  missing_current: "settings.password.currentRequired",
  missing_new: "settings.password.newRequired",
  too_short: "settings.password.tooShort",
  mismatch: "settings.password.mismatch",
  same_as_current: "settings.password.sameAsCurrent",
  unauthenticated: "settings.security.unauthenticated",
};

function messageFromResult(result, t, fallbackKey) {
  if (!result || result.ok) {
    return "";
  }

  if (result.reason === "firebase") {
    return getFirebaseUserMessage(result.error, t(fallbackKey));
  }

  const key = PASSWORD_REASON_KEYS[result.reason];
  if (key) {
    return t(key);
  }

  if (result.reason === "confirm_mismatch") {
    return t("settings.delete.confirmMismatch");
  }

  return t(fallbackKey);
}

function AccountSecurity() {
  const navigate = useNavigate();
  const { user, role, isAdmin } = useAuth();
  const { t } = useLanguage();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setPasswordMessage("");
    setPasswordError("");
    setPasswordBusy(true);

    try {
      const result = await changePasswordWithReauth({
        user,
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (!result.ok) {
        setPasswordError(
          messageFromResult(result, t, "settings.password.fail")
        );
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage(t("settings.password.success"));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleDeleteAccount = async (event) => {
    event.preventDefault();
    setDeleteError("");
    setDeleteBusy(true);

    try {
      const result = await deleteCurrentAccount({
        user,
        currentPassword: deletePassword,
        confirmation: deleteConfirm,
        role,
      });

      if (!result.ok) {
        setDeleteError(messageFromResult(result, t, "settings.delete.fail"));
        return;
      }

      setDeletePassword("");
      setDeleteConfirm("");
      navigate("/login", { replace: true });
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <section style={{ marginTop: 28 }}>
      <h2 className="puju-section-title">{t("settings.security.title")}</h2>
      {isAdmin ? (
        <p style={{ color: "var(--puju-text-muted)", lineHeight: 1.7, marginBottom: 12 }}>
          {t("admin.mfaHint")}
        </p>
      ) : null}
      <p style={{ color: "var(--puju-text-muted)", lineHeight: 1.7, marginBottom: 20 }}>
        {t("settings.security.intro")}
      </p>

      <form onSubmit={handleChangePassword}>
        <h3 className="puju-section-title">{t("settings.password.title")}</h3>

        {passwordError ? (
          <p className="puju-error" role="alert" style={{ textAlign: "left" }}>
            {passwordError}
          </p>
        ) : null}

        {passwordMessage ? (
          <p className="puju-success" role="status" style={{ textAlign: "left" }}>
            {passwordMessage}
          </p>
        ) : null}

        <div className="puju-form-group">
          <label htmlFor="current-password">
            {t("settings.password.current")}
          </label>
          <input
            id="current-password"
            className="puju-input"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
        </div>

        <div className="puju-form-group">
          <label htmlFor="new-password">{t("settings.password.new")}</label>
          <input
            id="new-password"
            className="puju-input"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
        </div>

        <div className="puju-form-group">
          <label htmlFor="confirm-password">
            {t("settings.password.confirm")}
          </label>
          <input
            id="confirm-password"
            className="puju-input"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </div>

        <button
          type="submit"
          className="puju-btn puju-btn--primary"
          disabled={passwordBusy}
        >
          {passwordBusy
            ? t("settings.password.saving")
            : t("settings.password.submit")}
        </button>
      </form>

      <div className="puju-error" style={{ textAlign: "left", marginTop: 28 }}>
        <h3 className="puju-section-title">{t("settings.delete.title")}</h3>
        <p style={{ lineHeight: 1.7 }}>{t("settings.delete.warning")}</p>

        {!deleteOpen ? (
          <button
            type="button"
            className="puju-btn puju-btn--danger"
            onClick={() => {
              setDeleteOpen(true);
              setDeleteError("");
            }}
          >
            {t("settings.delete.open")}
          </button>
        ) : (
          <form onSubmit={handleDeleteAccount} style={{ marginTop: 16 }}>
            {deleteError ? (
              <p role="alert" style={{ fontWeight: 700 }}>
                {deleteError}
              </p>
            ) : null}

            <div className="puju-form-group">
              <label htmlFor="delete-confirm">
                {t("settings.delete.typeConfirm", {
                  word: DELETE_ACCOUNT_CONFIRMATION,
                })}
              </label>
              <input
                id="delete-confirm"
                className="puju-input"
                type="text"
                autoComplete="off"
                value={deleteConfirm}
                onChange={(event) => setDeleteConfirm(event.target.value)}
                required
              />
            </div>

            <div className="puju-form-group">
              <label htmlFor="delete-password">
                {t("settings.delete.password")}
              </label>
              <input
                id="delete-password"
                className="puju-input"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                required
              />
            </div>

            <div className="puju-btn-row">
              <button
                type="submit"
                className="puju-btn puju-btn--danger"
                disabled={deleteBusy}
              >
                {deleteBusy
                  ? t("settings.delete.deleting")
                  : t("settings.delete.confirm")}
              </button>
              <button
                type="button"
                className="puju-btn puju-btn--outline"
                disabled={deleteBusy}
                onClick={() => {
                  setDeleteOpen(false);
                  setDeleteConfirm("");
                  setDeletePassword("");
                  setDeleteError("");
                }}
              >
                {t("settings.delete.cancel")}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

export default AccountSecurity;
