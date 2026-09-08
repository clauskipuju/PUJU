import { describe, expect, it } from "vitest";
import {
  buildListingContactRecord,
  omitOwnerContactFromOffer,
  omitSensitiveContactFromListing,
} from "./listingContacts.js";
import {
  buildListingContactDryRunReport,
  buildPrivilegedContactAudit,
  canStripPublicHouseContact,
  classifyPrivilegedContactRow,
  maskContactValue,
  maskPrivilegedAuditForDisplay,
  planListingContactCopy,
  summarizeListingContactMigration,
  verifyListingContactCopy,
} from "./listingContactMigration.js";
import {
  PHASE_4C_ALLOWED_HOUSE_IDS,
  STRIP_LEGACY_HOUSE_FIELDS,
  approvedRowsForFrozenAllowList,
  buildVerifiedListingContactWrite,
  rawHouseData,
  snapshotNonContactHouseFields,
  verifyCompletedMigratedHouse,
  verifyCopyPreconditions,
  verifyCopiedListingContact,
  verifyFrozenAllowListAgainstAudit,
  verifyHouseStripped,
  verifyPreflightBatch,
  verifySkippedHouseUntouched,
} from "./listingContactVerifiedMigration.js";

describe("listing contact records", () => {
  it("stores only phone and whatsapp", () => {
    expect(
      buildListingContactRecord({
        phone: " 0712000000 ",
        whatsapp: "0755000000",
        extra: "no",
      })
    ).toEqual({
      phone: "0712000000",
      whatsapp: "0755000000",
    });
  });

  it("strips sensitive contact fields from public listing objects", () => {
    expect(
      omitSensitiveContactFromListing({
        id: "h1",
        title: "Room",
        phone: "0712000000",
        whatsapp: "0755000000",
        ownerPhone: "0712",
        ownerEmail: "secret@example.com",
        phoneNumber: "0712000000",
        contact: "0712000000",
      })
    ).toEqual({
      id: "h1",
      title: "Room",
    });
  });

  it("T. keeps unauthorized HouseOffers objects free of listing contact", () => {
    const offer = omitOwnerContactFromOffer({
      id: "offer-1",
      houseId: "house-b",
      houseTitle: "Room",
      ownerName: "Asha",
      housePhone: "0755000000",
      houseWhatsApp: "0755000000",
      ownerPhone: "0712000000",
      ownerEmail: "secret@example.com",
    });
    expect(offer.housePhone).toBeUndefined();
    expect(offer.houseWhatsApp).toBeUndefined();
    expect(offer.ownerPhone).toBeUndefined();
    expect(offer.ownerEmail).toBeUndefined();
    expect(JSON.stringify(offer)).not.toMatch(/0755|0712|secret@/i);
  });

  it("omits owner contact from new offer writes", () => {
    expect(
      omitOwnerContactFromOffer({
        houseId: "h1",
        ownerName: "Asha",
        ownerEmail: "asha@example.com",
        ownerPhone: "0712",
        ownerWhatsApp: "0712",
        housePhone: "0712",
        houseWhatsApp: "0712",
        message: "Karibu",
      })
    ).toEqual({
      houseId: "h1",
      ownerName: "Asha",
      message: "Karibu",
    });
  });
});

