import { describe, expect, it, vi } from "vitest";
import {
  CHAT_IMAGE_STAGES,
  buildChatImageStoragePath,
  assertSafeChatImageFile,
  resolveChatImageContentType,
  sniffImageContentType,
  inspectChatImageFile,
  prepareChatImageUpload,
  createTypedChatImageBlob,
  uploadVerifiedChatImage,
  createChatMessageAfterOptionalImage,
  readChatImageBytes,
} from "./chatImagePath.js";

function jpegBytes() {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
}

function pngBytes() {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
}

function namedBlob(bytes, name, type) {
  const file = new Blob([bytes], { type });
  file.name = name;
  return file;
}

function androidGalleryFile(bytes, name, type) {
  const inner = new Blob([bytes], { type });
  return {
    name,
    type,
    size: bytes.byteLength,
    arrayBuffer: async () => new ArrayBuffer(0),
    slice(start = 0, end = bytes.byteLength, contentType = type) {
      return inner.slice(start, end, contentType);
    },
  };
}

function androidGalleryFileNeedingFileReader(bytes, name, type) {
  const inner = new Blob([bytes], { type });
  let sliceCount = 0;
  return {
    name,
    type,
    size: bytes.byteLength,
    arrayBuffer: async () => new ArrayBuffer(0),
    slice(start = 0, end = bytes.byteLength, contentType = type) {
      sliceCount += 1;
      if (sliceCount === 1) {
        return {
          type: contentType,
          size: Math.max(0, end - start),
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      }
      return inner.slice(start, end, contentType);
    },
  };
}

describe("buildChatImageStoragePath", () => {
  it("does not use the user-supplied filename", () => {
    const path = buildChatImageStoragePath("H1__O1__T1", {
      name: "shared.jpg",
      type: "image/jpeg",
    });
    const other = buildChatImageStoragePath("H1__O1__T1", {
      name: "shared.jpg",
      type: "image/jpeg",
    });

    expect(path.startsWith("chat-images/H1__O1__T1/")).toBe(true);
    expect(path.endsWith(".jpg")).toBe(true);
    expect(path).not.toContain("shared.jpg");
    expect(path).not.toBe(other);
  });
});

describe("assertSafeChatImageFile", () => {
  it("normalizes Android empty file types to a Storage-safe JPEG content type", () => {
    expect(
      resolveChatImageContentType({ name: "photo.jpg", type: "" })
    ).toBe("image/jpeg");
    expect(
      assertSafeChatImageFile({ name: "photo.jpg", type: "", size: 1200 })
    ).toEqual({ ok: true, reason: null, contentType: "image/jpeg" });
  });

  it("infers PNG, WEBP, and GIF when the gallery MIME type is empty", () => {
    expect(
      assertSafeChatImageFile({ name: "shot.png", type: "", size: 1200 })
    ).toEqual({ ok: true, reason: null, contentType: "image/png" });
    expect(
      assertSafeChatImageFile({ name: "shot.webp", type: "", size: 1200 })
    ).toEqual({ ok: true, reason: null, contentType: "image/webp" });
    expect(
      assertSafeChatImageFile({ name: "shot.gif", type: "", size: 1200 })
    ).toEqual({ ok: true, reason: null, contentType: "image/gif" });
  });

  it("accepts jpg, png, webp, and gif under 10 MB", () => {
    expect(
      assertSafeChatImageFile({ name: "a.jpg", type: "image/jpeg", size: 800 })
    ).toEqual({ ok: true, reason: null, contentType: "image/jpeg" });
    expect(
      assertSafeChatImageFile({ name: "a.jpg", type: "image/jpg", size: 800 })
    ).toEqual({ ok: true, reason: null, contentType: "image/jpeg" });
    expect(
      assertSafeChatImageFile({ name: "a.png", type: "image/png", size: 800 })
    ).toEqual({ ok: true, reason: null, contentType: "image/png" });
    expect(
      assertSafeChatImageFile({ name: "a.webp", type: "image/webp", size: 800 })
    ).toEqual({ ok: true, reason: null, contentType: "image/webp" });
    expect(
      assertSafeChatImageFile({ name: "a.gif", type: "image/gif", size: 800 })
    ).toEqual({ ok: true, reason: null, contentType: "image/gif" });
  });

  it("retypes Android octet-stream JPEGs from the filename", () => {
    expect(
      assertSafeChatImageFile({
        name: "photo.jpg",
        type: "application/octet-stream",
        size: 1200,
      })
    ).toEqual({ ok: true, reason: null, contentType: "image/jpeg" });
    expect(
      resolveChatImageContentType({
        name: "IMG_0001.jpg",
        type: "application/octet-stream",
      })
    ).toBe("image/jpeg");
  });

  it("rejects invalid MIME, empty, and oversized files", () => {
    expect(
      assertSafeChatImageFile({ type: "application/pdf", size: 1200, name: "x.pdf" })
        .ok
    ).toBe(false);
    expect(
      assertSafeChatImageFile({ name: "empty.jpg", type: "image/jpeg", size: 0 })
        .reason
    ).toBe("invalid_size");
    expect(
      assertSafeChatImageFile({
        name: "huge.jpg",
        type: "image/jpeg",
        size: 10 * 1024 * 1024,
      }).reason
    ).toBe("file_too_large");
    expect(
      assertSafeChatImageFile({ name: "icon.bmp", type: "", size: 1200 }).reason
    ).toBe("invalid_type");
    expect(
      assertSafeChatImageFile({ name: "photo.svg", type: "", size: 1200 }).reason
    ).toBe("invalid_type");
  });

  it("cannot infer an extensionless Android gallery file without reading bytes", () => {
    expect(
      assertSafeChatImageFile({
        name: "image",
        type: "application/octet-stream",
        size: 1200,
      }).reason
    ).toBe("invalid_type");
  });
});

describe("sniffImageContentType", () => {
  it("detects JPEG, PNG, GIF, and WEBP magic bytes", () => {
    expect(sniffImageContentType(jpegBytes())).toBe("image/jpeg");
    expect(sniffImageContentType(pngBytes())).toBe("image/png");
    expect(
      sniffImageContentType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))
    ).toBe("image/gif");
    expect(
      sniffImageContentType(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
        ])
      )
    ).toBe("image/webp");
    expect(sniffImageContentType(new Uint8Array([1, 2, 3]))).toBe("");
  });
});

