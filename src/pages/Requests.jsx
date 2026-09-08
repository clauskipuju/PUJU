import { useState } from "react";
import { getAuth } from "firebase/auth";

import {
  addDoc,
  collection,
  serverTimestamp,
  doc,
  getDoc,
} from "firebase/firestore";

import { useNavigate } from "react-router-dom";

import { db } from "../firebase";
import { useLanguage } from "../context/LanguageContext";
import Navbar from "../components/Navbar";
import LocationSelects from "../components/LocationSelects";
import { isValidDistrict, isValidRegion } from "../data/tanzaniaLocations";
import { omitTenantContactFromRequest } from "../utils/requestInbox";
import { createSelfNotification } from "../utils/notifications";
import { logFirebaseError } from "../utils/firebaseError";
import "../styles/Requests.css";

function RequestIcon({ name }) {
  const icons = {
    home: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </svg>
    ),
    pin: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
        <circle cx="12" cy="10" r="2.2" />
      </svg>
    ),
    wallet: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="3" y="6" width="18" height="13" rx="2" />
        <path d="M3 10h18" />
        <circle cx="16.5" cy="14.5" r="1" fill="currentColor" />
      </svg>
    ),
    note: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M7 4h8l5 5v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
        <path d="M15 4v5h5M8 13h8M8 17h6" />
      </svg>
    ),
  };

  return <span className="puju-request-section-icon">{icons[name]}</span>;
}