describe("listing contact migration planner", () => {
  it("copies existing house contact and refuses a strip without a verified copy", () => {
    const house = { id: "h1", phone: "0712000000", whatsapp: "0755000000" };
    const plan = planListingContactCopy(house);
    expect(plan.ok).toBe(true);
    expect(verifyListingContactCopy(house, plan.contact).ok).toBe(true);
    expect(canStripPublicHouseContact(house, { phone: "wrong" }).ok).toBe(false);
    expect(canStripPublicHouseContact(house, plan.contact).ok).toBe(true);
  });

  it("skips houses with no contact fields", () => {
    const summary = summarizeListingContactMigration([
      { id: "h1", title: "Room" },
      { id: "h2", phone: "0712" },
    ]);
    expect(summary.copyCandidates).toBe(1);
    expect(summary.skipped).toBe(1);
  });

  it("classifies copy, match, mismatch, missing, and do-not-migrate rows", () => {
    const report = buildListingContactDryRunReport(
      [
        { id: "copy-me", phone: "0712000000", whatsapp: "0755000000" },
        { id: "already", phone: "0712111111", whatsapp: "0755111111" },
        { id: "mismatch", phone: "0712222222", whatsapp: "0755222222" },
        { id: "empty" },
        { id: "contacts-only" },
        { id: "bad-phone", phone: "12", whatsapp: "" },
      ],
      {
        already: { phone: "0712111111", whatsapp: "0755111111" },
        mismatch: { phone: "0700000000", whatsapp: "0755222222" },
        "contacts-only": { phone: "0744000000", whatsapp: "0744000000" },
      }
    );

    expect(report.mode).toBe("dry-run");
    expect(report.stripPublicFields).toBe(false);
    expect(report.applied).toBe(false);
    expect(report.listingsContainingPhoneOrWhatsapp).toBe(4);
    expect(report.listingsMissingPhoneAndWhatsapp).toBe(2);
    expect(report.copyCandidateCount).toBe(2);
    expect(report.wouldCopy.map((row) => row.houseId)).toEqual(["copy-me", "bad-phone"]);
    expect(report.listingsAlreadyExactMatch).toBe(1);
    expect(report.mismatched).toEqual([
      {
        houseId: "mismatch",
        houseContact: { phone: "0712222222", whatsapp: "0755222222" },
        listingContact: { phone: "0700000000", whatsapp: "0755222222" },
        reason: "phone_mismatch",
      },
    ]);
    expect(report.doNotMigrate.map((row) => row.reason)).toEqual([
      "phone_mismatch",
      "no_contact_fields",
      "no_public_house_contact_listing_contacts_already_present",
    ]);
    expect(report.wouldStripLater.find((row) => row.houseId === "already").reason).toBe(
      "verified_copy_already_exists"
    );
    expect(report.duplicateOrSuspicious.invalidOrSuspiciousCopyCandidates).toEqual([
      {
        houseId: "bad-phone",
        contact: { phone: "12", whatsapp: "" },
        suspicion: ["invalid_phone"],
      },
    ]);
    expect(report.laterStripFields).toEqual(["houses.phone", "houses.whatsapp"]);
  });

  it("flags the same phone used on multiple listings as a duplicate", () => {
    const report = buildListingContactDryRunReport([
      { id: "a", phone: "0712000000", whatsapp: "0712000000" },
      { id: "b", phone: "0712000000", whatsapp: "0755000000" },
    ]);
    expect(report.duplicateOrSuspicious.duplicatePhone[0].houseIds).toEqual(["a", "b"]);
  });
});