describe("inspectChatImageFile", () => {
  it("accepts an Android Gallery JPEG with octet-stream and no filename extension", async () => {
    const file = namedBlob(jpegBytes(), "image", "application/octet-stream");
    await expect(inspectChatImageFile(file)).resolves.toMatchObject({
      ok: true,
      contentType: "image/jpeg",
    });
  });

  it("accepts an Android Gallery JPEG with an empty MIME and no name", async () => {
    const file = namedBlob(jpegBytes(), "", "");
    await expect(inspectChatImageFile(file)).resolves.toMatchObject({
      ok: true,
      contentType: "image/jpeg",
    });
  });
});

describe("readChatImageBytes", () => {
  it("recovers JPEG bytes from a clone when the original arrayBuffer is empty", async () => {
    const file = androidGalleryFile(
      jpegBytes(),
      "1000500980.jpg",
      "application/octet-stream"
    );
    const bytes = await readChatImageBytes(file);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBe(jpegBytes().byteLength);
    expect(sniffImageContentType(bytes)).toBe("image/jpeg");
    expect((await file.arrayBuffer()).byteLength).toBe(0);
  });

  it("reads a cloned File with FileReader when clone arrayBuffer is also empty", async () => {
    const jpeg = jpegBytes();
    const originalFileReader = globalThis.FileReader;
    class TestFileReader {
      result = null;
      onload = null;
      onerror = null;
      readAsArrayBuffer() {
        this.result = new Uint8Array(jpeg).buffer;
        queueMicrotask(() => {
          if (typeof this.onload === "function") {
            this.onload();
          }
        });
      }
    }
    globalThis.FileReader = TestFileReader;

    try {
      const file = androidGalleryFileNeedingFileReader(
        jpeg,
        "1000500980.jpg",
        "application/octet-stream"
      );
      const bytes = await readChatImageBytes(file);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.byteLength).toBe(jpeg.byteLength);
      expect(sniffImageContentType(bytes)).toBe("image/jpeg");
    } finally {
      if (originalFileReader === undefined) {
        delete globalThis.FileReader;
      } else {
        globalThis.FileReader = originalFileReader;
      }
    }
  });
});

