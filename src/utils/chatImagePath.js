const IMAGE_EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const IMAGE_TYPE_ALIASES = {
  "image/pjpeg": "image/jpeg",
  "image/x-jpeg": "image/jpeg",
  "image/x-png": "image/png",
};

const UNKNOWN_BINARY_TYPES = new Set([
  "application/octet-stream",
  "binary/octet-stream",
  "application/download",
  "application/force-download",
]);

export const CHAT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_IMAGE_ALLOWED_TYPES = Object.keys(IMAGE_EXTENSIONS);

export const CHAT_IMAGE_STAGES = {
  VALIDATE: "chatImage.validate",
  MIME: "chatImage.normalizeMime",
  BLOB: "chatImage.createBlob",
  UPLOAD: "uploadBytes.chat-images",
  DOWNLOAD: "getDownloadURL.chat-images",
  MESSAGE: "addDoc.messages",
  LAST_MESSAGE: "updateDoc.conversations.lastMessage",
};

function randomId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function normalizeDeclaredType(value) {
  return String(value || "").trim().toLowerCase();
}

function isUnknownBinaryType(type) {
  return !type || UNKNOWN_BINARY_TYPES.has(type);
}

function isChatImageDebugEnabled() {
  try {
    return import.meta.env?.DEV === true;
  } catch {
    return false;
  }
}

export function describeChatImageSource(file) {
  const declaredType = normalizeDeclaredType(file?.type);
  const name = String(file?.name || "");
  const extensionMatch = name.toLowerCase().match(/\.(jpe?g|png|webp|gif)$/);

  return {
    hasName: Boolean(name),
    extension: extensionMatch ? `.${extensionMatch[1]}` : "",
    declaredType: declaredType || "(empty)",
    size: Number(file?.size) || 0,
    inferredType: resolveChatImageContentType(file) || "(none)",
  };
}

export function logChatImageStage(stage, details = {}) {
  if (!isChatImageDebugEnabled()) {
    return;
  }

  console.info("[chatImage]", stage, details);
}

function tagChatImageError(message, stage, reason, extra = {}) {
  return Object.assign(new Error(message), {
    code: extra.code || "invalid-argument",
    pujuOperation: stage,
    pujuReason: reason,
    ...extra,
  });
}

function chatImageDiagnosticPayload({ byteLength, contentType } = {}) {
  const payload = {};
  if (byteLength === 0 || Number.isFinite(byteLength)) {
    payload.byteLength = byteLength;
  }
  if (contentType != null) {
    payload.contentType = String(contentType);
  }
  return payload;
}

function attachChatImageDiagnostic(error, fields) {
  if (!error || typeof error !== "object") {
    return error;
  }
  error.pujuPayload = {
    ...(error.pujuPayload && typeof error.pujuPayload === "object"
      ? error.pujuPayload
      : {}),
    ...chatImageDiagnosticPayload(fields),
  };
  return error;
}

export function sniffImageContentType(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    data.length >= 6 &&
    data[0] === 0x47 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x38 &&
    (data[4] === 0x37 || data[4] === 0x39) &&
    data[5] === 0x61
  ) {
    return "image/gif";
  }
  if (
    data.length >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return "image/webp";
  }
  return "";
}

function readWithFileReader(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(new Uint8Array(reader.result || new ArrayBuffer(0)));
    };
    reader.onerror = () => {
      reject(reader.error || new Error("read_failed"));
    };
    reader.readAsArrayBuffer(file);
  });
}

function cloneChatImageFile(file) {
  if (!file || typeof file.slice !== "function") {
    return null;
  }

  try {
    const size = Number(file.size);
    return file.slice(0, Number.isFinite(size) && size > 0 ? size : 0, file.type || "");
  } catch {
    return null;
  }
}

export async function readChatImageBytes(file) {
  if (!file) {
    return new Uint8Array();
  }

  const clone = cloneChatImageFile(file);

  if (clone && typeof clone.arrayBuffer === "function") {
    try {
      const buffer = await clone.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength > 0) {
        return bytes;
      }
    } catch {
      // Android Gallery File.arrayBuffer() can return 0 bytes or throw.
    }
  }

  const readerSource = cloneChatImageFile(file) || clone;
  if (
    readerSource &&
    typeof FileReader !== "undefined" &&
    typeof FileReader === "function"
  ) {
    try {
      const bytes = await readWithFileReader(readerSource);
      if (bytes.byteLength > 0) {
        return bytes;
      }
    } catch {
      // Fall through to empty bytes.
    }
  }

  return new Uint8Array();
}

