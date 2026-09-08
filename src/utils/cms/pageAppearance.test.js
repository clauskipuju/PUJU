import { describe, expect, it } from "vitest";
import { canWriteCms } from "./homeCms.js";
import {
  PAGE_APPEARANCE_IDS,
  appearanceBackgroundStyle,
  buildPageAppearanceWrite,
  canWritePageAppearance,
  optimizedDisplayImageUrl,
  resetPageAppearanceWrite,
  resolvePageAppearance,
  sanitizePageAppearance,
  validateAppearanceImageFile,
  validatePageAppearance,
} from "./pageAppearance.js";

const adminToken = { claims: { admin: true } };
const userToken = { claims: {} };

describe("page appearance authorization", () => {
  it("keeps writes on the Firebase admin claim", () => {
    expect(canWritePageAppearance({ tokenResult: adminToken })).toBe(true);
    expect(canWritePageAppearance({ tokenResult: userToken })).toBe(false);
    expect(canWritePageAppearance({ tokenResult: { claims: { role: "admin" } } })).toBe(
      false
    );
    expect(canWritePageAppearance({ tokenResult: { claims: { role: "Mpangaji" } } })).toBe(
      false
    );
    expect(
      canWritePageAppearance({ tokenResult: { claims: { role: "Mmiliki wa Nyumba" } } })
    ).toBe(false);
    expect(canWritePageAppearance({ tokenResult: { claims: { role: "Dalali" } } })).toBe(
      false
    );
    expect(canWriteCms({ tokenResult: adminToken })).toBe(true);
    expect(canWriteCms({ tokenResult: userToken })).toBe(false);
  });
});

describe("page appearance fallbacks", () => {
  it("falls back to the existing default when config is missing", () => {
    const missing = resolvePageAppearance(null);
    expect(missing.active).toBe(false);
    expect(missing._fallback).toBe(true);
    expect(missing.imageUrl).toBe("");
    expect(appearanceBackgroundStyle(null)).toBeNull();
    expect(appearanceBackgroundStyle({ enabled: false, imageUrl: "" })).toBeNull();
  });

  it("rejects invalid image and overlay data", () => {
    expect(
      validatePageAppearance({
        enabled: true,
        imageUrl: "javascript:alert(1)",
        overlay: 40,
      }).ok
    ).toBe(false);
    expect(
      validatePageAppearance({
        enabled: true,
        imageUrl: "http://example.com/hero.jpg",
        overlay: 40,
      }).ok
    ).toBe(false);
    expect(
      validatePageAppearance({
        enabled: true,
        imageUrl: "https://res.cloudinary.com/demo/image/upload/home.jpg",
        overlay: 140,
      }).ok
    ).toBe(false);
    expect(
      validatePageAppearance({
        enabled: true,
        imageUrl: "",
        overlay: 40,
      }).errors
    ).toContain("admin.appearance.imageRequired");
    expect(sanitizePageAppearance({ imageUrl: "javascript:alert(1)" }).imageUrl).toBe(
      ""
    );
  });
});

describe("page appearance delivery", () => {
  it("activates a safe custom background without requiring houseId", () => {
    const resolved = resolvePageAppearance({
      enabled: true,
      imageUrl: "https://res.cloudinary.com/demo/image/upload/v1/home.jpg",
      overlay: 60,
      title: "Find Your Perfect Home",
      subtitle: "Discover trusted properties on PUJU",
    });
    expect(resolved.active).toBe(true);
    expect(resolved.displayUrl).toContain("/upload/f_auto,q_auto,c_fill,w_1600/");
    expect(appearanceBackgroundStyle(resolved).backgroundImage).toContain(
      "linear-gradient"
    );
    expect(PAGE_APPEARANCE_IDS).toContain("home");
  });

  it("writes adminUid from the verified actor and resets to default", () => {
    const write = buildPageAppearanceWrite(
      {
        enabled: true,
        imageUrl: "https://example.com/hero.jpg",
        overlay: 50,
        title: "Hello",
      },
      "admin-1"
    );
    expect(write.updatedBy).toBe("admin-1");
    expect(write).not.toHaveProperty("houseId");
    const reset = resetPageAppearanceWrite("admin-1");
    expect(reset.enabled).toBe(false);
    expect(reset.imageUrl).toBe("");
  });

  it("rejects unsupported upload files", () => {
    expect(validateAppearanceImageFile(null).ok).toBe(false);
    expect(
      validateAppearanceImageFile({ type: "application/pdf", size: 1000 }).ok
    ).toBe(false);
    expect(
      validateAppearanceImageFile({ type: "image/jpeg", size: 20 * 1024 * 1024 }).ok
    ).toBe(false);
    expect(validateAppearanceImageFile({ type: "image/jpeg", size: 1200 }).ok).toBe(
      true
    );
  });
});

describe("Cloudinary display URLs", () => {
  it("does not transform non-Cloudinary or empty URLs", () => {
    expect(optimizedDisplayImageUrl("")).toBe("");
    expect(
      optimizedDisplayImageUrl("https://images.unsplash.com/photo.jpg")
    ).toBe("https://images.unsplash.com/photo.jpg");
  });
});
