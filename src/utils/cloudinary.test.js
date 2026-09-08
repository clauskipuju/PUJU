import { describe, expect, it, vi } from "vitest";
import {
  CLOUDINARY_DASHBOARD_REQUIREMENTS,
  CLOUDINARY_MAX_FILE_BYTES,
  assertSafeCloudinaryFile,
  uploadUnsignedImage,
} from "./cloudinary.js";

describe("Cloudinary client constraints", () => {
  it("does not read or send a Cloudinary API secret from the frontend", async () => {
    const source = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("./cloudinary.js", import.meta.url), "utf8")
    );
    expect(source).not.toMatch(/import\.meta\.env\.VITE_CLOUDINARY_API_SECRET/);
    expect(source).not.toMatch(/requireCloudinaryEnv\(\s*["']CLOUDINARY_API_SECRET/);
    expect(source).not.toMatch(/append\(\s*["']api_secret/i);
    expect(CLOUDINARY_DASHBOARD_REQUIREMENTS.neverInFrontend).toContain(
      "CLOUDINARY_API_SECRET"
    );
    expect(CLOUDINARY_DASHBOARD_REQUIREMENTS.unsignedPresets).toEqual([
      "VITE_CLOUDINARY_UPLOAD_PRESET",
      "VITE_CLOUDINARY_PROFILE_UPLOAD_PRESET",
    ]);
  });

  it("rejects missing, oversized, and non-image files", () => {
    expect(assertSafeCloudinaryFile(null).ok).toBe(false);
    expect(
      assertSafeCloudinaryFile({ type: "image/jpeg", size: 0 }).reason
    ).toBe("invalid_size");
    expect(
      assertSafeCloudinaryFile({
        type: "image/jpeg",
        size: CLOUDINARY_MAX_FILE_BYTES + 1,
      }).reason
    ).toBe("file_too_large");
    expect(
      assertSafeCloudinaryFile({ type: "application/pdf", size: 1000 }).reason
    ).toBe("invalid_type");
    expect(
      assertSafeCloudinaryFile({ type: "image/svg+xml", size: 1000 }).reason
    ).toBe("invalid_type");
    expect(
      assertSafeCloudinaryFile({ type: "image/jpeg", size: 1200 }).ok
    ).toBe(true);
  });

  it("does not call Cloudinary when the file is rejected", async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal("fetch", fetchImpl);
    await expect(
      uploadUnsignedImage({ type: "application/pdf", size: 1000 })
    ).rejects.toThrow(/invalid_type/);
    expect(fetchImpl).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