function Requests() {
  const auth = getAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    propertyType: "",
    region: "",
    district: "",
    ward: "",
    street: "",
    minPrice: "",
    maxPrice: "",
    rooms: "",
    bathrooms: "",
    moveInDate: "",
    requirements: "",
  });

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;

    if (!user) {
      alert("Tafadhali login kwanza.");
      navigate("/login");
      return;
    }

    if (!formData.propertyType) {
      alert("Tafadhali chagua aina ya nyumba.");
      return;
    }

    if (!isValidRegion(formData.region)) {
      alert(t("requests.selectRegion"));
      return;
    }

    if (formData.district && !isValidDistrict(formData.region, formData.district)) {
      alert(t("requests.selectDistrict"));
      return;
    }

    if (!formData.minPrice && !formData.maxPrice) {
      alert("Tafadhali weka angalau bajeti moja.");
      return;
    }

    try {
      setLoading(true);

      const tenantProfileSnap = await getDoc(
        doc(db, "users", user.uid)
      );

      const tenantProfile = tenantProfileSnap.exists()
        ? tenantProfileSnap.data()
        : {};

      const tenantName =
        tenantProfile.fullName ||
        user.displayName ||
        "Tenant";

      const tenantPhone =
        tenantProfile.phone ||
        tenantProfile.phoneNumber ||
        user.phoneNumber ||
        "";

      const tenantEmail =
        tenantProfile.email ||
        user.email ||
        "";

      await addDoc(
        collection(db, "requests"),
        omitTenantContactFromRequest({
          tenantId: user.uid,
          tenantName: tenantName,
          tenantEmail: tenantEmail,
          tenantPhone: tenantPhone,
          propertyType: formData.propertyType,
          region: formData.region,
          district: formData.district,
          ward: formData.ward,
          street: formData.street,
          minPrice: formData.minPrice ? Number(formData.minPrice) : null,
          maxPrice: formData.maxPrice ? Number(formData.maxPrice) : null,
          rooms: formData.rooms,
          bathrooms: formData.bathrooms,
          moveInDate: formData.moveInDate,
          requirements: formData.requirements,
          status: "Pending",
          createdAt: serverTimestamp(),
        })
      );

      await createSelfNotification({
        userId: user.uid,
        title: "Request Imewasilishwa",
        message:
          "Request yako imewasilishwa kwa mafanikio. Subiri offers kutoka kwa owners na agents.",
        type: "success",
      });

      alert("✅ Request yako imetumwa kwa mafanikio.");
      navigate("/my-requests");
    } catch (error) {
      logFirebaseError("Requests.submit", error);
      alert("❌ Imeshindikana kutuma request. Tafadhali jaribu tena.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="puju-app-shell puju-request-page">
      <Navbar />

      <div className="puju-request-wrap">
        <header className="puju-request-hero">
          <p className="puju-request-kicker">{t("requests.kicker")}</p>
          <h1 className="puju-page-title">{t("requests.title")}</h1>
          <p className="puju-request-lead">{t("requests.subtitle")}</p>
        </header>

        <form className="puju-request-form" onSubmit={handleSubmit}>
          <section className="puju-request-section">
            <div className="puju-request-section-head">
              <RequestIcon name="home" />
              <div className="puju-request-section-copy">
                <h2>{t("requests.propertySection")}</h2>
                <p>{t("requests.propertyHint")}</p>
              </div>
            </div>

            <div className="puju-request-grid">
              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="propertyType">
                  {t("requests.propertyTypeRequired")}
                </label>
                <select
                  id="propertyType"
                  className="puju-request-select"
                  name="propertyType"
                  value={formData.propertyType}
                  onChange={handleChange}
                >
                  <option value="">{t("requests.chooseType")}</option>
                  <option value="Single Room">Single Room</option>
                  <option value="Self Contained">Self Contained</option>
                  <option value="Apartment">Apartment</option>
                  <option value="House">House</option>
                  <option value="Hostel">Hostel</option>
                  <option value="Shop">Shop</option>
                  <option value="Office">Office</option>
                </select>
              </div>

              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="rooms">
                  {t("requests.rooms")}
                </label>
                <select
                  id="rooms"
                  className="puju-request-select"
                  name="rooms"
                  value={formData.rooms}
                  onChange={handleChange}
                >
                  <option value="">{t("requests.any")}</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                  <option value="5+">5+</option>
                </select>
              </div>
            </div>
          </section>

          <section className="puju-request-section">
            <div className="puju-request-section-head">
              <RequestIcon name="pin" />
              <div className="puju-request-section-copy">
                <h2>{t("requests.locationSection")}</h2>
                <p>{t("requests.locationHint")}</p>
              </div>
            </div>

            <div className="puju-request-grid">
              <LocationSelects
                labeled
                requireRegion
                region={formData.region}
                district={formData.district}
                onChange={({ region, district }) => {
                  setFormData((prev) => ({ ...prev, region, district }));
                }}
                regionLabel={t("requests.region")}
                districtLabel={t("requests.district")}
                selectRegionLabel={t("requests.selectRegion")}
                selectDistrictLabel={t("requests.selectDistrict")}
                regionClassName="puju-request-select"
                districtClassName="puju-request-select"
                fieldClassName="puju-request-field"
                regionId="region"
                districtId="district"
              />

              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="ward">
                  {t("requests.ward")}
                </label>
                <input
                  id="ward"
                  className="puju-request-input"
                  type="text"
                  name="ward"
                  placeholder={t("requests.wardPlaceholder")}
                  value={formData.ward}
                  onChange={handleChange}
                />
              </div>

              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="street">
                  {t("requests.street")}
                </label>
                <input
                  id="street"
                  className="puju-request-input"
                  type="text"
                  name="street"
                  placeholder={t("requests.streetPlaceholder")}
                  value={formData.street}
                  onChange={handleChange}
                />
              </div>
            </div>
          </section>

          <section className="puju-request-section">
            <div className="puju-request-section-head">
              <RequestIcon name="wallet" />
              <div className="puju-request-section-copy">
                <h2>{t("requests.budgetSection")}</h2>
                <p>{t("requests.budgetHint")}</p>
              </div>
            </div>

            <div className="puju-request-grid">
              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="minPrice">
                  {t("requests.minPrice")}
                </label>
                <input
                  id="minPrice"
                  className="puju-request-input"
                  type="number"
                  name="minPrice"
                  placeholder={t("requests.minPlaceholder")}
                  value={formData.minPrice}
                  onChange={handleChange}
                />
              </div>

              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="maxPrice">
                  {t("requests.maxPrice")}
                </label>
                <input
                  id="maxPrice"
                  className="puju-request-input"
                  type="number"
                  name="maxPrice"
                  placeholder={t("requests.maxPlaceholder")}
                  value={formData.maxPrice}
                  onChange={handleChange}
                />
              </div>

              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="bathrooms">
                  {t("requests.bathrooms")}
                </label>
                <select
                  id="bathrooms"
                  className="puju-request-select"
                  name="bathrooms"
                  value={formData.bathrooms}
                  onChange={handleChange}
                >
                  <option value="">{t("requests.any")}</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4+">4+</option>
                </select>
              </div>

              <div className="puju-request-field">
                <label className="puju-request-label" htmlFor="moveInDate">
                  {t("requests.moveIn")}
                </label>
                <input
                  id="moveInDate"
                  className="puju-request-input"
                  type="date"
                  name="moveInDate"
                  value={formData.moveInDate}
                  onChange={handleChange}
                />
              </div>
            </div>
          </section>

          <section className="puju-request-section">
            <div className="puju-request-section-head">
              <RequestIcon name="note" />
              <div className="puju-request-section-copy">
                <h2>{t("requests.notesSection")}</h2>
              </div>
            </div>

            <div className="puju-request-field puju-request-field--full">
              <label className="puju-request-label" htmlFor="requirements">
                {t("requests.notesLabel")}
              </label>
              <textarea
                id="requirements"
                className="puju-request-textarea"
                name="requirements"
                placeholder={t("requests.notesPlaceholder")}
                value={formData.requirements}
                onChange={handleChange}
              />
            </div>
          </section>

          <div className="puju-request-actions">
            <button
              type="button"
              className="puju-btn puju-btn--outline"
              onClick={() => navigate("/my-requests")}
            >
              {t("requests.cancel")}
            </button>
            <button
              type="submit"
              className="puju-btn puju-btn--primary"
              disabled={loading}
            >
              {loading ? t("requests.sending") : t("requests.submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default Requests;