describe("privileged contact audit classifier", () => {
  it("masks console contact values", () => {
    expect(maskContactValue("0671532865")).toBe("067***865");
  });

  it("classifies A-G without treating a shared number as fraud", () => {
    expect(
      classifyPrivilegedContactRow({
        house: { id: "a", ownerId: "owner-a", phone: "0712000000", whatsapp: "0755000000" },
        listingContact: null,
      }).category
    ).toBe("SAFE_TO_COPY");
    expect(
      classifyPrivilegedContactRow({
        house: { id: "b", ownerId: "owner-b", phone: "0712111111", whatsapp: "0755111111" },
        listingContact: { phone: "0712111111", whatsapp: "0755111111" },
      }).category
    ).toBe("ALREADY_MATCHED");
    expect(
      classifyPrivilegedContactRow({
        house: { id: "c", ownerId: "owner-c", phone: "0712222222", whatsapp: "0755222222" },
        listingContact: { phone: "0700000000", whatsapp: "0755222222" },
      }).category
    ).toBe("MISMATCH");
    expect(
      classifyPrivilegedContactRow({
        house: { id: "d", ownerId: "owner-d" },
        listingContact: { phone: "0744000000", whatsapp: "0744000000" },
      }).category
    ).toBe("MISSING_SOURCE");
    expect(
      classifyPrivilegedContactRow({
        house: { id: "e", ownerId: "owner-e", phone: "12" },
        listingContact: null,
      }).category
    ).toBe("INVALID_SUSPICIOUS");
    expect(
      classifyPrivilegedContactRow({
        house: { id: "f", ownerId: "owner-f" },
        listingContact: null,
      }).category
    ).toBe("NO_CONTACT");
    expect(
      classifyPrivilegedContactRow({
        house: { id: "g", ownerId: "owner-g", phone: "0712000000" },
        listingContact: { phone: "0712000000", whatsapp: "", ownerId: "other-owner" },
      }).category
    ).toBe("OWNERSHIP_MISMATCH");

    const audit = buildPrivilegedContactAudit({
      houses: [
        { id: "a", ownerId: "o1", phone: "0712000000", whatsapp: "0712000000", ownerEmail: "a@x.com" },
        { id: "b", ownerId: "o1", phone: "0712000000", whatsapp: "0755000000" },
      ],
      listingContactsById: {
        orphan: { phone: "0766000000", whatsapp: "0766000000" },
      },
    });
    expect(audit.counts.SAFE_TO_COPY).toBe(2);
    expect(audit.counts.orphanedListingContacts).toBe(1);
    expect(audit.duplicatePhone[0].reviewOnly).toBe(true);
    expect(audit.duplicatePhone[0].houseIds).toEqual(["a", "b"]);
    expect(maskPrivilegedAuditForDisplay(audit).categories.SAFE_TO_COPY[0].houseContact.phone).toBe(
      "071***000"
    );
    expect(audit.readOnly).toBe(true);
    expect(audit.applied).toBe(false);
  });
});

