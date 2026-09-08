import { hasAdminClaim } from "../moderation/adminAuth.js";
import { isPubliclyVisibleListing } from "../moderation/listingModeration.js";
import { toListingDate } from "../listingDisplay.js";
import { omitSensitiveContactFromListing } from "../payments/listingContacts.js";

export const CMS_HOME_DOC = "home";
export const CMS_HOME_DRAFT_DOC = "homeDraft";
export const CMS_ANNOUNCEMENT_DOC = "announcement";
export const CMS_ANNOUNCEMENT_DRAFT_DOC = "announcementDraft";
export const CMS_FEATURED_DOC = "featuredProperties";
export const CMS_COLLECTION = "appConfig";
export const ADS_COLLECTION = "advertisements";

export const MAX_FEATURED_HOUSES = 12;
export const MAX_HOME_ADS = 2;
export const HERO_TITLE_MAX = 80;
export const HERO_SUBTITLE_MAX = 220;
export const ANNOUNCEMENT_TITLE_MAX = 80;
export const ANNOUNCEMENT_MESSAGE_MAX = 300;
export const AD_TITLE_MAX = 80;
export const AD_DESCRIPTION_MAX = 220;
export const AD_BUTTON_MAX = 40;
export const URL_MAX = 500;

export const ANNOUNCEMENT_TYPES = ["info", "success", "warning", "important"];
export const AD_PLACEMENTS = ["hero_banner", "home_banner", "announcement_card"];

const BLOCKED_URL_SCHEMES = /^(javascript|data|vbscript|file):/i;

export const DEFAULT_HOME_CONFIG = {
  heroEnabled: true,
  heroTitleEn: "",
  heroTitleSw: "",
  heroSubtitleEn: "",
  heroSubtitleSw: "",
  featuredEnabled: true,
  latestEnabled: true,
  announcementEnabled: true,
  updatedAt: null,
  updatedBy: "",
};

export const DEFAULT_ANNOUNCEMENT = {
  enabled: false,
  titleEn: "",
  titleSw: "",
  messageEn: "",
  messageSw: "",
  type: "info",
  startAt: null,
  endAt: null,
  updatedAt: null,
  updatedBy: "",
};

export const DEFAULT_FEATURED = {
  houseIds: [],
  enabled: true,
  updatedAt: null,
  updatedBy: "",
};

export function canWriteCms({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function canDeleteCms({ tokenResult } = {}) {
  return hasAdminClaim(tokenResult);
}

export function clampText(value, max) {
  return String(value || "").slice(0, max);
}

export function pickLocalized(record, field, language = "sw") {
  const isEn = language === "en";
  const primary = String(record?.[`${field}${isEn ? "En" : "Sw"}`] || "").trim();
  const fallback = String(record?.[`${field}${isEn ? "Sw" : "En"}`] || "").trim();
  return primary || fallback || "";
}

export function isSafeHttpsUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > URL_MAX) {
    return false;
  }
  if (BLOCKED_URL_SCHEMES.test(raw)) {
    return false;
  }
  if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith("/") || raw.startsWith("\\")) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isSafeHttpsImageUrl(value) {
  if (!String(value || "").trim()) {
    return true;
  }
  return isSafeHttpsUrl(value);
}

export function isWithinSchedule(startAt, endAt, now = new Date()) {
  const current = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (Number.isNaN(current)) {
    return false;
  }
  const start = toListingDate(startAt);
  const end = toListingDate(endAt);
  if (start && current < start.getTime()) {
    return false;
  }
  if (end && current > end.getTime()) {
    return false;
  }
  return true;
}

export function sanitizeHomeConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_HOME_CONFIG, _fallback: true };
  }

  return {
    heroEnabled: raw.heroEnabled !== false,
    heroTitleEn: clampText(raw.heroTitleEn, HERO_TITLE_MAX),
    heroTitleSw: clampText(raw.heroTitleSw, HERO_TITLE_MAX),
    heroSubtitleEn: clampText(raw.heroSubtitleEn, HERO_SUBTITLE_MAX),
    heroSubtitleSw: clampText(raw.heroSubtitleSw, HERO_SUBTITLE_MAX),
    featuredEnabled: raw.featuredEnabled !== false,
    latestEnabled: raw.latestEnabled !== false,
    announcementEnabled: raw.announcementEnabled !== false,
    updatedAt: raw.updatedAt || null,
    updatedBy: String(raw.updatedBy || ""),
    _fallback: false,
  };
}

