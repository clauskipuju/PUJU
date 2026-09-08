const TZ_MOBILE = /^255[67]\d{8}$/;

export function normalizeTanzaniaMsisdn(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return { ok: false, reason: "phone_required", msisdn: "" };
  }

  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) {
    digits = digits.slice(1);
  }
  digits = digits.replace(/\D/g, "");

  if (digits.startsWith("0") && digits.length === 10) {
    digits = `255${digits.slice(1)}`;
  }

  if (!TZ_MOBILE.test(digits)) {
    return { ok: false, reason: "invalid_phone", msisdn: "" };
  }

  return { ok: true, reason: null, msisdn: digits };
}
