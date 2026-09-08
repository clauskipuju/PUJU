import { PAYMENT_SYSTEM_DEFAULTS, PROVIDER_UNAVAILABLE } from "../constants.js";
import { inspectClickpesaSecrets } from "../secrets.js";
import { providerTimeoutResult } from "../status.js";
import { normalizeTanzaniaMsisdn } from "../tanzaniaPhone.js";
import { evaluateClickpesaLiveGate } from "./clickpesaLiveGate.js";
import {
  buildClickpesaAuthorizedHeaders,
  buildClickpesaGenerateTokenHeaders,
  buildClickpesaQueryPaymentUrl,
  CLICKPESA_DOCUMENTED_PRODUCTION_BASE,
  CLICKPESA_GENERATE_TOKEN_PATH,
  CLICKPESA_INITIATE_USSD_PATH,
  CLICKPESA_PREVIEW_USSD_PATH,
  CLICKPESA_TOKEN_REFRESH_MARGIN_MS,
  CLICKPESA_TOKEN_TTL_MS,
  clickpesaUrl,
  createClickpesaOrderReference,
  sanitizeClickpesaOrderReference,
} from "./clickpesaAuth.js";
import {
  createClickpesaPayloadChecksum,
  validateClickpesaChecksum,
} from "./clickpesaChecksum.js";
import {
  mapClickpesaHttpError,
  mapClickpesaInitiateResult,
  mapClickpesaPreviewResult,
  mapClickpesaQueryResult,
  mapClickpesaTokenResponse,
  sanitizeClickpesaWebhookPayload,
} from "./clickpesaStatus.js";

export const CLICKPESA_LIVE_API_DISABLED = {
  status: "UNAVAILABLE",
  reason: "CLICKPESA_LIVE_API_DISABLED",
};

export const CLICKPESA_SANDBOX_UNAVAILABLE = CLICKPESA_LIVE_API_DISABLED;

export const CLICKPESA_REFUND_UNAVAILABLE = {
  status: "UNAVAILABLE",
  reason: "CLICKPESA_REFUND_API_NOT_DOCUMENTED",
};

const REQUEST_TIMEOUT_MS = 8000;

export function listClickpesaCollectionMethods() {
  return [];
}

function gatedBlockResult(gate) {
  if (gate.reasons.includes("CLICKPESA_CREDENTIALS_MISSING")) {
    return { ...PROVIDER_UNAVAILABLE };
  }
  return { ...CLICKPESA_LIVE_API_DISABLED };
}

function attachChecksum(payload, checksumKey) {
  const body = { ...payload };
  if (!checksumKey) {
    return body;
  }
  body.checksum = createClickpesaPayloadChecksum(checksumKey, body);
  return body;
}

async function parseJson(response) {
  return response.json().catch(() => null);
}

