import LocationSelects from "../../components/LocationSelects";
import { ADD_HOUSE_TYPE_OPTIONS } from "../../utils/addHouse";

function Field({
  label,
  name,
  type = "text",
  value,
  onChange,
  placeholder,
  invalid,
}) {
  return (
    <label className="puju-form-group puju-add-house-field">
      <span>{label}</span>
      <input
        className={`puju-input${invalid ? " is-invalid" : ""}`}
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
    </label>
  );
}

export default function AddHouseForm({
  t,
  formData,
  images,
  previewUrls = [],
  loading,
  formError,
  fieldErrors = {},
  onChange,
  onLocationChange,
  onImageChange,
  onSubmit,
  mapSlot,
}) {
  return (
    <div className="puju-add-house">
      <header className="puju-add-house-hero puju-card puju-card--3d">
        <p className="puju-add-house-kicker">PUJU</p>
        <h1>🏠 {t("houses.addTitle")}</h1>
        <p>{t("houses.addSubtitle")}</p>
      </header>

      <form className="puju-add-house-form" onSubmit={onSubmit}>
        <section className="puju-card puju-card--3d puju-add-house-section">
          <h2>🏠 {t("houses.sectionProperty")}</h2>
          <div className="puju-add-house-grid">
            <Field
              label={t("houses.title")}
              name="title"
              value={formData.title}
              onChange={onChange}
              placeholder={t("houses.title")}
              invalid={Boolean(fieldErrors.title)}
            />
            <label className="puju-form-group puju-add-house-field">
              <span>{t("houses.type")}</span>
              <select
                className={`puju-input${fieldErrors.type ? " is-invalid" : ""}`}
                name="type"
                value={formData.type}
                onChange={onChange}
              >
                <option value="">{t("houses.type")}</option>
                {ADD_HOUSE_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <Field
              label={t("houses.price")}
              name="price"
              type="number"
              value={formData.price}
              onChange={onChange}
              placeholder={t("houses.price")}
              invalid={Boolean(fieldErrors.price)}
            />
            <Field
              label={t("houses.rooms")}
              name="rooms"
              type="number"
              value={formData.rooms}
              onChange={onChange}
              placeholder={t("houses.rooms")}
              invalid={Boolean(fieldErrors.rooms)}
            />
            <Field
              label={t("houses.bathrooms")}
              name="bathrooms"
              type="number"
              value={formData.bathrooms}
              onChange={onChange}
              placeholder={t("houses.bathrooms")}
            />
            <label className="puju-form-group puju-add-house-field">
              <span>{t("houses.parking")}</span>
              <select
                className="puju-input"
                name="parking"
                value={formData.parking}
                onChange={onChange}
              >
                <option value="No">{t("common.no")}</option>
                <option value="Yes">{t("common.yes")}</option>
              </select>
            </label>
          </div>
        </section>

        <section className="puju-card puju-card--3d puju-add-house-section">
          <h2>📍 {t("houses.sectionLocation")}</h2>
          <div className="puju-add-house-grid">
            <Field
              label={t("houses.street")}
              name="street"
              value={formData.street}
              onChange={onChange}
              placeholder={t("houses.street")}
            />
            <Field
              label={t("houses.ward")}
              name="ward"
              value={formData.ward}
              onChange={onChange}
              placeholder={t("houses.ward")}
            />
            <LocationSelects
              labeled
              required
              region={formData.region}
              district={formData.district}
              onChange={
                onLocationChange ||
                (({ region, district }) => {
                  onChange({ target: { name: "region", value: region } });
                  onChange({ target: { name: "district", value: district } });
                })
              }
              regionLabel={t("houses.region")}
              districtLabel={t("houses.district")}
              selectRegionLabel={t("houses.selectRegion")}
              selectDistrictLabel={t("houses.selectDistrict")}
              regionClassName={`puju-input${fieldErrors.location ? " is-invalid" : ""}`}
              districtClassName={`puju-input${fieldErrors.location ? " is-invalid" : ""}`}
              fieldClassName="puju-form-group puju-add-house-field"
              regionId="add-house-region"
              districtId="add-house-district"
            />
          </div>
          <p className="puju-add-house-hint">{t("houses.mapHint")}</p>
          <div
            className={`puju-add-house-map${
              fieldErrors.map ? " is-invalid" : ""
            }`}
          >
            {mapSlot}
          </div>
          {formData.latitude ? (
            <p className="puju-add-house-success">
              ✅ {t("houses.locationPicked")}
            </p>
          ) : null}
          {fieldErrors.map ? (
            <p className="puju-field-error">{t(fieldErrors.map)}</p>
          ) : null}
        </section>

        <section className="puju-card puju-card--3d puju-add-house-section">
          <h2>📞 {t("houses.sectionContact")}</h2>
          <div className="puju-add-house-grid">
            <Field
              label={t("houses.phone")}
              name="phone"
              value={formData.phone}
              onChange={onChange}
              placeholder={t("houses.phone")}
              invalid={Boolean(fieldErrors.phone)}
            />
            <Field
              label={t("houses.whatsapp")}
              name="whatsapp"
              value={formData.whatsapp}
              onChange={onChange}
              placeholder={t("houses.whatsapp")}
            />
          </div>
        </section>

        <section className="puju-card puju-card--3d puju-add-house-section">
          <h2>📝 {t("houses.sectionDescription")}</h2>
          <label className="puju-form-group puju-add-house-field">
            <span>{t("houses.descriptionLabel")}</span>
            <textarea
              className="puju-input"
              name="description"
              rows="5"
              value={formData.description}
              onChange={onChange}
              placeholder={t("houses.description")}
            />
          </label>
          <label className="puju-form-group puju-add-house-field">
            <span>{t("houses.landmarks")}</span>
            <textarea
              className="puju-input"
              name="landmarks"
              rows="3"
              value={formData.landmarks}
              onChange={onChange}
              placeholder={t("houses.landmarks")}
            />
          </label>
        </section>

        <section className="puju-card puju-card--3d puju-add-house-section">
          <h2>📸 {t("houses.sectionPhotos")}</h2>
          <p className="puju-add-house-hint">{t("houses.photosHint")}</p>
          <p className="puju-add-house-hint">{t("houses.photosCloudinary")}</p>
          <label
            className={`puju-add-house-upload${
              fieldErrors.photos ? " is-invalid" : ""
            }`}
          >
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={onImageChange}
            />
            <strong>{t("houses.photosHint")}</strong>
          </label>
          {images.length > 0 ? (
            <p className="puju-add-house-hint">
              {t("houses.photosSelected", { count: images.length })}
            </p>
          ) : null}
          {previewUrls.length > 0 ? (
            <div className="puju-add-house-previews">
              {previewUrls.map((url, index) => (
                <img
                  key={`${url}-${index}`}
                  src={url}
                  alt=""
                />
              ))}
            </div>
          ) : null}
          {fieldErrors.photos ? (
            <p className="puju-field-error">{t(fieldErrors.photos)}</p>
          ) : null}
        </section>

        <section className="puju-card puju-card--3d puju-add-house-section puju-add-house-publish">
          <h2>🚀 {t("houses.sectionPublish")}</h2>
          {formError ? <p className="puju-field-error">{formError}</p> : null}
          <button
            type="submit"
            className="puju-btn puju-btn--primary puju-add-house-submit"
            disabled={loading}
          >
            {loading ? t("houses.publishing") : t("houses.publish")}
          </button>
        </section>
      </form>
    </div>
  );
}
