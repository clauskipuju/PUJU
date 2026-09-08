import { useEffect, useState } from "react";
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "../../firebase";
import LocationPicker from "../../components/LocationPicker";
import { uploadUnsignedImage } from "../../utils/cloudinary";
import { logFirebaseError } from "../../utils/firebaseError";
import { useLanguage } from "../../context/LanguageContext";
import {
  EMPTY_ADD_HOUSE_FORM,
  collectUploadedImageUrls,
  omitSensitiveContactFromPublicHouse,
  validateAddHouseForm,
} from "../../utils/addHouse";
import { ensureListingCoverage } from "../../utils/listingCoverage";
import { upsertListingContact } from "../../utils/payments/listingContacts";
import AddHouseForm from "./AddHouseForm";
import {
  buildHouseModerationFields,
  evaluateNewListingModeration,
  submissionMessageKey,
} from "../../utils/moderation/listingModeration";
import { MODERATION_STATUSES } from "../../utils/moderation/result";

export default function AddHouse() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [images, setImages] = useState([]);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formData, setFormData] = useState(EMPTY_ADD_HOUSE_FORM);

  useEffect(() => {
    const urls = images.map((image) => URL.createObjectURL(image));
    setPreviewUrls(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [images]);

  const handleChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleLocationChange = ({ region, district }) => {
    setFormData((prev) => ({
      ...prev,
      region,
      district,
    }));
  };

  const handleImageChange = (e) => {
    setImages([...e.target.files]);
    setFieldErrors((prev) => ({ ...prev, photos: "" }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const validation = validateAddHouseForm({
      hasUser: Boolean(auth.currentUser),
      imagesCount: images.length,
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
      setFormError(t(validation.messageKey));
      setFieldErrors(
        validation.field
          ? { [validation.field]: validation.messageKey }
          : {}
      );
      alert(t(validation.messageKey));
      return;
    }

    setFormError("");
    setFieldErrors({});
    setLoading(true);

    try {
      const { decision } = await evaluateNewListingModeration(formData, images);

      if (
        !decision.allowed ||
        decision.status === MODERATION_STATUSES.REJECTED
      ) {
        alert(t("houses.moderationRejected"));
        setFormError(t("houses.moderationRejected"));
        return;
      }

      const uploaded = await collectUploadedImageUrls(images, uploadUnsignedImage);
      if (!uploaded.ok || uploaded.imageUrls.length === 0) {
        alert(t("houses.uploadFail"));
        setFormError(t("houses.uploadFail"));
        return;
      }
      const imageUrls = uploaded.imageUrls;

      let ownerName = auth.currentUser.displayName || "";

      try {
        const ownerSnap = await getDoc(
          doc(db, "users", auth.currentUser.uid)
        );

        if (ownerSnap.exists()) {
          ownerName = ownerSnap.data().fullName || ownerName;
        }
      } catch (error) {
        logFirebaseError("AddHouse.ownerName", error);
      }

      const houseRef = await addDoc(
        collection(db, "houses"),
        omitSensitiveContactFromPublicHouse({
          ...formData,

          latitude: Number(formData.latitude),
          longitude: Number(formData.longitude),

          images: imageUrls,

          ownerId: auth.currentUser.uid,
          ownerName: ownerName || "Owner",

          createdAt: new Date(),

          status: "available",
          ...buildHouseModerationFields(decision),
        })
      );

      try {
        await upsertListingContact(
          db,
          { setDoc, doc, serverTimestamp },
          houseRef.id,
          { phone: formData.phone, whatsapp: formData.whatsapp }
        );
      } catch (error) {
        logFirebaseError("AddHouse.listingContact", error);
      }

      await ensureListingCoverage(db, {
        uid: auth.currentUser.uid,
        region: formData.region,
        houseId: houseRef.id,
        house: { moderationStatus: decision.status, region: formData.region },
      });

      alert(t(submissionMessageKey(decision)));

      setFormData(EMPTY_ADD_HOUSE_FORM);
      setImages([]);
    } catch (error) {
      logFirebaseError("owner.AddHouse.submit", error);
      alert(t("houses.publishFail"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AddHouseForm
      t={t}
      formData={formData}
      images={images}
      previewUrls={previewUrls}
      loading={loading}
      formError={formError}
      fieldErrors={fieldErrors}
      onChange={handleChange}
      onLocationChange={handleLocationChange}
      onImageChange={handleImageChange}
      onSubmit={handleSubmit}
      mapSlot={
        <LocationPicker
          onLocationSelect={({ latitude, longitude }) =>
            setFormData((prev) => ({
              ...prev,
              latitude,
              longitude,
            }))
          }
        />
      }
    />
  );
}