export function createClickpesaProvider({
  env = {},
  fetchImpl = globalThis.fetch,
  settings = PAYMENT_SYSTEM_DEFAULTS,
  now = () => Date.now(),
} = {}) {
  const secrets = inspectClickpesaSecrets(env);
  const configured = secrets.configured;
  // canCollect = credentials present (webhook / readiness). Live outbound
  // HTTP still requires evaluateClickpesaLiveGate in each API method.
  let cachedToken = "";
  let tokenExpiresAt = 0;

  async function request(url, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetchImpl(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (error?.name === "AbortError") {
        return { timeout: true };
      }
      return { networkError: true };
    } finally {
      clearTimeout(timer);
    }
  }

  async function generateToken() {
    const live = evaluateClickpesaLiveGate({ env, settings });
    if (!live.allowed) {
      return { ok: false, ...gatedBlockResult(live) };
    }
    if (cachedToken && now() < tokenExpiresAt) {
      return { ok: true, reason: null, token: cachedToken };
    }

    const headers = buildClickpesaGenerateTokenHeaders({
      clientId: secrets.values.CLICKPESA_CLIENT_ID,
      apiKey: secrets.values.CLICKPESA_API_KEY,
    });
    if (!headers.ok) {
      return { ok: false, status: "UNAVAILABLE", reason: headers.reason, token: "" };
    }

    const response = await request(clickpesaUrl(CLICKPESA_GENERATE_TOKEN_PATH), {
      method: "POST",
      headers: {
        ...headers.headers,
        Accept: "application/json",
      },
    });
    if (response?.timeout) {
      return { ok: false, ...providerTimeoutResult(), token: "" };
    }
    if (response?.networkError || !response) {
      return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE", token: "" };
    }

    const payload = await parseJson(response);
    const mapped = mapClickpesaTokenResponse(payload, response.status);
    if (!mapped.ok) {
      return mapped;
    }
    cachedToken = mapped.token;
    tokenExpiresAt = now() + CLICKPESA_TOKEN_TTL_MS - CLICKPESA_TOKEN_REFRESH_MARGIN_MS;
    return mapped;
  }

  async function authorizedJson(method, url, body) {
    const token = await generateToken();
    if (!token.ok) {
      return {
        ok: false,
        status: token.status || "UNAVAILABLE",
        reason: token.reason,
        rawStatus: token.rawStatus || "",
      };
    }
    const auth = buildClickpesaAuthorizedHeaders(token.token);
    if (!auth.ok) {
      return { ok: false, status: "UNAVAILABLE", reason: auth.reason };
    }

    const init = {
      method,
      headers: {
        ...auth.headers,
        Accept: "application/json",
      },
    };
    if (body) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    const response = await request(url, init);
    if (response?.timeout) {
      return { ok: false, ...providerTimeoutResult() };
    }
    if (response?.networkError || !response) {
      return { ok: false, reason: "MALFORMED_PROVIDER_RESPONSE" };
    }
    const payload = await parseJson(response);
    if (response.status < 200 || response.status >= 300) {
      return { ok: false, httpStatus: response.status, payload };
    }
    return { ok: true, payload, httpStatus: response.status };
  }

  async function previewUssdPush(input = {}) {
    const live = evaluateClickpesaLiveGate({ env, settings });
    if (!live.allowed) {
      return { ok: false, ...gatedBlockResult(live) };
    }

    const orderReference = sanitizeClickpesaOrderReference(
      input.orderReference || createClickpesaOrderReference()
    );
    if (!orderReference) {
      return { ok: false, reason: "VALIDATION_FAILED" };
    }

    const payload = {
      amount: String(input.amount ?? ""),
      orderReference,
      currency: "TZS",
    };
    if (input.phoneNumber) {
      const phone = normalizeTanzaniaMsisdn(input.phoneNumber);
      if (!phone.ok) {
        return { ok: false, status: "FAILED", reason: "INVALID_PHONE" };
      }
      payload.phoneNumber = phone.msisdn;
    }
    if (input.fetchSenderDetails === true) {
      payload.fetchSenderDetails = true;
    }

    const result = await authorizedJson(
      "POST",
      clickpesaUrl(CLICKPESA_PREVIEW_USSD_PATH),
      attachChecksum(payload, secrets.values.CLICKPESA_CHECKSUM_KEY)
    );
    if (!result.ok) {
      if (result.reason === "PROVIDER_TIMEOUT" || result.reason === "MALFORMED_PROVIDER_RESPONSE") {
        return result;
      }
      if (result.reason === "AUTHENTICATION_FAILED" || result.status === "UNAVAILABLE") {
        return result;
      }
      return { ok: false, ...mapClickpesaHttpError(result) };
    }
    const mapped = mapClickpesaPreviewResult(result.payload);
    return { ...mapped, orderReference };
  }

  async function initiateUssdPush(input = {}) {
    const live = evaluateClickpesaLiveGate({ env, settings });
    if (!live.allowed) {
      return { ...gatedBlockResult(live) };
    }

    const phone = normalizeTanzaniaMsisdn(input.phoneNumber);
    if (!phone.ok) {
      return { status: "FAILED", reason: "INVALID_PHONE", rawStatus: "" };
    }
    const orderReference = sanitizeClickpesaOrderReference(
      input.orderReference || createClickpesaOrderReference()
    );
    if (!orderReference) {
      return { status: "FAILED", reason: "VALIDATION_FAILED", rawStatus: "" };
    }

    const payload = attachChecksum(
      {
        amount: String(input.amount ?? ""),
        orderReference,
        phoneNumber: phone.msisdn,
        currency: "TZS",
      },
      secrets.values.CLICKPESA_CHECKSUM_KEY
    );

    const result = await authorizedJson(
      "POST",
      clickpesaUrl(CLICKPESA_INITIATE_USSD_PATH),
      payload
    );
    if (!result.ok) {
      if (result.reason === "PROVIDER_TIMEOUT") {
        return result;
      }
      if (result.reason === "AUTHENTICATION_FAILED" || result.status === "UNAVAILABLE") {
        return {
          status: result.status || "UNAVAILABLE",
          reason: result.reason,
          rawStatus: result.rawStatus || "",
        };
      }
      if (result.reason === "MALFORMED_PROVIDER_RESPONSE") {
        return {
          status: "PENDING",
          reason: "MALFORMED_PROVIDER_RESPONSE",
          rawStatus: "",
        };
      }
      return mapClickpesaHttpError(result);
    }
    return mapClickpesaInitiateResult(result.payload);
  }

  return {
    name: "clickpesa",
    configured,
    canCollect: configured,
    environment: "production",
    generateToken,
    previewUssdPush,
    initiateUssdPush,
    async createCheckout(input = {}) {
      const live = evaluateClickpesaLiveGate({ env, settings });
      if (!live.allowed) {
        return gatedBlockResult(live);
      }
      const preview = await previewUssdPush(input);
      if (!preview.ok) {
        return {
          status: preview.status || "FAILED",
          reason: preview.reason || "VALIDATION_FAILED",
          rawStatus: preview.rawStatus || "",
        };
      }
      return initiateUssdPush({
        ...input,
        orderReference: preview.orderReference,
      });
    },
    async verifyWebhook({ body } = {}) {
      if (!configured) {
        return { ok: false, ...PROVIDER_UNAVAILABLE };
      }
      const checksum = validateClickpesaChecksum({
        checksumKey: secrets.values.CLICKPESA_CHECKSUM_KEY,
        payload: body && typeof body === "object" ? body : {},
        receivedChecksum: body?.checksum,
      });
      if (!checksum.ok) {
        return { ok: false, reason: checksum.reason };
      }
      const parsed = sanitizeClickpesaWebhookPayload(body);
      if (!parsed.ok) {
        return { ok: false, reason: parsed.reason };
      }
      return {
        ok: true,
        reason: null,
        merchantRef: parsed.merchantRef,
        providerRef: parsed.providerRef,
        status: parsed.status,
        rawStatus: parsed.rawStatus,
        amount: parsed.amount,
        currency: parsed.currency,
        event: parsed.event,
      };
    },
    async queryStatus(payment = {}) {
      const live = evaluateClickpesaLiveGate({ env, settings });
      if (!live.allowed) {
        return gatedBlockResult(live);
      }
      const orderReference = String(
        payment.orderReference || payment.merchantRef || payment.paymentId || ""
      ).trim();
      const url = buildClickpesaQueryPaymentUrl(orderReference);
      if (!url.ok) {
        return {
          status: "PENDING",
          reason: "MALFORMED_PROVIDER_RESPONSE",
          rawStatus: "",
        };
      }
      const result = await authorizedJson("GET", url.url);
      if (!result.ok) {
        if (result.reason === "PROVIDER_TIMEOUT") {
          return result;
        }
        if (result.reason === "AUTHENTICATION_FAILED" || result.status === "UNAVAILABLE") {
          return {
            status: result.status || "UNAVAILABLE",
            reason: result.reason,
            rawStatus: result.rawStatus || "",
          };
        }
        if (result.reason === "MALFORMED_PROVIDER_RESPONSE") {
          return {
            status: "PENDING",
            reason: "MALFORMED_PROVIDER_RESPONSE",
            rawStatus: "",
          };
        }
        return mapClickpesaHttpError(result);
      }
      return mapClickpesaQueryResult(result.payload);
    },
    async refund() {
      return { ...CLICKPESA_REFUND_UNAVAILABLE };
    },
    mapQueryResult: mapClickpesaQueryResult,
    productionBaseUrl: CLICKPESA_DOCUMENTED_PRODUCTION_BASE,
  };
}
