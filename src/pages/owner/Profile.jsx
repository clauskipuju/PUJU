import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";

export default function Profile() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return;

      const docSnap = await getDoc(doc(db, "users", user.uid));

      if (docSnap.exists()) {
        setProfile(docSnap.data());
      } else {
        setProfile({
          fullName: user.displayName || t("profile.notSet"),
          email: user.email,
          phone: "",
          role: "Owner",
          photo: "",
        });
      }
    };

    fetchProfile();
  }, [user, t]);

  if (!user) {
    return <h2>{t("profile.loginFirst")}</h2>;
  }

  if (!profile) {
    return <h2>{t("profile.loading")}</h2>;
  }

  return (
    <div className="puju-card puju-card--3d" style={{ maxWidth: 700, margin: "0 auto" }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <img
          src={
            profile.photo ||
            "https://cdn-icons-png.flaticon.com/512/149/149071.png"
          }
          alt="Profile"
          style={{
            width: 120,
            height: 120,
            borderRadius: "50%",
            objectFit: "cover",
            boxShadow: "0 12px 24px rgba(15,23,42,.18)",
          }}
        />
      </div>

      <h2 style={{ textAlign: "center" }}>👤 {t("profile.title")}</h2>
      <p><strong>{t("profile.name")}:</strong> {profile.fullName}</p>
      <p><strong>{t("profile.email")}:</strong> {profile.email}</p>
      <p><strong>{t("profile.phone")}:</strong> {profile.phone || t("profile.notSet")}</p>
      <p><strong>{t("profile.role")}:</strong> {profile.role}</p>

      <button
        type="button"
        className="puju-btn puju-btn--primary"
        style={{ width: "100%", marginTop: 20 }}
        onClick={() => navigate("/edit-profile")}
      >
        ✏️ {t("profile.edit")}
      </button>

      <button
        type="button"
        className="puju-btn puju-btn--outline"
        style={{ width: "100%", marginTop: 10 }}
        onClick={() => navigate("/settings")}
      >
        ⚙️ {t("profile.settings")}
      </button>

      <button
        type="button"
        className="puju-btn puju-btn--danger"
        style={{ width: "100%", marginTop: 10 }}
        onClick={() => logout()}
      >
        🚪 {t("profile.logout")}
      </button>
    </div>
  );
}