export function sanitizeAnnouncement(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_ANNOUNCEMENT, _fallback: true };
  }

  return {
    enabled: raw.enabled === true,
    titleEn: clampText(raw.titleEn, ANNOUNCEMENT_TITLE_MAX),
    titleSw: clampText(raw.titleSw, ANNOUNCEMENT_TITLE_MAX),
    messageEn: clampText(raw.messageEn, ANNOUNCEMENT_MESSAGE_MAX),
    messageSw: clampText(raw.messageSw, ANNOUNCEMENT_MESSAGE_MAX),
    type: ANNOUNCEMENT_TYPES.includes(raw.type) ? raw.type : "info",
    startAt: raw.startAt || null,
    endAt: raw.endAt || null,
    updatedAt: raw.updatedAt || null,
    updatedBy: String(raw.updatedBy || ""),
    _fallback: false,
  };
}

export function sanitizeFeatured(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_FEATURED, _fallback: true };
  }

  const houseIds = Array.isArray(raw.houseIds)
    ? [...new Set(raw.houseIds.map((id) => String(id || "").trim()).filter(Boolean))].slice(
        0,
        MAX_FEATURED_HOUSES
      )
    : [];

  return {
    houseIds,
    enabled: raw.enabled !== false,
    updatedAt: raw.updatedAt || null,
    updatedBy: String(raw.updatedBy || ""),
    _fallback: false,
  };
}

export function sanitizeAdvertisement(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const targetUrl = String(raw.targetUrl || "").trim();
  const imageUrl = String(raw.imageUrl || "").trim();
  if (targetUrl && !isSafeHttpsUrl(targetUrl)) {
    return null;
  }
  if (imageUrl && !isSafeHttpsImageUrl(imageUrl)) {
    return null;
  }

  const priority = Number(raw.priority);
  return {
    id: raw.id || "",
    titleEn: clampText(raw.titleEn, AD_TITLE_MAX),
    titleSw: clampText(raw.titleSw, AD_TITLE_MAX),
    descriptionEn: clampText(raw.descriptionEn, AD_DESCRIPTION_MAX),
    descriptionSw: clampText(raw.descriptionSw, AD_DESCRIPTION_MAX),
    imageUrl,
    buttonTextEn: clampText(raw.buttonTextEn, AD_BUTTON_MAX),
    buttonTextSw: clampText(raw.buttonTextSw, AD_BUTTON_MAX),
    targetUrl,
    enabled: raw.enabled === true,
    startAt: raw.startAt || null,
    endAt: raw.endAt || null,
    priority: Number.isFinite(priority) ? Math.max(0, Math.min(100, Math.round(priority))) : 0,
    placement: AD_PLACEMENTS.includes(raw.placement) ? raw.placement : "home_banner",
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
    createdBy: "",
  };
}

export function publicAdvertisementView(ad) {
  if (!ad) {
    return null;
  }
  const { createdBy, ...safe } = ad;
  return safe;
}

export function resolveHomeSections(config) {
  const sanitized = sanitizeHomeConfig(config);
  const hero = sanitized.heroEnabled;
  const featured = sanitized.featuredEnabled;
  const latest = sanitized.latestEnabled;
  const announcement = sanitized.announcementEnabled;
  const allOff = !hero && !featured && !latest && !announcement;

  if (allOff) {
    return {
      hero: true,
      featured: false,
      latest: false,
      announcement: false,
      forcedFallback: true,
    };
  }

  return {
    hero,
    featured,
    latest,
    announcement,
    forcedFallback: false,
  };
}

export function heroCopy(config, language, t) {
  const sections = resolveHomeSections(config);
  if (sections.forcedFallback) {
    return {
      title: t("home.cmsFallback"),
      subtitle: t("home.cmsFallbackSubtitle"),
    };
  }

  const sanitized = sanitizeHomeConfig(config);
  const title = pickLocalized(sanitized, "heroTitle", language);
  const subtitle = pickLocalized(sanitized, "heroSubtitle", language);
  return {
    title: title || t("home.heroTitle"),
    subtitle: subtitle || t("home.heroSubtitle"),
  };
}

export function isAnnouncementActive(announcement, now = new Date()) {
  const item = sanitizeAnnouncement(announcement);
  if (!item.enabled || item._fallback) {
    return false;
  }
  const title = pickLocalized(item, "title", "en") || pickLocalized(item, "title", "sw");
  const message = pickLocalized(item, "message", "en") || pickLocalized(item, "message", "sw");
  if (!title && !message) {
    return false;
  }
  return isWithinSchedule(item.startAt, item.endAt, now);
}

