import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { uploadUnsignedImage } from "../../utils/cloudinary";
import { logFirebaseError } from "../../utils/firebaseError";
import LocationPicker from "../../components/LocationPicker";
import LocationSelects from "../../components/LocationSelects";
import {
  collectUploadedImageUrls,
  omitSensitiveContactFromPublicHouse,
  validateAddHouseForm,
} from "../../utils/addHouse";
import { ensureListingCoverage } from "../../utils/listingCoverage";
import {
  publicHouseContactDeletePatch,
  upsertListingContact,
} from "../../utils/payments/listingContacts";
import {
  buildHouseModerationFields,
  evaluateNewListingModeration,
  listingContentChanged,
  submissionMessageKey,
} from "../../utils/moderation/listingModeration";
import { MODERATION_STATUSES } from "../../utils/moderation/result";

export default function EditHouse() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [existingImages, setExistingImages] = useState([]);
  const [newImages, setNewImages] = useState([]);
  const [originalListing, setOriginalListing] = useState(null);

  const [formData, setFormData] = useState({
    title: "",
    type: "",
    price: "",
    rooms: "",
    bathrooms: "",
    parking: "No",
    street: "",
    ward: "",
    district: "",
    region: "",
    phone: "",
    whatsapp: "",
    description: "",
    latitude: "",
    longitude: "",
  });

  useEffect(() => {
    const fetchHouse = async () => {
      const docRef = doc(db, "houses", id);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        setLoadError("houses.notFound");
        return;
      }

      const data = docSnap.data();
      if (auth.currentUser?.uid && data.ownerId !== auth.currentUser.uid) {
        setLoadError("houses.notOwner");
        return;
      }

      let phone = data.phone || "";
      let whatsapp = data.whatsapp || "";
      try {
        const contactSnap = await getDoc(doc(db, "listingContacts", id));
        if (contactSnap.exists()) {
          phone = contactSnap.data()?.phone || phone;
          whatsapp = contactSnap.data()?.whatsapp || whatsapp;
        }
      } catch (error) {
        logFirebaseError("EditHouse.listingContactRead", error);
      }

      setFormData({
        title: data.title || "",
        type: data.type || "",
        price: data.price ?? "",
        rooms: data.rooms ?? "",
        bathrooms: data.bathrooms ?? "",
        parking: data.parking || "No",
        street: data.street || "",
        ward: data.ward || "",
        district: data.district || "",
        region: data.region || "",
        phone,
        whatsapp,
        description: data.description || "",
        latitude: data.latitude ?? "",
        longitude: data.longitude ?? "",
      });

      setExistingImages(data.images || []);
      setOriginalListing(data);
    };

    fetchHouse();
  }, [id]);

  const handleChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const updateHouse = async (e) => {
    e.preventDefault();

    if (!auth.currentUser) {
      alert(t("houses.loginFirst"));
      return;
    }

    const validation = validateAddHouseForm({
      hasUser: Boolean(auth.currentUser),
      imagesCount: existingImages.length + newImages.length,
      latitude: formData.latitude,
      longitude: formData.longitude,
      region: formData.region,
      district: formData.district,
      title: formData.title,
      type: formData.type,
      price: formData.price,
      rooms: formData.rooms,
      phone: formData.phone,
    });
    if (!validation.ok) {
      alert(t(validation.messageKey));
      return;
    }

    setLoading(true);

    try {
      const uploaded = await collectUploadedImageUrls(
        newImages,
        uploadUnsignedImage
      );
      if (!uploaded.ok) {
        alert(t("houses.uploadFail"));
        return;
      }

      const nextImages = [...existingImages, ...uploaded.imageUrls];
      if (nextImages.length === 0) {
        alert(t("houses.needImage"));
        return;
      }

      const nextListing = {
        ...(originalListing || {}),
        ...formData,
        images: nextImages,
      };
      const contentChanged = listingContentChanged(
        originalListing || {},
        nextListing
      );

      const updates = {
        ...omitSensitiveContactFromPublicHouse({
          title: formData.title,
          type: formData.type,
          price: Number(formData.price),
          rooms: formData.rooms,
          bathrooms: formData.bathrooms,
          parking: formData.parking,
          street: formData.street,
          ward: formData.ward,
          district: formData.district,
          region: formData.region,
          description: formData.description,
          latitude: Number(formData.latitude),
          longitude: Number(formData.longitude),
          images: nextImages,
        }),
        ...publicHouseContactDeletePatch(deleteField),
      };

      let successKey = "houses.editOk";

      if (contentChanged) {
        const { decision } = await evaluateNewListingModeration(nextListing);

        if (
          !decision.allowed ||
          decision.status === MODERATION_STATUSES.REJECTED
        ) {
          alert(t("houses.moderationRejected"));
          return;
        }

        Object.assign(updates, buildHouseModerationFields(decision));
        successKey = submissionMessageKey(decision);
      }

      await updateDoc(doc(db, "houses", id), updates);
      try {
        await upsertListingContact(
          db,
          { setDoc, doc, serverTimestamp },
          id,
          { phone: formData.phone, whatsapp: formData.whatsapp }
        );
      } catch (error) {
        logFirebaseError("EditHouse.listingContact", error);
      }
      await ensureListingCoverage(db, {
        uid: auth.currentUser.uid,
        region: formData.region,
        houseId: id,
        house: {
          region: formData.region,
          moderationStatus:
            updates.moderationStatus || originalListing?.moderationStatus,
        },
      });
      alert(t(successKey));

      if (role === "Dalali") {
        navigate("/agent-dashboard");
      } else {
        navigate("/owner-dashboard");
      }
    } catch (error) {
      logFirebaseError("owner.EditHouse.save", error);
      alert(t("houses.publishFail"));
    } finally {
      setLoading(false);
    }
  };

  if (loadError) {
    return (
      <div className="puju-card puju-card--3d" style={{ maxWidth: 900, margin: "auto" }}>
        <p>{t(loadError)}</p>
      </div>
    );
  }

  return (
    <div className="puju-card puju-card--3d" style={{ maxWidth: 900, margin: "auto" }}>
      <h2>✏️ {t("houses.editTitle")}</h2>

      <form onSubmit={updateHouse} className="puju-dashboard-form">
        <input
          type="text"
          name="title"
          placeholder={t("houses.title")}
          value={formData.title}
          onChange={handleChange}
        />

        <br /><br />

        <select
          name="type"
          value={formData.type}
          onChange={handleChange}
        >
          <option value="">{t("houses.type")}</option>
          <option>Single Room</option>
          <option>Self Contained</option>
          <option>Apartment</option>
          <option>Business Premises</option>
        </select>

        <br /><br />

        <LocationSelects
          labeled
          required
          region={formData.region}
          district={formData.district}
          onChange={({ region, district }) => {
            setFormData((prev) => ({ ...prev, region, district }));
          }}
          regionLabel={t("houses.region")}
          districtLabel={t("houses.district")}
          selectRegionLabel={t("houses.selectRegion")}
          selectDistrictLabel={t("houses.selectDistrict")}
          fieldClassName="puju-form-group"
          regionId="edit-house-region"
          districtId="edit-house-district"
        />

        <br /><br />

        <input
          type="text"
          name="street"
          placeholder={t("houses.street")}
          value={formData.street}
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="text"
          name="ward"
          placeholder={t("houses.ward")}
          value={formData.ward}
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="number"
          name="price"
          placeholder={t("houses.price")}
          value={formData.price}
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="number"
          name="rooms"
          placeholder={t("houses.rooms")}
          value={formData.rooms}
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="number"
          name="bathrooms"
          placeholder={t("houses.bathrooms")}
          value={formData.bathrooms}
          onChange={handleChange}
        />

        <br /><br />

        <select
          name="parking"
          value={formData.parking}
          onChange={handleChange}
        >
          <option>No</option>
          <option>Yes</option>
        </select>

        <br /><br />

        <input
          type="text"
          name="phone"
          placeholder={t("houses.phone")}
          value={formData.phone}
          onChange={handleChange}
        />

        <br /><br />

        <input
          type="text"
          name="whatsapp"
          placeholder="WhatsApp"
          value={formData.whatsapp}
          onChange={handleChange}
        />

        <br /><br />

        <textarea
          name="description"
          placeholder={t("houses.description")}
          rows="5"
          value={formData.description}
          onChange={handleChange}
        />

        <br /><br />

        {existingImages.length > 0 && (
          <>
            <p style={{ fontWeight: "bold" }}>
              {t("houses.existingPhotos")} ({existingImages.length})
            </p>
            <div
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
                marginBottom: "15px",
              }}
            >
              {existingImages.map((image, index) => (
                <div key={`${image}-${index}`} style={{ textAlign: "center" }}>
                  <img
                    src={image}
                    alt={`House ${index + 1}`}
                    style={{
                      width: "100px",
                      height: "70px",
                      objectFit: "cover",
                      borderRadius: "6px",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setExistingImages((prev) =>
                        prev.filter((_, itemIndex) => itemIndex !== index)
                      )
                    }
                    style={{ display: "block", margin: "6px auto 0" }}
                  >
                    {t("houses.removePhoto")}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        <label>
          {t("houses.addPhotos")}
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => setNewImages([...event.target.files])}
          />
        </label>
        {newImages.length > 0 ? (
          <p>{t("houses.newPhotosCount", { count: newImages.length })}</p>
        ) : null}

        <h3>📍 {t("houses.mapHint")}</h3>

        <LocationPicker
          latitude={formData.latitude}
          longitude={formData.longitude}
          onLocationSelect={({ latitude, longitude }) =>
            setFormData((prev) => ({
              ...prev,
              latitude,
              longitude,
            }))
          }
        />

        <br />

        {formData.latitude && (
          <p style={{ color: "green", fontWeight: "bold" }}>
            ✅ {t("houses.locationPicked")}
          </p>
        )}

        <br />

        <button
          type="submit"
          disabled={loading}
          style={{
            padding: "15px 35px",
            background: "#1976d2",
            color: "white",
            border: "none",
            borderRadius: "8px",
            cursor: loading ? "not-allowed" : "pointer",
            fontSize: "16px",
          }}
        >
          {loading ? t("houses.saving") : `💾 ${t("houses.save")}`}
        </button>
      </form>
    </div>
  );
}
