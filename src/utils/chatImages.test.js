import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_IMAGE_MAX_ZOOM,
  CHAT_IMAGE_MIN_ZOOM,
  chatImageOriginTransform,
  clampChatImageZoom,
  collectChatImageMessages,
  downloadChatImage,
  findChatImageIndex,
} from "./chatImages.js";

describe("collectChatImageMessages", () => {
  it("keeps only image messages from the current conversation list", () => {
    const thread = [
      { id: "t1", text: "hello" },
      { id: "i1", imageUrl: "https://example.com/a.jpg", text: "" },
      { id: "t2", text: "ok", imageUrl: "" },
      { id: "i2", imageUrl: "https://example.com/b.jpg" },
    ];

    expect(collectChatImageMessages(thread).map((item) => item.id)).toEqual([
      "i1",
      "i2",
    ]);
    expect(collectChatImageMessages(null)).toEqual([]);
  });
});

describe("findChatImageIndex", () => {
  it("finds the opened message among conversation images only", () => {
    const images = [
      { id: "i1", imageUrl: "https://example.com/a.jpg" },
      { id: "i2", imageUrl: "https://example.com/b.jpg" },
    ];
    expect(findChatImageIndex(images, "i2")).toBe(1);
    expect(findChatImageIndex(images, "missing")).toBe(-1);
  });
});

describe("clampChatImageZoom", () => {
  it("stays between 1x and 4x", () => {
    expect(clampChatImageZoom(0.2)).toBe(CHAT_IMAGE_MIN_ZOOM);
    expect(clampChatImageZoom(9)).toBe(CHAT_IMAGE_MAX_ZOOM);
    expect(clampChatImageZoom(2.5)).toBe(2.5);
  });
});

describe("chatImageOriginTransform", () => {
  it("builds a lightweight expand transform from the thumbnail rect", () => {
    const transform = chatImageOriginTransform(
      { left: 40, top: 80, width: 120, height: 90 },
      { width: 400, height: 800 }
    );
    expect(transform).toContain("translate(");
    expect(transform).toContain("scale(");
  });
});

describe("downloadChatImage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not fetch an empty URL", async () => {
    await expect(downloadChatImage("")).resolves.toEqual({
      ok: false,
      reason: "missing_url",
    });
  });

  it("falls back to a new tab when fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("cors");
    }));
    const open = vi.fn();
    vi.stubGlobal("open", open);

    await expect(
      downloadChatImage("https://example.com/photo.jpg")
    ).resolves.toEqual({ ok: true, reason: "tab" });
    expect(open).toHaveBeenCalledWith(
      "https://example.com/photo.jpg",
      "_blank",
      "noopener,noreferrer"
    );
  });
});