export function isAdvertisementActive(ad, now = new Date()) {
  const item = sanitizeAdvertisement(ad);
  if (!item || !item.enabled) {
    return false;
  }
  const title = pickLocalized(item, "title", "en") || pickLocalized(item, "title", "sw");
  if (!title) {
    return false;
  }
  if (!isSafeHttpsUrl(item.targetUrl)) {
    return false;
  }
  return isWithinSchedule(item.startAt, item.endAt, now);
}

export function selectVisibleAds(ads = [], now = new Date(), limit = MAX_HOME_ADS) {
  return [...(ads || [])]
    .map((ad) => sanitizeAdvertisement(ad))
    .filter((ad) => isAdvertisementActive(ad, now))
    .sort((a, b) => {
      const byPriority = (b.priority || 0) - (a.priority || 0);
      if (byPriority !== 0) {
        return byPriority;
      }
      const bTime = toListingDate(b.createdAt)?.getTime() || 0;
      const aTime = toListingDate(a.createdAt)?.getTime() || 0;
      return bTime - aTime;
    })
    .slice(0, limit)
    .map(publicAdvertisementView);
}

export function canFeatureHouse(house) {
  return Boolean(house?.id) && isPubliclyVisibleListing(house);
}

export function selectFeaturedHouses(houses = [], houseIds = [], { max = MAX_FEATURED_HOUSES } = {}) {
  const byId = new Map((houses || []).map((house) => [house.id, house]));
  const ordered = [];
  for (const id of (houseIds || []).slice(0, max)) {
    const house = byId.get(id);
    if (!canFeatureHouse(house)) {
      continue;
    }
    ordered.push(omitSensitiveContactFromListing(house));
  }
  return ordered;
}

export function addFeaturedHouseId(houseIds, house) {
  if (!canFeatureHouse(house)) {
    return { ok: false, messageKey: "admin.cms.featureNotApproved", houseIds };
  }
  const next = [...(houseIds || [])];
  if (next.includes(house.id)) {
    return { ok: false, messageKey: "admin.cms.featureDuplicate", houseIds };
  }
  if (next.length >= MAX_FEATURED_HOUSES) {
    return { ok: false, messageKey: "admin.cms.featureMax", houseIds };
  }
  return { ok: true, messageKey: null, houseIds: [...next, house.id] };
}

export function removeFeaturedHouseId(houseIds, houseId) {
  return (houseIds || []).filter((id) => id !== houseId);
}

