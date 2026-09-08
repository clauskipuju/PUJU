import {
  evaluateProtectedContactAccess,
  isListingPublisherRole,
} from "./contactAccess.js";
import { DEFAULT_PAYMENT_SETTINGS, sanitizePublicPaymentSettings } from "./settings.js";
import { toMillis } from "./subscription.js";

function lockedResponse(settings, expiresAt = null) {
  const publicSettings = sanitizePublicPaymentSettings(settings);
  return {
    locked: true,
    price: publicSettings.monthlyPrice,
    currency: publicSettings.currency,
    periodDays: publicSettings.periodDays,
    acceptingPayments: publicSettings.acceptingPayments,
    expiresAt,
  };
}

function unlockedResponse(phone, whatsapp) {
  return {
    locked: false,
    phone: String(phone || "").trim(),
    whatsapp: String(whatsapp || "").trim(),
  };
}

export function resolveStoredListingContact(listingContact, house) {
  // Prefer listingContacts. House fields are a temporary Admin-SDK fallback
  // for authorized reveal during migration; public house reads no longer
  // expose these keys to clients.
  return {
    phone: String(listingContact?.phone || house?.phone || "").trim(),
    whatsapp: String(
      listingContact?.whatsapp || house?.whatsapp || house?.phone || ""
    ).trim(),
  };
}

export function evaluateListingContactAccess({
  settings = DEFAULT_PAYMENT_SETTINGS,
  house = null,
  listingContact = null,
  caller = null,
  nowMs = Date.now(),
  clientInput = {},
} = {}) {
  const publicSettings = sanitizePublicPaymentSettings(settings);
  // Ignore client-supplied contact payloads. Only server-loaded documents
  // may contribute phone/whatsapp after authorization.
  void clientInput?.phone;
  void clientInput?.whatsapp;
  void clientInput?.phoneNumber;
  void clientInput?.contactNumber;
  void clientInput?.contact;
  void clientInput?.mobile;
  void clientInput?.email;
  const contact = resolveStoredListingContact(listingContact, house);
  const listingId = String(house?.id || clientInput.houseId || "").trim();
  const decision = evaluateProtectedContactAccess({
    caller,
    house,
    listingId,
    clientInput,
    nowMs,
  });
  const expiresAt = decision.entitlement?.expiresAt
    ? toMillis(decision.entitlement.expiresAt)
    : null;

  if (!house) {
    return lockedResponse(publicSettings, expiresAt);
  }

  if (decision.allowed) {
    return unlockedResponse(contact.phone, contact.whatsapp);
  }

  if (isListingPublisherRole(caller?.role)) {
    return lockedResponse(publicSettings, expiresAt);
  }

  if (!publicSettings.enforcementEnabled) {
    return unlockedResponse(contact.phone, contact.whatsapp);
  }

  return lockedResponse(publicSettings, expiresAt);
}

export function assertLockedResponseHasNoContact(result) {
  if (!result?.locked) {
    return true;
  }
  return (
    !("phone" in result) &&
    !("whatsapp" in result) &&
    !("email" in result) &&
    result.phone == null &&
    result.whatsapp == null &&
    result.email == null
  );
}
