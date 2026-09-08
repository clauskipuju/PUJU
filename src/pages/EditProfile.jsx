import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getAuth } from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { logFirebaseError } from "../utils/firebaseError";
import { getProfileUploadPreset, uploadUnsignedImage } from "../utils/cloudinary";

function EditProfile() {
  const auth = getAuth();
  const user = auth.currentUser;
  const navigate = useNavigate();
  const { role } = useAuth();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    photo: "",
  });

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return;

      const docRef = doc(db, "users", user.uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        setFormData({
          fullName: docSnap.data().fullName || "",
          phone: docSnap.data().phone || "",
          photo: docSnap.data().photo || "",
        });
      }
    };

    fetchProfile();
  }, [user]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setLoading(true);

    try {
      const result = await uploadUnsignedImage(file, {
        preset: getProfileUploadPreset(),
      });

      setFormData((prev) => ({
        ...prev,
        photo: result.url,
      }));
    } catch (err) {
      logFirebaseError("EditProfile.uploadImage", err);
      alert(t("editProfile.uploadFail"));
    }

    setLoading(false);
  };

  const handleSave = async () => {
    if (!user) return;

    setLoading(true);

    try {
      await updateDoc(doc(db, "users", user.uid), {
        fullName: formData.fullName,
        phone: formData.phone,
        photo: formData.photo,
      });
      try {
        await updateDoc(doc(db, "userPublic", user.uid), {
          fullName: formData.fullName,
          photo: formData.photo,
        });
      } catch {
        await setDoc(doc(db, "userPublic", user.uid), {
          uid: user.uid,
          fullName: formData.fullName,
          role: role || "",
          photo: formData.photo,
        });
      }

      alert(t("editProfile.success"));

      if (role === "Mmiliki wa Nyumba") {
        navigate("/owner-dashboard");
      } else if (role === "Dalali") {
        navigate("/agent-dashboard");
      } else {
        navigate("/tenant-dashboard");
      }
    } catch (error) {
      logFirebaseError("EditProfile.save", error);
      alert(t("editProfile.fail"));
    }

    setLoading(false);
  };

  return (
    <div className="puju-app-shell">
    <div className="puju-page puju-page--narrow">
      <Navbar />

      <h1 className="puju-page-title">✏️ {t("editProfile.title")}</h1>

      <div className="puju-card puju-card--3d" style={{ textAlign: "left" }}>
        <div className="puju-form-group">
          <label htmlFor="fullName">{t("editProfile.fullName")}</label>
          <input
            id="fullName"
            type="text"
            name="fullName"
            className="puju-input"
            value={formData.fullName}
            onChange={handleChange}
          />
        </div>

        <div className="puju-form-group">
          <label htmlFor="phone">{t("editProfile.phone")}</label>
          <input
            id="phone"
            type="tel"
            name="phone"
            className="puju-input"
            value={formData.phone}
            onChange={handleChange}
          />
        </div>

        <div className="puju-form-group">
          <label htmlFor="photo">{t("editProfile.photo")}</label>
          <input
            id="photo"
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
          />
        </div>

        {formData.photo && (
          <img
            src={formData.photo}
            alt="Profile preview"
            style={{
              width: 120,
              height: 120,
              borderRadius: "50%",
              objectFit: "cover",
              display: "block",
              marginBottom: 20,
            }}
          />
        )}

        <button
          type="button"
          className="puju-btn puju-btn--primary"
          style={{ width: "100%" }}
          onClick={handleSave}
          disabled={loading}
        >
          {loading ? t("editProfile.saving") : `💾 ${t("editProfile.save")}`}
        </button>

        <Link
          to="/profile"
          className="puju-btn puju-btn--outline"
          style={{ width: "100%", marginTop: 12 }}
        >
          {t("editProfile.cancel")}
        </Link>
      </div>
    </div>
    </div>
  );
}

export default EditProfile;