describe("createTypedChatImageBlob", () => {
  it("copies an empty-type Android JPEG into an image/jpeg blob", async () => {
    const source = namedBlob(new Uint8Array([1, 2, 3]), "photo.jpg", "");
    const typed = await createTypedChatImageBlob(source, "image/jpeg");
    expect(typed).toBeInstanceOf(Blob);
    expect(typed.type).toBe("image/jpeg");
    expect(typed.size).toBe(3);
  });

  it("retypes Android octet-stream JPEGs by copying bytes into image/jpeg", async () => {
    const source = namedBlob(jpegBytes(), "IMG_0001.jpg", "application/octet-stream");
    const typed = await createTypedChatImageBlob(source, "image/jpeg");
    expect(typed.type).toBe("image/jpeg");
    expect(typed.size).toBe(jpegBytes().byteLength);
  });

  it("retypes empty-MIME PNG, WEBP, and GIF gallery files", async () => {
    expect((await createTypedChatImageBlob(new Blob([1], { type: "" }), "image/png")).type).toBe(
      "image/png"
    );
    expect((await createTypedChatImageBlob(new Blob([1], { type: "" }), "image/webp")).type).toBe(
      "image/webp"
    );
    expect((await createTypedChatImageBlob(new Blob([1], { type: "" }), "image/gif")).type).toBe(
      "image/gif"
    );
  });
});