export function moveFeaturedHouseId(houseIds, index, direction) {
  const next = [...(houseIds || [])];
  const target = index + direction;
  if (target < 0 || target >= next.length) {
    return next;
  }
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function lengthError(value, min, max, messageKey) {
  const text = String(value || "").trim();
  if (text.length < min || text.length > max) {
    return messageKey;
  }
  return null;
}

export function validateHomeConfig(config, { publishing = false } = {}) {
  const item = sanitizeHomeConfig(config);
  const errors = [];
  if (!publishing) {
    return { ok: true, errors, config: item };
  }
  if (item.heroEnabled) {
    const title = item.heroTitleEn.trim() || item.heroTitleSw.trim();
    const subtitle = item.heroSubtitleEn.trim() || item.heroSubtitleSw.trim();
    if (lengthError(title, 1, HERO_TITLE_MAX, "admin.cms.heroTitleInvalid")) {
      errors.push("admin.cms.heroTitleInvalid");
    }
    if (lengthError(subtitle, 1, HERO_SUBTITLE_MAX, "admin.cms.heroSubtitleInvalid")) {
      errors.push("admin.cms.heroSubtitleInvalid");
    }
  }
  return { ok: errors.length === 0, errors, config: item };
}

export function validateAnnouncement(announcement, { publishing = false } = {}) {
  const item = sanitizeAnnouncement(announcement);
  const errors = [];
  const start = toListingDate(item.startAt);
  const end = toListingDate(item.endAt);
  if (start && end && start.getTime() > end.getTime()) {
    errors.push("admin.cms.datesInvalid");
  }
  if (publishing && item.enabled) {
    const title = item.titleEn.trim() || item.titleSw.trim();
    const message = item.messageEn.trim() || item.messageSw.trim();
    if (lengthError(title, 1, ANNOUNCEMENT_TITLE_MAX, "admin.cms.announcementTitleInvalid")) {
      errors.push("admin.cms.announcementTitleInvalid");
    }
    if (lengthError(message, 1, ANNOUNCEMENT_MESSAGE_MAX, "admin.cms.announcementMessageInvalid")) {
      errors.push("admin.cms.announcementMessageInvalid");
    }
  }
  return { ok: errors.length === 0, errors, announcement: item };
}

export function validateAdvertisement(ad) {
  const errors = [];
  if (!ad || typeof ad !== "object") {
    return { ok: false, errors: ["admin.cms.adInvalid"] };
  }
  const title = String(ad.titleEn || "").trim() || String(ad.titleSw || "").trim();
  const description =
    String(ad.descriptionEn || "").trim() || String(ad.descriptionSw || "").trim();
  if (lengthError(title, 1, AD_TITLE_MAX, "admin.cms.adTitleInvalid")) {
    errors.push("admin.cms.adTitleInvalid");
  }
  if (lengthError(description, 1, AD_DESCRIPTION_MAX, "admin.cms.adDescriptionInvalid")) {
    errors.push("admin.cms.adDescriptionInvalid");
  }
  if (!isSafeHttpsUrl(ad.targetUrl)) {
    errors.push("admin.cms.urlUnsafe");
  }
  if (!isSafeHttpsImageUrl(ad.imageUrl)) {
    errors.push("admin.cms.imageUrlUnsafe");
  }
  const priority = Number(ad.priority);
  if (!Number.isFinite(priority) || priority < 0 || priority > 100) {
    errors.push("admin.cms.priorityInvalid");
  }
  const start = toListingDate(ad.startAt);
  const end = toListingDate(ad.endAt);
  if (start && end && start.getTime() > end.getTime()) {
    errors.push("admin.cms.datesInvalid");
  }
  const sanitized = errors.length ? null : sanitizeAdvertisement({ ...ad, enabled: ad.enabled === true });
  return { ok: errors.length === 0 && Boolean(sanitized), errors, advertisement: sanitized };
}

export function validateFeatured(featured) {
  const item = sanitizeFeatured(featured);
  if (item.houseIds.length > MAX_FEATURED_HOUSES) {
    return { ok: false, errors: ["admin.cms.featureMax"], featured: item };
  }
  return { ok: true, errors: [], featured: item };
}

export function buildHomeConfigWrite(config, adminUid, now = new Date()) {
  const item = sanitizeHomeConfig(config);
  return {
    heroEnabled: item.heroEnabled,
    heroTitleEn: item.heroTitleEn,
    heroTitleSw: item.heroTitleSw,
    heroSubtitleEn: item.heroSubtitleEn,
    heroSubtitleSw: item.heroSubtitleSw,
    featuredEnabled: item.featuredEnabled,
    latestEnabled: item.latestEnabled,
    announcementEnabled: item.announcementEnabled,
    updatedAt: now,
    updatedBy: adminUid || "",
  };
}

export function buildAnnouncementWrite(announcement, adminUid, now = new Date()) {
  const item = sanitizeAnnouncement(announcement);
  return {
    enabled: item.enabled,
    titleEn: item.titleEn,
    titleSw: item.titleSw,
    messageEn: item.messageEn,
    messageSw: item.messageSw,
    type: item.type,
    startAt: item.startAt,
    endAt: item.endAt,
    updatedAt: now,
    updatedBy: adminUid || "",
  };
}

export function buildFeaturedWrite(featured, adminUid, now = new Date()) {
  const item = sanitizeFeatured(featured);
  return {
    houseIds: item.houseIds,
    enabled: item.enabled,
    updatedAt: now,
    updatedBy: adminUid || "",
  };
}

export function buildAdvertisementWrite(ad, adminUid, now = new Date()) {
  const validated = validateAdvertisement(ad);
  if (!validated.ok) {
    return null;
  }
  const item = validated.advertisement;
  return {
    titleEn: item.titleEn,
    titleSw: item.titleSw,
    descriptionEn: item.descriptionEn,
    descriptionSw: item.descriptionSw,
    imageUrl: item.imageUrl,
    buttonTextEn: item.buttonTextEn,
    buttonTextSw: item.buttonTextSw,
    targetUrl: item.targetUrl,
    enabled: item.enabled,
    startAt: item.startAt,
    endAt: item.endAt,
    priority: item.priority,
    placement: item.placement,
    createdAt: item.createdAt || now,
    updatedAt: now,
    createdBy: adminUid || "",
  };
}

export function homeCmsLoadFailedFallback() {
  return {
    config: sanitizeHomeConfig(null),
    announcement: sanitizeAnnouncement(null),
    featured: sanitizeFeatured(null),
    ads: [],
  };
}
