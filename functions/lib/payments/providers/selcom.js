import { PROVIDER_UNAVAILABLE } from "../constants.js";
import { inspectSelcomSecrets } from "../secrets.js";
import { providerTimeoutResult, normalizeProviderResult } from "../status.js";
import {
  buildSelcomAuthHeaders,
  resolveSelcomBaseUrl,
} from "./selcomAuth.js";
import { mapSelcomStatus, sanitizeSelcomWebhookPayload } from "./selcomStatus.js";

export const SELCOM_COLLECTION_UNAVAILABLE = {
  status: "UNAVAILABLE",
  reason: "SELCOM_COLLECTION_API_NOT_DOCUMENTED",
};

export const SELCOM_REFUND_UNAVAILABLE = {
  status: "UNAVAILABLE",
  reason: "SELCOM_REFUND_NOT_DOCUMENTED",
};

export const SELCOM_WALLET_DESTINATIONS = {
  mpesa: "MPESA",
  airtel: "AIRTELMONEY",
  mixx: "MIXXBYYAS",
  halopesa: "HALOPESA",
};

export function listSelcomCollectionMethods() {
  return [];
}

export function createSelcomProvider({
  env = {},
  fetchImpl = globalThis.fetch,
} = {}) {
  const secrets = inspectSelcomSecrets(env);
  const base = resolveSelcomBaseUrl(env);
  const configured = secrets.configured && base.ok;

  async function signedGet(path, fields) {
    if (!configured) {
      return { ...PROVIDER_UNAVAILABLE };
    }
    const headers = buildSelcomAuthHeaders({
      apiKey: secrets.values.SELCOM_API_KEY,
      privateKeyPem: secrets.values.SELCOM_PRIVATE_KEY,
      fields,
    });
    const query = new URLSearchParams(fields).toString();
    const url = `${base.baseUrl}${path}?${query}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetchImpl(url, {
        method: "GET",
        headers: {
          "api-key": headers["api-key"],
          timestamp: headers.timestamp,
          digest: headers.digest,
          "signed-fields": headers["signed-fields"],
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => null);
      if (!payload || typeof payload !== "object") {
        return normalizeProviderResult(null);
      }
      return mapSelcomStatus({
        result: payload.result,
        resultcode: payload.resultcode,
        dataStatus: payload.data?.status,
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        return providerTimeoutResult();
      }
      return normalizeProviderResult(null);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: "selcom",
    configured,
    canCollect: false,
    environment: "sandbox",
    async createCheckout() {
      return { ...SELCOM_COLLECTION_UNAVAILABLE };
    },
    async verifyWebhook({ body } = {}) {
      if (!configured) {
        return { ok: false, ...PROVIDER_UNAVAILABLE };
      }
      const parsed = sanitizeSelcomWebhookPayload(body);
      if (!parsed.ok) {
        return { ok: false, reason: parsed.reason };
      }
      return {
        ok: true,
        reason: null,
        merchantRef: parsed.merchantRef,
        providerRef: parsed.providerRef,
        status: parsed.incomingStatus,
        rawStatus: parsed.rawStatus,
        amount: parsed.amount,
      };
    },
    async queryStatus(payment) {
      if (!configured) {
        return { ...PROVIDER_UNAVAILABLE };
      }
      const transId = String(payment?.merchantRef || payment?.providerRef || "").trim();
      if (!transId) {
        return { status: "PENDING", reason: "MALFORMED_PROVIDER_RESPONSE", rawStatus: "" };
      }
      const mapped = await signedGet("/v1/transaction/query", { transId });
      return {
        ...mapped,
        providerRef: payment?.providerRef || "",
      };
    },
    async refund() {
      return { ...SELCOM_REFUND_UNAVAILABLE };
    },
  };
}
