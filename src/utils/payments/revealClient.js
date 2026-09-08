import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { loadPublicPaymentSettings } from "./settingsClient";
import { revealListingContact } from "./callables";
import { sanitizePublicPaymentSettings } from "../../../functions/lib/payments/settings.js";
import { LISTING_CONTACTS_COLLECTION } from "../../../functions/lib/payments/constants.js";
import { isListingPublisherRole } from "../../../functions/lib/policy.js";

export async function readPublicListingContactFallback(houseId) {
  const id = String(houseId || "").trim();
  if (!id) {
    return { phone: "", whatsapp: "" };
  }

  try {
    const contactSnap = await getDoc(doc(db, LISTING_CONTACTS_COLLECTION, id));
    if (contactSnap.exists()) {
      return {
        phone: String(contactSnap.data()?.phone || "").trim(),
        whatsapp: String(contactSnap.data()?.whatsapp || "").trim(),
      };
    }
  } catch {
    // listingContacts may be unreadable. Do not fall back to houses/{id}
    // because legacy public house documents may still contain phone fields.
  }

  return { phone: "", whatsapp: "" };
}

function lockedFromSettings(settings) {
  return {
    locked: true,
    price: settings.monthlyPrice,
    currency: settings.currency,
    periodDays: settings.periodDays,
    acceptingPayments: settings.acceptingPayments,
    expiresAt: null,
  };
}

export async function resolveListingContactForDisplay({
  houseId,
  fallbackContact = null,
  viewerRole = "",
  isListingOwner = false,
} = {}) {
  const revealed = await revealListingContact({ houseId });
  if (revealed.ok && revealed.data) {
    return { ok: true, data: revealed.data, source: "callable" };
  }

  const settings = sanitizePublicPaymentSettings(
    await loadPublicPaymentSettings()
  );

  if (isListingPublisherRole(viewerRole) && !isListingOwner) {
    return {
      ok: true,
      data: lockedFromSettings(settings),
      source: "publisher-lock",
    };
  }

  if (settings.enforcementEnabled) {
    return {
      ok: true,
      data: lockedFromSettings(settings),
      source: "settings",
    };
  }

  if (isListingOwner) {
    const fallback = {
      phone: String(fallbackContact?.phone || "").trim(),
      whatsapp: String(fallbackContact?.whatsapp || "").trim(),
    };
    if (fallback.phone || fallback.whatsapp) {
      return {
        ok: true,
        data: {
          locked: false,
          phone: fallback.phone,
          whatsapp: fallback.whatsapp,
        },
        source: "owner-fallback",
      };
    }
  }

  const publicContact = await readPublicListingContactFallback(houseId);
  return {
    ok: true,
    data: {
      locked: false,
      phone: publicContact.phone,
      whatsapp: publicContact.whatsapp,
    },
    source: "fallback",
  };
}
