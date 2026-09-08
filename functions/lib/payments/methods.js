import { PAYMENT_METHODS } from "./constants.js";

const METHOD_ALIASES = {
  mpesa: "mpesa",
  "m-pesa": "mpesa",
  "m pesa": "mpesa",
  "vodacom m-pesa": "mpesa",
  "vodacom mpesa": "mpesa",
  "vodacom m pesa": "mpesa",
  airtel: "airtel",
  "airtel money": "airtel",
  mixx: "mixx",
  "mixx by yas": "mixx",
  yas: "mixx",
  tigo: "mixx",
  "tigo pesa": "mixx",
  "tigo-pesa": "mixx",
  halopesa: "halopesa",
  "halo pesa": "halopesa",
  halo: "halopesa",
  card: "card",
  visa: "card",
  mastercard: "card",
  unknown: "unknown",
};

export function normalizePaymentMethod(value) {
  const key = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ");
  if (!key) {
    return "unknown";
  }
  const mapped = METHOD_ALIASES[key];
  if (mapped) {
    return mapped;
  }
  return PAYMENT_METHODS.includes(key) ? key : "unknown";
}
