export const CHAT_IMAGE_MIN_ZOOM = 1;
export const CHAT_IMAGE_MAX_ZOOM = 4;
export const CHAT_IMAGE_ZOOM_STEP = 0.35;

export function collectChatImageMessages(messages) {
  return (Array.isArray(messages) ? messages : []).filter((message) => {
    const url = message?.imageUrl;
    return typeof url === "string" && url.trim().length > 0;
  });
}

export function findChatImageIndex(images, messageId) {
  if (!messageId) {
    return -1;
  }
  return images.findIndex((message) => message?.id === messageId);
}

export function clampChatImageZoom(value) {
  const zoom = Number(value);
  if (!Number.isFinite(zoom)) {
    return CHAT_IMAGE_MIN_ZOOM;
  }
  return Math.min(CHAT_IMAGE_MAX_ZOOM, Math.max(CHAT_IMAGE_MIN_ZOOM, zoom));
}

export function chatImageOriginTransform(originRect, viewport = {}) {
  if (!originRect || !Number.isFinite(originRect.width) || originRect.width <= 0) {
    return "translate(0px, 0px) scale(0.92)";
  }

  const width = Number(viewport.width) || 0;
  const height = Number(viewport.height) || 0;
  const dx = originRect.left + originRect.width / 2 - width / 2;
  const dy = originRect.top + originRect.height / 2 - height / 2;
  const scale = Math.max(
    0.18,
    Math.min(originRect.width / Math.max(width, 1), originRect.height / Math.max(height, 1)) * 4
  );

  return `translate(${dx}px, ${dy}px) scale(${Math.min(scale, 0.5)})`;
}

export async function downloadChatImage(url, fileName = "kipuju-chat-image.jpg") {
  const href = String(url || "").trim();
  if (!href) {
    return { ok: false, reason: "missing_url" };
  }

  try {
    const response = await fetch(href);
    if (!response.ok) {
      throw new Error("download_failed");
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = fileName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    return { ok: true, reason: "blob" };
  } catch {
    if (typeof globalThis.open === "function") {
      globalThis.open(href, "_blank", "noopener,noreferrer");
      return { ok: true, reason: "tab" };
    }
    return { ok: false, reason: "unavailable" };
  }
}
