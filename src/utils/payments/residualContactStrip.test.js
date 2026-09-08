import { describe, expect, it } from "vitest";
import {
  buildResidualContactStripDryRun,
  buildResidualContactStripPatch,
  planHouseResidualContactStrip,
  planRequestResponseResidualContactStrip,
  presentResidualContactFields,
  RESIDUAL_CONTACT_STRIP_FIELDS,
} from "./residualContactStrip.js";
import { SENSITIVE_LISTING_CONTACT_FIELDS } from "./listingContacts.js";

describe("Phase 6H residual contact strip planner", () => {
  it("tracks the full sensitive alias set", () => {
    expect(RESIDUAL_CONTACT_STRIP_FIELDS).toEqual(SENSITIVE_LISTING_CONTACT_FIELDS);
    expect(presentResidualContactFields({ phone: "", ownerEmail: "a@b.c", title: "x" })).toEqual([
      "phone",
      "ownerEmail",
    ]);
  });

  it("noops clean houses and never touches listingContacts", () => {
    const plan = planHouseResidualContactStrip({
      houseId: "h1",
      house: { title: "Room", ownerId: "o1" },
      listingContact: { phone: "0712", whatsapp: "0712" },
      listingContactExists: true,
    });
    expect(plan).toMatchObject({
      action: "noop",
      reason: "already_clean",
      listingContactsTouched: false,
      fieldsToRemove: [],
    });
  });

  it("would strip residual fields when listingContacts already holds contact", () => {
    const plan = planHouseResidualContactStrip({
      houseId: "h1",
      house: {
        title: "Room",
        ownerId: "o1",
        phone: "0712000000",
        whatsapp: "0755000000",
        ownerEmail: "secret@example.com",
      },
      listingContact: { phone: "0712000000", whatsapp: "0755000000" },
      listingContactExists: true,
    });
    expect(plan.action).toBe("would_strip");
    expect(plan.fieldsToRemove).toEqual(["phone", "whatsapp", "ownerEmail"]);
    expect(plan.preservedKeys).toEqual(["title", "ownerId"]);
    expect(plan.listingContactsTouched).toBe(false);
  });

  it("blocks stripping non-empty primary contact when listingContacts is missing", () => {
    const plan = planHouseResidualContactStrip({
      houseId: "h1",
      house: { phone: "0712000000", title: "Room" },
      listingContact: null,
      listingContactExists: false,
    });
    expect(plan.action).toBe("blocked");
    expect(plan.reason).toBe("listing_contacts_missing_primary_still_on_house");
  });

  it("would strip empty phone/whatsapp keys without listingContacts", () => {
    const plan = planHouseResidualContactStrip({
      houseId: "h1",
      house: { title: "Room", phone: "", whatsapp: "" },
      listingContactExists: false,
    });
    expect(plan.action).toBe("would_strip");
    expect(plan.reason).toBe("empty_residual_contact_keys");
    expect(plan.fieldsToRemove).toEqual(["phone", "whatsapp"]);
  });

  it("can strip ownerEmail-only houses without listingContacts", () => {
    const plan = planHouseResidualContactStrip({
      houseId: "h1",
      house: { title: "Room", ownerEmail: "secret@example.com" },
      listingContactExists: false,
    });
    expect(plan.action).toBe("would_strip");
    expect(plan.fieldsToRemove).toEqual(["ownerEmail"]);
  });

  it("plans requestResponse strips without removing tenant profile fields", () => {
    const plan = planRequestResponseResidualContactStrip({
      responseId: "req_owner",
      response: {
        tenantId: "t1",
        ownerId: "o1",
        houseId: "h1",
        tenantEmail: "tenant@example.com",
        tenantPhone: "0712111111",
        housePhone: "0755000000",
        houseWhatsApp: "0755000000",
        ownerEmail: "owner@example.com",
        message: "Karibu",
      },
    });
    expect(plan.action).toBe("would_strip");
    expect(plan.fieldsToRemove).toEqual([
      "housePhone",
      "houseWhatsApp",
      "ownerEmail",
    ]);
    expect(plan.preservedKeys).toEqual([
      "tenantId",
      "ownerId",
      "houseId",
      "tenantEmail",
      "tenantPhone",
      "message",
    ]);
  });

  it("builds an idempotent dry-run summary", () => {
    const report = buildResidualContactStripDryRun({
      houses: [
        { id: "clean", title: "A" },
        {
          id: "strip",
          title: "B",
          phone: "0712000000",
          whatsapp: "0755000000",
        },
        { id: "blocked", title: "C", phone: "0712111111" },
        { id: "empty-keys", title: "D", phone: "", whatsapp: "" },
      ],
      listingContactsById: {
        strip: { phone: "0712000000", whatsapp: "0755000000" },
      },
      requestResponses: [
        { id: "r1", message: "ok" },
        { id: "r2", housePhone: "0712", phone: "0712" },
      ],
    });
    expect(report.mode).toBe("dry-run");
    expect(report.applied).toBe(false);
    expect(report.listingContactsDeleted).toBe(false);
    expect(report.houses.wouldStripCount).toBe(2);
    expect(report.houses.blockedCount).toBe(1);
    expect(report.houses.cleanCount).toBe(1);
    expect(report.requestResponses.wouldStripCount).toBe(1);
    expect(report.fieldsThatWouldBeRemovedCounts.phone).toBe(3);
  });

  it("builds delete patches only for approved residual fields", () => {
    const deleted = [];
    const patch = buildResidualContactStripPatch(
      ["phone", "title", "houseWhatsApp"],
      () => {
        const token = { delete: true, n: deleted.length };
        deleted.push(token);
        return token;
      }
    );
    expect(Object.keys(patch)).toEqual(["phone", "houseWhatsApp"]);
    expect(deleted).toHaveLength(2);
  });
});