describe("uploadVerifiedChatImage", () => {
  const conversationId = "house-1__owner-a__tenant-a";

  function androidJpg() {
    return namedBlob(jpegBytes(), "IMG_0001.jpg", "");
  }

  it("uploads an Android Gallery JPEG whose original arrayBuffer is empty", async () => {
    const file = androidGalleryFile(
      jpegBytes(),
      "1000500980.jpg",
      "application/octet-stream"
    );
    const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
      expect(payload).toBeInstanceOf(Uint8Array);
      expect(payload[0]).toBe(0xff);
      expect(metadata.contentType).toBe("image/jpeg");
      expect(metadata.contentType).not.toBe("application/octet-stream");
    });

    await uploadVerifiedChatImage({
      file,
      conversationId,
      uploadBytesImpl,
      getDownloadURLImpl: vi.fn(async () => "https://example.com/photo.jpg"),
      storageRefForPath: (path) => path,
    });

    expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
  });

  it("uploads an Android octet-stream JPEG as image/jpeg bytes plus metadata", async () => {
    const file = namedBlob(jpegBytes(), "IMG_0001.jpg", "application/octet-stream");
    const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
      expect(payload).toBeInstanceOf(Uint8Array);
      expect(payload[0]).toBe(0xff);
      expect(metadata.contentType).toBe("image/jpeg");
    });

    await uploadVerifiedChatImage({
      file,
      conversationId,
      uploadBytesImpl,
      getDownloadURLImpl: vi.fn(async () => "https://example.com/photo.jpg"),
      storageRefForPath: (path) => path,
    });

    expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
  });

  it("uploads an extensionless Android Gallery JPEG by sniffing magic bytes", async () => {
    const file = namedBlob(jpegBytes(), "1000001234", "application/octet-stream");
    const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
      expect(payload).toBeInstanceOf(Uint8Array);
      expect(metadata.contentType).toBe("image/jpeg");
    });

    await uploadVerifiedChatImage({
      file,
      conversationId,
      uploadBytesImpl,
      getDownloadURLImpl: vi.fn(async () => "https://example.com/photo.jpg"),
      storageRefForPath: (path) => path,
    });

    expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
  });

  it("uploads an empty-MIME Android JPEG with no filename", async () => {
    const file = namedBlob(jpegBytes(), "", "");
    const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
      expect(payload).toBeInstanceOf(Uint8Array);
      expect(metadata.contentType).toBe("image/jpeg");
    });

    await uploadVerifiedChatImage({
      file,
      conversationId,
      uploadBytesImpl,
      getDownloadURLImpl: vi.fn(async () => "https://example.com/photo.jpg"),
      storageRefForPath: (path) => path,
    });

    expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
  });

  it("still uploads when ID token refresh fails", async () => {
    const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
      expect(payload).toBeInstanceOf(Uint8Array);
      expect(metadata.contentType).toBe("image/jpeg");
    });

    await uploadVerifiedChatImage({
      file: androidJpg(),
      conversationId,
      uploadBytesImpl,
      getDownloadURLImpl: vi.fn(async () => "https://example.com/photo.jpg"),
      storageRefForPath: (path) => path,
      refreshIdTokenImpl: async () => {
        throw Object.assign(new Error("auth/network-request-failed"), {
          code: "auth/network-request-failed",
        });
      },
    });

    expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
  });

  it("uploads PNG, WEBP, and GIF with Storage-safe content types", async () => {
    const cases = [
      { name: "a.png", type: "image/png", contentType: "image/png", bytes: pngBytes() },
      {
        name: "a.webp",
        type: "image/webp",
        contentType: "image/webp",
        bytes: new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
        ]),
      },
      {
        name: "a.gif",
        type: "image/gif",
        contentType: "image/gif",
        bytes: new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
      },
    ];

    for (const item of cases) {
      const file = namedBlob(item.bytes, item.name, item.type);
      const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
        expect(payload).toBeInstanceOf(Uint8Array);
        expect(metadata.contentType).toBe(item.contentType);
      });
      await uploadVerifiedChatImage({
        file,
        conversationId,
        uploadBytesImpl,
        getDownloadURLImpl: vi.fn(async () => "https://example.com/ok"),
        storageRefForPath: (path) => path,
      });
      expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("uploads a retyped payload and returns the download URL", async () => {
    const uploadBytesImpl = vi.fn(async (_ref, payload, metadata) => {
      expect(payload).toBeInstanceOf(Uint8Array);
      expect(metadata.contentType).toBe("image/jpeg");
    });
    const getDownloadURLImpl = vi.fn(async () => "https://example.com/photo.jpg");
    const refreshIdTokenImpl = vi.fn(async () => "token");

    const url = await uploadVerifiedChatImage({
      file: androidJpg(),
      conversationId,
      uploadBytesImpl,
      getDownloadURLImpl,
      storageRefForPath: (path) => path,
      refreshIdTokenImpl,
    });

    expect(refreshIdTokenImpl).toHaveBeenCalledTimes(1);
    expect(uploadBytesImpl).toHaveBeenCalledTimes(1);
    expect(getDownloadURLImpl).toHaveBeenCalledTimes(1);
    expect(url).toBe("https://example.com/photo.jpg");
    const uploadedPath = uploadBytesImpl.mock.calls[0][0];
    expect(uploadedPath.startsWith(`chat-images/${conversationId}/`)).toBe(true);
  });

  it("does not create a download URL or continue when uploadBytes fails", async () => {
    const uploadBytesImpl = vi.fn(async () => {
      throw Object.assign(new Error("storage/unauthorized"), {
        code: "storage/unauthorized",
      });
    });
    const getDownloadURLImpl = vi.fn();

    await expect(
      uploadVerifiedChatImage({
        file: androidJpg(),
        conversationId,
        uploadBytesImpl,
        getDownloadURLImpl,
        storageRefForPath: (path) => path,
      })
    ).rejects.toMatchObject({
      code: "storage/unauthorized",
      pujuOperation: "uploadBytes.chat-images",
      pujuPayload: { byteLength: jpegBytes().byteLength, contentType: "image/jpeg" },
    });
    expect(getDownloadURLImpl).not.toHaveBeenCalled();
  });

  it("tags empty readable bytes as a blob-creation stage, not uploadBytes", async () => {
    const emptyReader = {
      name: "photo.jpg",
      type: "application/octet-stream",
      size: 1200,
      arrayBuffer: async () => new ArrayBuffer(0),
    };

    const result = await prepareChatImageUpload(emptyReader);
    expect(result).toMatchObject({
      ok: false,
      stage: CHAT_IMAGE_STAGES.BLOB,
      reason: "empty_bytes",
      byteLength: 0,
      contentType: "image/jpeg",
    });

    await expect(
      uploadVerifiedChatImage({
        file: emptyReader,
        conversationId,
        uploadBytesImpl: vi.fn(),
        getDownloadURLImpl: vi.fn(),
        storageRefForPath: (path) => path,
      })
    ).rejects.toMatchObject({
      pujuOperation: CHAT_IMAGE_STAGES.BLOB,
      pujuReason: "empty_bytes",
      pujuPayload: { byteLength: 0, contentType: "image/jpeg" },
    });
  });

  it("does not create a Firestore message when getDownloadURL fails", async () => {
    const createMessageImpl = vi.fn();
    await expect(
      createChatMessageAfterOptionalImage({
        image: androidJpg(),
        conversationId,
        uploadBytesImpl: vi.fn(async () => {}),
        getDownloadURLImpl: async () => {
          throw Object.assign(new Error("storage/unauthorized"), {
            code: "storage/unauthorized",
          });
        },
        storageRefForPath: (path) => path,
        createMessageImpl,
      })
    ).rejects.toMatchObject({
      code: "storage/unauthorized",
      pujuOperation: "getDownloadURL.chat-images",
      pujuPayload: { contentType: "image/jpeg" },
    });
    expect(createMessageImpl).not.toHaveBeenCalled();
  });

  it("does not create a Firestore message when uploadBytes fails", async () => {
    const createMessageImpl = vi.fn();
    await expect(
      createChatMessageAfterOptionalImage({
        image: androidJpg(),
        conversationId,
        uploadBytesImpl: async () => {
          throw Object.assign(new Error("storage/unauthorized"), {
            code: "storage/unauthorized",
          });
        },
        getDownloadURLImpl: vi.fn(),
        storageRefForPath: (path) => path,
        createMessageImpl,
      })
    ).rejects.toMatchObject({ code: "storage/unauthorized" });
    expect(createMessageImpl).not.toHaveBeenCalled();
  });

  it("creates the Firestore message only after a successful image upload", async () => {
    const createMessageImpl = vi.fn(async (imageUrl) => ({ id: "msg-1", imageUrl }));
    const result = await createChatMessageAfterOptionalImage({
      image: androidJpg(),
      conversationId,
      uploadBytesImpl: vi.fn(async (_ref, payload, metadata) => {
        expect(payload).toBeInstanceOf(Uint8Array);
        expect(metadata.contentType).toBe("image/jpeg");
      }),
      getDownloadURLImpl: vi.fn(async () => "https://example.com/ok.jpg"),
      storageRefForPath: (path) => path,
      createMessageImpl,
    });
    expect(createMessageImpl).toHaveBeenCalledTimes(1);
    expect(createMessageImpl).toHaveBeenCalledWith("https://example.com/ok.jpg");
    expect(result).toEqual({ id: "msg-1", imageUrl: "https://example.com/ok.jpg" });
  });

  it("tags a failed message write after a successful upload", async () => {
    await expect(
      createChatMessageAfterOptionalImage({
        image: androidJpg(),
        conversationId,
        uploadBytesImpl: vi.fn(async () => {}),
        getDownloadURLImpl: vi.fn(async () => "https://example.com/ok.jpg"),
        storageRefForPath: (path) => path,
        createMessageImpl: async () => {
          throw Object.assign(new Error("Missing or insufficient permissions."), {
            code: "permission-denied",
          });
        },
      })
    ).rejects.toMatchObject({
      code: "permission-denied",
      pujuOperation: "addDoc.messages",
    });
  });
});
