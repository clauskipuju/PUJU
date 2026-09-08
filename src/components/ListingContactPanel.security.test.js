import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("ListingContactPanel locked UI", () => {
  const source = readFileSync(resolve("src/components/ListingContactPanel.jsx"), "utf8");

  it("clears contact from React state when locked", () => {
    expect(source).toContain("contact: data.locked");
    expect(source).toContain("? null");
    expect(source).toContain("locked: Boolean(data.locked)");
  });

  it("does not embed tel or WhatsApp links in the locked branch", () => {
    const lockedBranch = source.slice(
      source.indexOf("if (state.locked)"),
      source.indexOf("const phone = state.contact")
    );
    expect(lockedBranch).toContain("pay.unlockContact");
    expect(lockedBranch).toContain("disabled");
    expect(lockedBranch).not.toMatch(/tel:/);
    expect(lockedBranch).not.toMatch(/wa\.me/);
    expect(lockedBranch).not.toMatch(/fallbackPhone|fallbackWhatsapp/);
    expect(lockedBranch).not.toMatch(/state\.contact/);
  });

  it("only uses owner fallbacks after the server reveal path", () => {
    expect(source).toContain("resolveListingContactForDisplay");
    expect(source).toContain("isListingOwner");
    expect(source).toContain("fallbackContact: isListingOwner");
  });
});
