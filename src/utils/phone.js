/**
 * Normalize a phone number for tel: links.
 */
export function formatPhoneForTel(phone) {
  if (!phone) {
    return "";
  }

  const digits = phone.toString().replace(/[^\d+]/g, "");

  if (!digits) {
    return "";
  }

  return digits.startsWith("+") ? digits : digits;
}

export function isSafeTelHref(phone) {
  const formatted = formatPhoneForTel(phone);
  return Boolean(formatted) && /^\+?\d{7,15}$/.test(formatted);
}

export function isSafeMailtoAddress(email) {
  const value = String(email || "").trim();
  if (!value || /[\r\n,]/.test(value)) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * Normalize a Tanzania phone number for WhatsApp wa.me links.
 */
export function formatPhoneForWhatsApp(phone) {
  if (!phone) {
    return "";
  }

  let normalized = phone
    .toString()
    .replace(/\D/g, "");

  if (!normalized) {
    return "";
  }

  if (normalized.startsWith("0")) {
    normalized = `255${normalized.substring(1)}`;
  }

  if (normalized.startsWith("255")) {
    return normalized;
  }

  return normalized;
}

/**
 * Resolve the best contact phone from a house offer document.
 */
export function resolveOfferContactPhone(offer) {
  if (!offer) {
    return "";
  }

  const candidates = [
    offer.ownerPhone,
    offer.ownerWhatsApp,
    offer.housePhone,
    offer.houseWhatsApp,
  ];

  for (const candidate of candidates) {
    const formatted = formatPhoneForTel(candidate);

    if (formatted) {
      return candidate.toString().trim();
    }
  }

  return "";
}

/**
 * Resolve WhatsApp-specific phone, falling back to call phone.
 */
export function resolveOfferWhatsAppPhone(offer) {
  if (!offer) {
    return "";
  }

  const candidates = [
    offer.ownerWhatsApp,
    offer.ownerPhone,
    offer.houseWhatsApp,
    offer.housePhone,
  ];

  for (const candidate of candidates) {
    const formatted = formatPhoneForWhatsApp(candidate);

    if (formatted) {
      return candidate.toString().trim();
    }
  }

  return "";
}
