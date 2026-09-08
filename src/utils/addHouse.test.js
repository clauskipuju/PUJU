import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AddHouseForm from "../pages/owner/AddHouseForm.jsx";
import {
  EMPTY_ADD_HOUSE_FORM,
  collectUploadedImageUrls,
  omitOwnerEmailFromHouse,
  omitSensitiveContactFromPublicHouse,
  validateAddHouseForm,
  validateHouseLocation,
} from "./addHouse.js";

function t(key) {
  return key;
}

function validListingDetails(overrides = {}) {
  return {
    hasUser: true,
    imagesCount: 1,
    latitude: -6.1,
    longitude: 39.2,
    region: "Mbeya",
    district: "Mbeya City",
    title: "Quiet room in Mbeya",
    type: "Single Room",
    price: "150000",
    rooms: "1",
    phone: "0712345678",
    ...overrides,
  };
}

describe("validateAddHouseForm", () => {
  it("requires a signed-in user", () => {
    expect(
      validateAddHouseForm(validListingDetails({ hasUser: false }))
    ).toMatchObject({
      ok: false,
      reason: "loginFirst",
      messageKey: "houses.loginFirst",
    });
  });

  it("requires at least one photo", () => {
    expect(
      validateAddHouseForm(validListingDetails({ imagesCount: 0 }))
    ).toMatchObject({
      ok: false,
      reason: "needImage",
      messageKey: "houses.needImage",
      field: "photos",
    });
  });

  it("requires a map location", () => {
    expect(
      validateAddHouseForm(
        validListingDetails({
          latitude: "",
          longitude: "",
        })
      )
    ).toMatchObject({
      ok: false,
      reason: "needMap",
      messageKey: "houses.needMap",
      field: "map",
    });
  });

  it("requires a valid region and district", () => {
    expect(
      validateAddHouseForm(
        validListingDetails({
          region: "",
          district: "",
        })
      )
    ).toMatchObject({
      ok: false,
      reason: "invalidLocation",
      messageKey: "houses.needLocation",
      field: "location",
    });
    expect(
      validateAddHouseForm(
        validListingDetails({
          district: "Kinondoni",
        })
      )
    ).toMatchObject({ ok: false, reason: "invalidLocation" });
  });

  it("requires title, type, price, rooms, and phone", () => {
    expect(validateAddHouseForm(validListingDetails({ title: "ab" })).reason).toBe(
      "needTitle"
    );
    expect(validateAddHouseForm(validListingDetails({ type: "" })).reason).toBe(
      "needType"
    );
    expect(validateAddHouseForm(validListingDetails({ price: "0" })).reason).toBe(
      "needPrice"
    );
    expect(validateAddHouseForm(validListingDetails({ rooms: "" })).reason).toBe(
      "needRooms"
    );
    expect(validateAddHouseForm(validListingDetails({ phone: "12" })).reason).toBe(
      "needPhone"
    );
  });

  it("accepts the existing required fields", () => {
    expect(validateAddHouseForm(validListingDetails())).toMatchObject({ ok: true });
  });
});

describe("validateHouseLocation", () => {
  it("rejects invalid Add House and Edit House combinations", () => {
    expect(validateHouseLocation("Mbeya", "Kinondoni").ok).toBe(false);
    expect(validateHouseLocation("Dar es Salaam", "Mbeya City").ok).toBe(false);
    expect(validateHouseLocation("", "Mbeya City").ok).toBe(false);
    expect(validateHouseLocation("Mbeya", "Mbeya City").ok).toBe(true);
  });
});

describe("AddHouseForm", () => {
  it("renders the modern sectioned Chapisha Nyumba form", () => {
    const html = renderToStaticMarkup(
      createElement(AddHouseForm, {
        t,
        formData: EMPTY_ADD_HOUSE_FORM,
        images: [],
        previewUrls: [],
        loading: false,
        formError: "",
        fieldErrors: {},
        onChange: () => {},
        onImageChange: () => {},
        onSubmit: () => {},
        mapSlot: createElement("span", null, "map"),
      })
    );

    expect(html).toContain("houses.addTitle");
    expect(html).toContain("houses.addSubtitle");
    expect(html).toContain("houses.sectionProperty");
    expect(html).toContain("houses.sectionLocation");
    expect(html).toContain("houses.sectionContact");
    expect(html).toContain("houses.sectionDescription");
    expect(html).toContain("houses.sectionPhotos");
    expect(html).toContain("houses.sectionPublish");
    expect(html).toContain('name="title"');
    expect(html).toContain('name="type"');
    expect(html).toContain('name="price"');
    expect(html).toContain('name="rooms"');
    expect(html).toContain('name="bathrooms"');
    expect(html).toContain('name="parking"');
    expect(html).toContain('name="street"');
    expect(html).toContain('name="ward"');
    expect(html).toContain('name="district"');
    expect(html).toContain('name="region"');
    expect(html).toContain('name="phone"');
    expect(html).toContain('name="whatsapp"');
    expect(html).toContain('name="description"');
    expect(html).toContain('name="landmarks"');
    expect(html).toContain("houses.publish");
    expect(html).toContain("map");
  });
});

describe("omitOwnerEmailFromHouse", () => {
  it("strips ownerEmail from listing writes", () => {
    expect(
      omitOwnerEmailFromHouse({
        title: "Room",
        ownerId: "owner-a",
        ownerEmail: "secret@example.com",
        phone: "0712000000",
      })
    ).toEqual({
      title: "Room",
      ownerId: "owner-a",
      phone: "0712000000",
    });
  });
});

describe("omitSensitiveContactFromPublicHouse", () => {
  it("strips phone and WhatsApp from public listing writes", () => {
    expect(
      omitSensitiveContactFromPublicHouse({
        title: "Room",
        ownerId: "owner-a",
        ownerEmail: "secret@example.com",
        phone: "0712000000",
        whatsapp: "0755000000",
      })
    ).toEqual({
      title: "Room",
      ownerId: "owner-a",
    });
  });
});

describe("collectUploadedImageUrls", () => {
  it("fails closed when any upload returns no URL", async () => {
    const result = await collectUploadedImageUrls(
      [{ name: "a.jpg" }, { name: "b.jpg" }],
      async (file) => (file.name === "a.jpg" ? { url: "https://img/a.jpg" } : { url: "" })
    );
    expect(result).toEqual({ ok: false, reason: "uploadFail", imageUrls: [] });
  });

  it("returns every uploaded URL in order", async () => {
    const result = await collectUploadedImageUrls(
      [{ name: "a.jpg" }, { name: "b.jpg" }],
      async (file) => ({ url: `https://img/${file.name}` })
    );
    expect(result).toEqual({
      ok: true,
      reason: null,
      imageUrls: ["https://img/a.jpg", "https://img/b.jpg"],
    });
  });
});
