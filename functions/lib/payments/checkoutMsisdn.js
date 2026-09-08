import { normalizeTanzaniaMsisdn } from "./tanzaniaPhone.js";

/**
 * Resolve the payer MSISDN for Pay-to-Connect from trusted server-side
 * tenant profile data only. Client-supplied phone fields are ignored.
 */
export function resolveServerCheckoutMsisdn({
  tenantProfile = null,
  clientInput = {},
} = {}) {
  void clientInput?.phone;
  void clientInput?.phoneNumber;
  void clientInput?.msisdn;
  void clientInput?.mobile;
  void clientInput?.whatsapp;
  void clientInput?.contact;

  const serverPhone = String(tenantProfile?.phone || "").trim();
  if (!serverPhone) {
    return {
      ok: false,
      reason: "PHONE_REQUIRED",
      msisdn: "",
    };
  }

  const normalized = normalizeTanzaniaMsisdn(serverPhone);
  if (!normalized.ok) {
    return {
      ok: false,
      reason: "INVALID_PHONE",
      msisdn: "",
    };
  }

  return {
    ok: true,
    reason: null,
    msisdn: normalized.msisdn,
  };
}
