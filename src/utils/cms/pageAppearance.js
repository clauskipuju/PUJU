import { hasAdminClaim } from "../moderation/adminAuth.js";
import { isSafeHttpsImageUrl } from "./homeCms.js";

export const PAGE_APPEARANCE_COLLECTION = "pageAppearance";

export const PAGE_APPEARANCE_IDS = [
  "home",
  "browse",
  "about",
  "contact",
  "login",
  "register",
  "tenant",
  "owner",
  "agent",
];

export const PAGE_APPEARANCE_LABEL_KEYS = {
  home: "admin.appearance.page.home",
  browse: "admin.appearance.page.browse",
  about: "admin.appearance.page.about",
  contact: "admin.appearance.page.contact",
  login: "admin.appearance.page.login",
  register: "admin.appearance.page.register",
  tenant: "admin.appearance.page.tenant",
  owner: "admin.appearance.page.owner",
  agent: "admin.appearance.page.agent",
};

export const APPEARANCE_TITLE_MAX = 80;
export const APPEARANCE_SUBTITLE_MAX = 220;
export const APPEARANCE_IMAGE_URL_MAX = 500;
export const APPEARANCE_OVERLAY_MIN = 0;
export const APPEARANCE_OVERLAY_MAX = 100;
export const APPEARANCE_OVERLAY_DEFAULT = 45;
export const APPEARANCE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const APPEARANCE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const DEFAULT_PAGE_APPEARANCE = {
  enabled: false,
  imageUrl: "",
  overlay: APPEARANCE_OVERLAY_DEFAULT,
  title: "",
  subtitle: "",
  updatedAt: null,
  updatedBy: "",
  _fallback: true,
};

export function canWritePageAppearance({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function isAppearancePageId(pageId) {
  return PAGE_APPEARANCE_IDS.includes(String(pageId || ""));
}

export function clampOverlay(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return APPEARANCE_OVERLAY_DEFAULT;
  }
  return Math.min(
    APPEARANCE_OVERLAY_MAX,
    Math.max(APPEARANCE_OVERLAY_MIN, Math.round(number))
  );
}

export function clampAppearanceText(value, maxLength) {
  return String(value || "").slice(0, maxLength);
}

export function isCloudinaryImageUrl(value) {
  try {
    const host = new URL(String(value || "")).hostname.toLowerCase();
    return host === "res.cloudinary.com" || host.endsWith(".cloudinary.com");
  } catch {
    return false;
  }
}

export function optimizedDisplayImageUrl(value, { width = 1600 } = {}) {
  const raw = String(value || "").trim();
  if (!raw || !isSafeHttpsImageUrl(raw)) {
    return "";
  }
  if (!isCloudinaryImageUrl(raw)) {
    return raw;
  }
  if (/\/upload\/(?:f_auto|q_auto|w_\d+)/.test(raw)) {
    return raw;
  }
  return raw.replace("/upload/", `/upload/f_auto,q_auto,c_fill,w_${width}/`);
}

export function sanitizePageAppearance(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_PAGE_APPEARANCE };
  }

  const imageUrl = String(raw.imageUrl || "").trim();
  const safeImage = isSafeHttpsImageUrl(imageUrl)
    ? imageUrl.slice(0, APPEARANCE_IMAGE_URL_MAX)
    : "";

  return {
    enabled: raw.enabled === true,
    imageUrl: safeImage,
    overlay: clampOverlay(raw.overlay),
    title: clampAppearanceText(raw.title, APPEARANCE_TITLE_MAX),
    subtitle: clampAppearanceText(raw.subtitle, APPEARANCE_SUBTITLE_MAX),
    updatedAt: raw.updatedAt || null,
    updatedBy: String(raw.updatedBy || ""),
    _fallback: false,
  };
}

export function resolvePageAppearance(raw) {
  const item = sanitizePageAppearance(raw);
  const active = item.enabled === true && Boolean(item.imageUrl);
  return {
    ...item,
    active,
    displayUrl: active ? optimizedDisplayImageUrl(item.imageUrl) : "",
    previewUrl: active ? optimizedDisplayImageUrl(item.imageUrl, { width: 900 }) : "",
  };
}

export function appearanceBackgroundStyle(raw) {
  const resolved = resolvePageAppearance(raw);
  if (!resolved.active) {
    return null;
  }
  const overlay = resolved.overlay / 100;
  return {
    backgroundImage: `linear-gradient(rgba(0,0,0,${overlay}), rgba(0,0,0,${overlay})), url("${resolved.displayUrl}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
  };
}

export function validatePageAppearance(raw) {
  const errors = [];
  if (raw && (typeof raw !== "object" || Array.isArray(raw))) {
    return { ok: false, errors: ["admin.appearance.invalid"], appearance: sanitizePageAppearance(null) };
  }

  const imageUrl = String(raw?.imageUrl || "").trim();
  if (imageUrl && !isSafeHttpsImageUrl(imageUrl)) {
    errors.push("admin.appearance.imageUnsafe");
  }
  if (imageUrl.length > APPEARANCE_IMAGE_URL_MAX) {
    errors.push("admin.appearance.imageUnsafe");
  }
  const overlay = Number(raw?.overlay);
  if (raw?.overlay != null && raw?.overlay !== "" && !Number.isFinite(overlay)) {
    errors.push("admin.appearance.overlayInvalid");
  }
  if (Number.isFinite(overlay) && (overlay < APPEARANCE_OVERLAY_MIN || overlay > APPEARANCE_OVERLAY_MAX)) {
    errors.push("admin.appearance.overlayInvalid");
  }

  const appearance = sanitizePageAppearance(raw);
  if (appearance.enabled && !appearance.imageUrl) {
    errors.push("admin.appearance.imageRequired");
  }

  return {
    ok: errors.length === 0,
    errors,
    appearance,
  };
}

export function validateAppearanceImageFile(file) {
  if (!file) {
    return { ok: false, reason: "admin.appearance.imageRequired" };
  }
  if (!APPEARANCE_IMAGE_TYPES.includes(file.type)) {
    return { ok: false, reason: "admin.appearance.imageType" };
  }
  if (file.size > APPEARANCE_IMAGE_MAX_BYTES) {
    return { ok: false, reason: "admin.appearance.imageTooLarge" };
  }
  return { ok: true, reason: null };
}

export function buildPageAppearanceWrite(raw, adminUid, now = new Date()) {
  const item = sanitizePageAppearance(raw);
  return {
    enabled: item.enabled === true,
    imageUrl: item.imageUrl,
    overlay: item.overlay,
    title: item.title,
    subtitle: item.subtitle,
    updatedAt: now,
    updatedBy: String(adminUid || ""),
  };
}

export function resetPageAppearanceWrite(adminUid, now = new Date()) {
  return buildPageAppearanceWrite(
    { ...DEFAULT_PAGE_APPEARANCE, _fallback: false },
    adminUid,
    now
  );
}
