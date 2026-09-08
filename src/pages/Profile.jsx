import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { logFirebaseError } from "../utils/firebaseError";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";

function Profile() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const docSnap = await getDoc(doc(db, "users", user.uid));

        if (docSnap.exists()) {
          setProfile(docSnap.data());
        } else {
          setProfile({
            fullName: user.displayName || t("profile.notSet"),
            email: user.email,
            phone: "",
            role: "Tenant",
          });
        }
      } catch (error) {
        logFirebaseError("Profile.load", error);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [user, t]);

  const handleLogout = async () => {
    try {
      await logout();
    } catch (error) {
      logFirebaseError("Profile.logout", error);
    }
  };

  if (!user) {
    return (
      <div className="puju-app-shell">
        <div className="puju-page puju-page--narrow">
          <Navbar />
          <div className="puju-empty">{t("profile.loginFirst")}</div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="puju-app-shell">
        <div className="puju-page puju-page--narrow">
          <Navbar />
          <p className="puju-loading">{t("profile.loading")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="puju-app-shell">
      <div className="puju-page puju-page--narrow">
        <Navbar />
        <h1 className="puju-page-title">👤 {t("profile.title")}</h1>
        <div className="puju-card puju-card--3d" style={{ textAlign: "left" }}>
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <img
              src={
                profile.photo ||
                "https://cdn-icons-png.flaticon.com/512/149/149071.png"
              }
              alt={`${profile.fullName || "User"} profile`}
              style={{
                width: 120,
                height: 120,
                borderRadius: "50%",
                objectFit: "cover",
                boxShadow: "0 12px 24px rgba(15,23,42,.18)",
              }}
            />
          </div>
          <p><strong>{t("profile.name")}:</strong> {profile.fullName}</p>
          <p><strong>{t("profile.email")}:</strong> {profile.email}</p>
          <p><strong>{t("profile.phone")}:</strong> {profile.phone || t("profile.notSet")}</p>
          <p><strong>{t("profile.role")}:</strong> {profile.role}</p>
          <div style={{ display: "grid", gap: 12, marginTop: 24 }}>
            <Link to="/edit-profile" className="puju-btn puju-btn--primary">
              ✏️ {t("profile.edit")}
            </Link>
            <Link to="/settings" className="puju-btn puju-btn--outline">
              ⚙️ {t("profile.settings")}
            </Link>
            <button
              type="button"
              className="puju-btn puju-btn--danger"
              onClick={handleLogout}
            >
              🚪 {t("profile.logout")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Profile;