export function chatImageExtension(file, contentType = "") {
  const mappedType = IMAGE_TYPE_ALIASES[contentType] || contentType;
  if (IMAGE_EXTENSIONS[mappedType]) {
    return IMAGE_EXTENSIONS[mappedType];
  }

  const type = normalizeDeclaredType(file?.type);
  const mapped = IMAGE_TYPE_ALIASES[type] || type;
  if (IMAGE_EXTENSIONS[mapped]) {
    return IMAGE_EXTENSIONS[mapped];
  }

  const name = String(file?.name || "");
  const match = name.toLowerCase().match(/\.(jpe?g|png|webp|gif)$/);
  return match ? `.${match[1].replace("jpeg", "jpg")}` : ".jpg";
}

export function resolveChatImageContentType(file, sniffedType = "") {
  const type = normalizeDeclaredType(file?.type);
  if (type === "image/jpg" || type === "image/jpeg") {
    return "image/jpeg";
  }
  if (IMAGE_TYPE_ALIASES[type]) {
    return IMAGE_TYPE_ALIASES[type];
  }
  if (IMAGE_EXTENSIONS[type]) {
    return type;
  }

  const name = String(file?.name || "").toLowerCase();
  if (name.endsWith(".png")) {
    return "image/png";
  }
  if (name.endsWith(".webp")) {
    return "image/webp";
  }
  if (name.endsWith(".gif")) {
    return "image/gif";
  }
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) {
    return "image/jpeg";
  }

  if (sniffedType && IMAGE_EXTENSIONS[sniffedType]) {
    return sniffedType === "image/jpg" ? "image/jpeg" : sniffedType;
  }

  return "";
}

/**
 * Storage rules read request.resource.contentType from upload metadata.
 * Android Gallery files often have File.type === "" or application/octet-stream,
 * and wrapping the File in a Blob can still upload as octet-stream or 0 bytes.
 * Copy the bytes into a Uint8Array and set contentType on metadata instead.
 */
export async function createTypedChatImageBlob(file, contentType) {
  const type = String(contentType || "").trim().toLowerCase();
  const bytes = await readChatImageBytes(file);
  if (!bytes.byteLength || !type) {
    return file;
  }

  const name = `chat-image${chatImageExtension(file, type)}`;
  if (typeof File === "function") {
    try {
      return new File([bytes], name, { type, lastModified: Date.now() });
    } catch {
      // Fall through to Blob when File construction is unavailable.
    }
  }

  if (typeof Blob === "undefined") {
    return bytes;
  }

  return new Blob([bytes], { type });
}

export async function inspectChatImageFile(file) {
  const check = assertSafeChatImageFile(file);
  if (check.ok) {
    logChatImageStage(CHAT_IMAGE_STAGES.VALIDATE, {
      ...describeChatImageSource(file),
      contentType: check.contentType,
    });
    return check;
  }

  if (check.reason !== "invalid_type") {
    logChatImageStage(CHAT_IMAGE_STAGES.VALIDATE, {
      ...describeChatImageSource(file),
      reason: check.reason,
    });
    return check;
  }

  const bytes = await readChatImageBytes(file);
  const sniffedType = sniffImageContentType(bytes);
  logChatImageStage(CHAT_IMAGE_STAGES.MIME, {
    ...describeChatImageSource(file),
    sniffedType: sniffedType || "(none)",
    byteLength: bytes.byteLength,
  });

  const contentType = resolveChatImageContentType(file, sniffedType);
  if (!contentType) {
    return { ok: false, reason: "invalid_type", contentType: "" };
  }

  return { ok: true, reason: null, contentType, sniffedType };
}

export async function prepareChatImageUpload(file) {
  logChatImageStage(CHAT_IMAGE_STAGES.VALIDATE, describeChatImageSource(file));

  if (!file) {
    return { ok: false, stage: CHAT_IMAGE_STAGES.VALIDATE, reason: "missing_file" };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, stage: CHAT_IMAGE_STAGES.VALIDATE, reason: "invalid_size" };
  }
  if (size >= CHAT_IMAGE_MAX_BYTES) {
    return { ok: false, stage: CHAT_IMAGE_STAGES.VALIDATE, reason: "file_too_large" };
  }

  const rawType = normalizeDeclaredType(file?.type);
  if (
    rawType &&
    !isUnknownBinaryType(rawType) &&
    !IMAGE_EXTENSIONS[rawType] &&
    !IMAGE_TYPE_ALIASES[rawType]
  ) {
    return { ok: false, stage: CHAT_IMAGE_STAGES.MIME, reason: "invalid_type" };
  }

  logChatImageStage(CHAT_IMAGE_STAGES.BLOB, {
    declaredType: rawType || "(empty)",
    size,
  });

  const bytes = await readChatImageBytes(file);
  if (!bytes.byteLength) {
    return {
      ok: false,
      stage: CHAT_IMAGE_STAGES.BLOB,
      reason: "empty_bytes",
      byteLength: 0,
      contentType: resolveChatImageContentType(file) || "",
    };
  }

  const sniffedType = sniffImageContentType(bytes);
  const contentType = resolveChatImageContentType(file, sniffedType);
  logChatImageStage(CHAT_IMAGE_STAGES.MIME, {
    declaredType: rawType || "(empty)",
    sniffedType: sniffedType || "(none)",
    contentType: contentType || "(none)",
    byteLength: bytes.byteLength,
  });

  if (!contentType) {
    return { ok: false, stage: CHAT_IMAGE_STAGES.MIME, reason: "invalid_type" };
  }

  return {
    ok: true,
    reason: null,
    contentType,
    bytes,
    sniffedType,
    byteLength: bytes.byteLength,
  };
}