describe("verified listing contact migration guards", () => {
  const approved = {
    houseId: "4ggLy54kNFxxQojCMMmT",
    ownerId: "Pt5pohGUvdMuMhY5FJNCw24X1fx2",
    phone: "0671532865",
    whatsapp: "0671532873",
  };

  it("allows a copy only when the house still matches the approved audit", () => {
    expect(
      verifyCopyPreconditions({
        approved,
        house: {
          ownerId: approved.ownerId,
          phone: "0671532865",
          whatsapp: "0671532873",
        },
        listingContactExists: false,
      }).ok
    ).toBe(true);
    expect(
      verifyCopyPreconditions({
        approved,
        house: { ownerId: approved.ownerId, phone: "0671532865", whatsapp: "0671532873" },
        listingContactExists: true,
      }).reason
    ).toBe("listing_contacts_already_exists");
    expect(
      verifyCopyPreconditions({
        approved: { ...approved, houseId: "TfUbk4Ae2S50uG7cU1Ku" },
        house: { ownerId: "x", phone: "1", whatsapp: "1" },
      }).reason
    ).toBe("skipped_no_contact_house");
    expect(
      verifyCopyPreconditions({
        approved,
        house: { ownerId: approved.ownerId, phone: "000", whatsapp: "0671532873" },
      }).reason
    ).toBe("house_phone_changed");
    expect(buildVerifiedListingContactWrite(approved)).toEqual({
      phone: "0671532865",
      whatsapp: "0671532873",
    });
    expect(
      verifyCopiedListingContact({
        approved,
        listingContactId: approved.houseId,
        listingContact: buildVerifiedListingContactWrite(approved),
      }).ok
    ).toBe(true);
    expect(
      verifyHouseStripped({
        approved,
        house: { ownerId: approved.ownerId, title: "Room" },
        listingContactId: approved.houseId,
        listingContact: buildVerifiedListingContactWrite(approved),
        beforeNonContact: { ownerId: approved.ownerId, title: "Room" },
      }).ok
    ).toBe(true);
    expect(
      verifyHouseStripped({
        approved,
        house: { ownerId: approved.ownerId, title: "Room", phone: "0671532865" },
        listingContactId: approved.houseId,
        listingContact: buildVerifiedListingContactWrite(approved),
        beforeNonContact: { ownerId: approved.ownerId, title: "Room" },
      }).reason
    ).toBe("legacy_field_still_present:phone");
    expect(
      snapshotNonContactHouseFields({
        id: approved.houseId,
        ownerId: approved.ownerId,
        title: "Room",
        phone: "0671532865",
      })
    ).toEqual({
      ownerId: approved.ownerId,
      title: "Room",
    });
    expect(
      rawHouseData({
        exists: true,
        id: approved.houseId,
        data: () => ({ ownerId: approved.ownerId, title: "Room" }),
      })
    ).toEqual({
      ownerId: approved.ownerId,
      title: "Room",
    });
    expect(
      verifyHouseStripped({
        approved,
        house: { ownerId: approved.ownerId, title: "Room" },
        listingContactId: approved.houseId,
        listingContact: buildVerifiedListingContactWrite(approved),
        beforeNonContact: {
          id: approved.houseId,
          ownerId: approved.ownerId,
          title: "Room",
        },
      }).ok
    ).toBe(true);
    expect(
      verifyCompletedMigratedHouse({
        approved,
        house: { ownerId: approved.ownerId, title: "Room", ownerEmail: "keep@example.com" },
        listingContactId: approved.houseId,
        listingContact: buildVerifiedListingContactWrite(approved),
        expectOwnerEmail: true,
      }).ok
    ).toBe(true);
    expect(
      verifySkippedHouseUntouched({
        houseId: "TfUbk4Ae2S50uG7cU1Ku",
        house: { ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3" },
        listingContactExists: false,
      }).ok
    ).toBe(true);
    expect(
      verifySkippedHouseUntouched({
        houseId: "TfUbk4Ae2S50uG7cU1Ku",
        house: { ownerId: "jEFiiijZh9fYg8ajaMMmTURv9pF3" },
        listingContactExists: true,
      }).reason
    ).toBe("skipped_house_has_listing_contacts");
    expect(
      verifyPreflightBatch(
        Array.from({ length: 9 }, (_, i) => ({ ...approved, houseId: `h${i}` })),
        []
      ).ok
    ).toBe(false);
    expect(STRIP_LEGACY_HOUSE_FIELDS).toEqual([
      "phone",
      "whatsapp",
      "ownerPhone",
      "ownerWhatsApp",
      "housePhone",
      "houseWhatsApp",
    ]);
    expect(STRIP_LEGACY_HOUSE_FIELDS).not.toContain("ownerEmail");
    expect(PHASE_4C_ALLOWED_HOUSE_IDS).toHaveLength(10);
    expect(PHASE_4C_ALLOWED_HOUSE_IDS).not.toContain("TfUbk4Ae2S50uG7cU1Ku");
    const matchingAudit = {
      categories: {
        SAFE_TO_COPY: PHASE_4C_ALLOWED_HOUSE_IDS.map((houseId) => ({
          category: "SAFE_TO_COPY",
          houseId,
          houseOwnerId: "owner-a",
          houseContact: { phone: "0712000000", whatsapp: "0755000000" },
        })),
      },
    };
    expect(verifyFrozenAllowListAgainstAudit(matchingAudit).ok).toBe(true);
    expect(approvedRowsForFrozenAllowList(matchingAudit).approved.map((row) => row.houseId)).toEqual(
      [...PHASE_4C_ALLOWED_HOUSE_IDS]
    );
    expect(
      verifyFrozenAllowListAgainstAudit({
        categories: {
          SAFE_TO_COPY: matchingAudit.categories.SAFE_TO_COPY.slice(0, 9),
        },
      }).ok
    ).toBe(false);
  });
});
