import {
  getAllDistrictNames,
  getDistrictsForRegion,
  getRegionNames,
  nextLocationAfterRegionChange,
} from "../data/tanzaniaLocations";

export default function LocationSelects({
  region = "",
  district = "",
  onChange,
  allowAll = false,
  required = false,
  requireRegion = required,
  requireDistrict = required,
  disabled = false,
  labeled = false,
  regionLabel,
  districtLabel,
  allRegionsLabel,
  allDistrictsLabel,
  selectRegionLabel,
  selectDistrictLabel,
  regionId = "location-region",
  districtId = "location-district",
  className = "",
  regionClassName = "",
  districtClassName = "",
  fieldClassName = "",
  allowDistrictWithoutRegion = false,
}) {
  const regions = getRegionNames();
  const districts = region
    ? getDistrictsForRegion(region)
    : allowDistrictWithoutRegion
      ? getAllDistrictNames()
      : [];
  const districtLocked = disabled || (!region && !allowDistrictWithoutRegion);
  const regionOptions =
    region && !regions.includes(region) ? [region, ...regions] : regions;
  const districtOptions =
    district && !districts.includes(district)
      ? [district, ...districts]
      : districts;

  const emit = (nextRegion, nextDistrict) => {
    onChange?.({ region: nextRegion, district: nextDistrict });
  };

  const regionSelect = (
    <select
      id={regionId}
      name="region"
      className={`${className} ${regionClassName}`.trim()}
      value={region}
      onChange={(event) => {
        const next = nextLocationAfterRegionChange(event.target.value);
        emit(next.region, next.district);
      }}
      disabled={disabled}
      required={requireRegion && !allowAll}
      aria-label={regionLabel}
    >
      <option value="">
        {allowAll ? allRegionsLabel : selectRegionLabel || regionLabel}
      </option>
      {regionOptions.map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </select>
  );

  const districtSelect = (
    <select
      id={districtId}
      name="district"
      className={`${className} ${districtClassName}`.trim()}
      value={district}
      onChange={(event) => emit(region, event.target.value)}
      disabled={districtLocked}
      required={requireDistrict && !allowAll}
      aria-label={districtLabel}
    >
      <option value="">
        {allowAll ? allDistrictsLabel : selectDistrictLabel || districtLabel}
      </option>
      {districtOptions.map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </select>
  );

  if (!labeled) {
    return (
      <>
        {regionSelect}
        {districtSelect}
      </>
    );
  }

  return (
    <>
      <label className={fieldClassName} htmlFor={regionId}>
        <span>{regionLabel}</span>
        {regionSelect}
      </label>
      <label className={fieldClassName} htmlFor={districtId}>
        <span>{districtLabel}</span>
        {districtSelect}
      </label>
    </>
  );
}