export async function uploadVerifiedChatImage({
  file,
  conversationId,
  uploadBytesImpl,
  getDownloadURLImpl,
  storageRefForPath,
  refreshIdTokenImpl,
} = {}) {
  const prepared = await prepareChatImageUpload(file);
  if (!prepared.ok) {
    throw tagChatImageError("Chat image was rejected.", prepared.stage, prepared.reason, {
      pujuPayload: chatImageDiagnosticPayload({
        byteLength: prepared.byteLength,
        contentType: prepared.contentType || "",
      }),
    });
  }

  if (!conversationId) {
    throw tagChatImageError(
      "Chat image needs a conversation.",
      CHAT_IMAGE_STAGES.UPLOAD,
      "missing_conversation"
    );
  }

  if (typeof refreshIdTokenImpl === "function") {
    try {
      await refreshIdTokenImpl();
    } catch {
      // Keep the current token. A failed refresh must not block a valid image.
    }
  }

  const path = buildChatImageStoragePath(conversationId, file, prepared.contentType);
  const imageRef = storageRefForPath(path);

  logChatImageStage(CHAT_IMAGE_STAGES.UPLOAD, {
    contentType: prepared.contentType,
    byteLength: prepared.byteLength,
    payload: "uint8array",
  });

  try {
    await uploadBytesImpl(imageRef, prepared.bytes, { contentType: prepared.contentType });
  } catch (error) {
    if (error && typeof error === "object") {
      error.pujuOperation = CHAT_IMAGE_STAGES.UPLOAD;
      attachChatImageDiagnostic(error, {
        byteLength: prepared.byteLength,
        contentType: prepared.contentType,
      });
    }
    throw error;
  }

  try {
    logChatImageStage(CHAT_IMAGE_STAGES.DOWNLOAD, { contentType: prepared.contentType });
    return await getDownloadURLImpl(imageRef);
  } catch (error) {
    if (error && typeof error === "object") {
      error.pujuOperation = CHAT_IMAGE_STAGES.DOWNLOAD;
      attachChatImageDiagnostic(error, {
        byteLength: prepared.byteLength,
        contentType: prepared.contentType,
      });
    }
    throw error;
  }
}

/**
 * Upload first, then create the Firestore message. If Storage rejects the
 * file, createMessageImpl must not run.
 */
export async function createChatMessageAfterOptionalImage({
  image,
  conversationId,
  uploadBytesImpl,
  getDownloadURLImpl,
  storageRefForPath,
  refreshIdTokenImpl,
  createMessageImpl,
} = {}) {
  const imageUrl = image
    ? await uploadVerifiedChatImage({
        file: image,
        conversationId,
        uploadBytesImpl,
        getDownloadURLImpl,
        storageRefForPath,
        refreshIdTokenImpl,
      })
    : "";

  try {
    logChatImageStage(CHAT_IMAGE_STAGES.MESSAGE, { hasImage: Boolean(image) });
    return await createMessageImpl(imageUrl);
  } catch (error) {
    if (error && typeof error === "object" && !error.pujuOperation) {
      error.pujuOperation = CHAT_IMAGE_STAGES.MESSAGE;
    }
    throw error;
  }
}

export function assertSafeChatImageFile(file) {
  if (!file) {
    return { ok: false, reason: "missing_file" };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, reason: "invalid_size" };
  }
  if (size >= CHAT_IMAGE_MAX_BYTES) {
    return { ok: false, reason: "file_too_large" };
  }

  const rawType = normalizeDeclaredType(file?.type);
  if (
    rawType &&
    !isUnknownBinaryType(rawType) &&
    !IMAGE_EXTENSIONS[rawType] &&
    !IMAGE_TYPE_ALIASES[rawType]
  ) {
    return { ok: false, reason: "invalid_type" };
  }

  const contentType = resolveChatImageContentType(file);
  if (!contentType) {
    return { ok: false, reason: "invalid_type" };
  }

  return { ok: true, reason: null, contentType };
}

export function buildChatImageStoragePath(conversationId, file, contentType = "") {
  if (!conversationId) {
    throw new Error("buildChatImageStoragePath requires a conversationId");
  }

  const unique = `${Date.now()}-${randomId()}`;
  return `chat-images/${conversationId}/${unique}${chatImageExtension(file, contentType)}`;
}
