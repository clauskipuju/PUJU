import { isValidLocation } from "../data/tanzaniaLocations.js";
import { omitSensitiveContactFromListing } from "./payments/listingContacts.js";
import { isSafeTelHref } from "./phone.js";

export const EMPTY_ADD_HOUSE_FORM = {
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
  landmarks: "",
  latitude: "",
  longitude: "",
};

export const ADD_HOUSE_TYPE_OPTIONS = [
  "Single Room",
  "Self Contained",
  "Apartment",
  "Business Premises",
];

export function validateHouseLocation(region, district) {
  if (!isValidLocation(region, district)) {
    return {
      ok: false,
      reason: "invalidLocation",
      messageKey: "houses.needLocation",
      field: "location",
    };
  }

  return {
    ok: true,
    reason: null,
    messageKey: null,
    field: null,
  };
}

export function isValidListingPrice(value) {
  const price = Number(value);
  return Number.isFinite(price) && price > 0;
}

export function isValidListingType(value) {
  return ADD_HOUSE_TYPE_OPTIONS.includes(String(value || "").trim());
}

/**
 * Add House requires a signed-in user, listing details, at least one photo,
 * a valid Region → District pair, and a map pin.
 */
export function validateAddHouseForm({
  hasUser,
  imagesCount,
  latitude,
  longitude,
  region = "",
  district = "",
  title = "",
  type = "",
  price = "",
  rooms = "",
  phone = "",
} = {}) {
  if (!hasUser) {
    return {
      ok: false,
      reason: "loginFirst",
      messageKey: "houses.loginFirst",
      field: null,
    };
  }

  if (String(title || "").trim().length < 3) {
    return {
      ok: false,
      reason: "needTitle",
      messageKey: "houses.needTitle",
      field: "title",
    };
  }

  if (!isValidListingType(type)) {
    return {
      ok: false,
      reason: "needType",
      messageKey: "houses.needType",
      field: "type",
    };
  }

  if (!isValidListingPrice(price)) {
    return {
      ok: false,
      reason: "needPrice",
      messageKey: "houses.needPrice",
      field: "price",
    };
  }

  const roomsValue = Number(rooms);
  if (
    String(rooms ?? "").trim() === "" ||
    !Number.isFinite(roomsValue) ||
    roomsValue < 0
  ) {
    return {
      ok: false,
      reason: "needRooms",
      messageKey: "houses.needRooms",
      field: "rooms",
    };
  }

  if (!isSafeTelHref(phone)) {
    return {
      ok: false,
      reason: "needPhone",
      messageKey: "houses.needPhone",
      field: "phone",
    };
  }

  if (!imagesCount) {
    return {
      ok: false,
      reason: "needImage",
      messageKey: "houses.needImage",
      field: "photos",
    };
  }

  const location = validateHouseLocation(region, district);
  if (!location.ok) {
    return location;
  }

  if (!latitude || !longitude) {
    return {
      ok: false,
      reason: "needMap",
      messageKey: "houses.needMap",
      field: "map",
    };
  }

  return {
    ok: true,
    reason: null,
    messageKey: null,
    field: null,
  };
}

export async function collectUploadedImageUrls(files, uploadImpl) {
  const imageFiles = Array.isArray(files) ? files.filter(Boolean) : [];
  const imageUrls = [];

  for (const image of imageFiles) {
    const uploaded = await uploadImpl(image);
    const url = String(uploaded?.url || "").trim();
    if (!url) {
      return { ok: false, reason: "uploadFail", imageUrls: [] };
    }
    imageUrls.push(url);
  }

  if (imageFiles.length > 0 && imageUrls.length !== imageFiles.length) {
    return { ok: false, reason: "uploadFail", imageUrls: [] };
  }

  return { ok: true, reason: null, imageUrls };
}

export function omitOwnerEmailFromHouse(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return data;
  }

  const rest = { ...data };
  delete rest.ownerEmail;
  return rest;
}

export function omitSensitiveContactFromPublicHouse(data) {
  return omitOwnerEmailFromHouse(omitSensitiveContactFromListing(data));
}
