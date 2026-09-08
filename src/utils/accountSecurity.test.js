import { describe, expect, it } from "vitest";
import {
  DELETE_ACCOUNT_CONFIRMATION,
  HOUSES_DELETE_ROLES,
  MIN_PASSWORD_LENGTH,
  OWNED_DATA_DELETE_QUERIES,
  canDeleteOwnedDocument,
  canDeleteOwnedHouses,
  validateDeleteConfirmation,
  validatePasswordChange,
} from "./accountSecurity.js";

describe("validatePasswordChange", () => {
  it("requires current, new, matching, and longer passwords", () => {
    expect(
      validatePasswordChange({
        currentPassword: "",
        newPassword: "secret1",
        confirmPassword: "secret1",
      }).reason
    ).toBe("missing_current");

    expect(
      validatePasswordChange({
        currentPassword: "oldpass",
        newPassword: "",
        confirmPassword: "",
      }).reason
    ).toBe("missing_new");

    expect(
      validatePasswordChange({
        currentPassword: "oldpass",
        newPassword: "secret12",
        confirmPassword: "secret21",
      }).reason
    ).toBe("mismatch");

    expect(
      validatePasswordChange({
        currentPassword: "secret12",
        newPassword: "secret12",
        confirmPassword: "secret12",
      }).reason
    ).toBe("same_as_current");

    expect(
      validatePasswordChange({
        currentPassword: "oldpass",
        newPassword: "secret12",
        confirmPassword: "secret12",
      })
    ).toEqual({ ok: true, reason: null });
  });

  it("requires at least 8 characters for new passwords", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(
      validatePasswordChange({
        currentPassword: "oldpass",
        newPassword: "secret1",
        confirmPassword: "secret1",
      }).reason
    ).toBe("too_short");
  });
});

describe("delete account confirmation and owned data", () => {
  it("requires the exact DELETE confirmation word", () => {
    expect(validateDeleteConfirmation("DELETE")).toBe(true);
    expect(validateDeleteConfirmation(" delete ")).toBe(false);
    expect(validateDeleteConfirmation("delete")).toBe(false);
    expect(DELETE_ACCOUNT_CONFIRMATION).toBe("DELETE");
  });

  it("only treats documents as owned when the uid field matches", () => {
    expect(
      canDeleteOwnedDocument({ userId: "u1" }, "userId", "u1")
    ).toBe(true);
    expect(
      canDeleteOwnedDocument({ userId: "other" }, "userId", "u1")
    ).toBe(false);
    expect(canDeleteOwnedDocument({ userId: "u1" }, "userId", "")).toBe(false);
  });

  it("does not delete houses for tenant profiles", () => {
    expect(canDeleteOwnedHouses("Mpangaji")).toBe(false);
    expect(canDeleteOwnedHouses("Mmiliki wa Nyumba")).toBe(true);
    expect(canDeleteOwnedHouses("Dalali")).toBe(true);
    expect(HOUSES_DELETE_ROLES).toEqual(["Mmiliki wa Nyumba", "Dalali"]);
  });

  it("only lists collections a user can own under current rules", () => {
    const collections = OWNED_DATA_DELETE_QUERIES.map((item) => item.collection);
    expect(collections).not.toContain("conversations");
    expect(collections).not.toContain("reports");
    expect(collections).not.toContain("advertisements");
    expect(collections).not.toContain("adminActivity");
    expect(collections).toContain("favorites");
    expect(collections).toContain("notifications");
  });
});
