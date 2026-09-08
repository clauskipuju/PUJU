import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import {
  PAYMENT_SETTINGS_COLLECTION,
  PAYMENT_SETTINGS_DOC,
} from "../../../functions/lib/payments/constants.js";
import {
  DEFAULT_PAYMENT_SETTINGS,
  sanitizePublicPaymentSettings,
} from "../../../functions/lib/payments/settings.js";

export async function loadPublicPaymentSettings() {
  const snap = await getDoc(
    doc(db, PAYMENT_SETTINGS_COLLECTION, PAYMENT_SETTINGS_DOC)
  );
  if (!snap.exists()) {
    return { ...DEFAULT_PAYMENT_SETTINGS };
  }
  return sanitizePublicPaymentSettings(snap.data());
}
