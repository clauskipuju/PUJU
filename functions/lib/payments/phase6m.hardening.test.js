import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  appCheckFunctionsOptions,
  appCheckProductionChecklist,
  resolveEnforceAppCheck,
} from "./appCheckPolicy.js";
import { CLICKPESA_FUNCTION_SECRETS } from "./clickpesaSecretsBinding.js";
import { clickpesaEgressRecommendationSummary } from "./egressRecommendation.js";
import {
  buildSafePaymentServerLog,
} from "./paymentObservability.js";
import { PAYMENT_SYSTEM_DEFAULTS } from "./constants.js";

describe("Phase 6M App Check policy", () => {
  it("defaults to enforcement off and enables only for exact true", () => {
    expect(resolveEnforceAppCheck({})).toBe(false);
    expect(resolveEnforceAppCheck({ ENFORCE_APPCHECK: "true" })).toBe(true);
    expect(resolveEnforceAppCheck({ ENFORCE_APPCHECK: "TRUE" })).toBe(false);
    expect(appCheckFunctionsOptions({}).enforceAppCheck).toBe(false);
    expect(appCheckProductionChecklist().length).toBeGreaterThan(3);
  });
});

describe("Phase 6M payment observability", () => {
  it("never includes secrets, phones, or headers in safe logs", () => {
    const payload = buildSafePaymentServerLog("payment_webhook", {
      action: "reject",
      reason: "INVALID_SIGNATURE",
      httpStatus: 401,
      phone: "255712000000",
      CLICKPESA_CHECKSUM_KEY: "secret",
      Authorization: "Bearer abc",
      paymentId: "pujuorderref1",
    });
    expect(payload.phone).toBeUndefined();
    expect(payload.CLICKPESA_CHECKSUM_KEY).toBeUndefined();
    expect(payload.Authorization).toBeUndefined();
    expect(payload).toMatchObject({
      source: "puju.payments.server",
      event: "payment_webhook",
      action: "reject",
      httpStatus: 401,
      paymentId: "pujuorderref1",
    });
  });
});

describe("Phase 6M deployment and egress audit", () => {
  it("keeps payment defaults disabled and secrets bound in index.js", () => {
    expect(PAYMENT_SYSTEM_DEFAULTS).toMatchObject({
      provider: "none",
      acceptingPayments: false,
      enforcementEnabled: false,
    });
    expect(CLICKPESA_FUNCTION_SECRETS).toHaveLength(3);
    const indexSource = readFileSync(resolve("functions/index.js"), "utf8");
    expect(indexSource).toContain("paymentCallableOptions");
    expect(indexSource).toContain("paymentHttpOptions");
    expect(indexSource).toContain("paymentProviderWebhook");
    expect(indexSource).toContain("CLICKPESA_FUNCTION_SECRETS");
    expect(indexSource).toContain("appCheckFunctionsOptions");
    expect(indexSource).not.toMatch(/VITE_CLICKPESA_/);
  });

  it("documents ClickPesa IP whitelist egress architecture without applying it", () => {
    const recommendation = clickpesaEgressRecommendationSummary();
    expect(recommendation.readOnly).toBe(true);
    expect(recommendation.recommendedArchitecture.join(" ")).toMatch(/Cloud NAT/);
    expect(recommendation.doNotDoInThisPhase).toContain(
      "Do not whitelist any IP in ClickPesa."
    );
  });

  it("documents ENFORCE_APPCHECK in .env.example without enabling live API", () => {
    const example = readFileSync(resolve(".env.example"), "utf8");
    expect(example).toContain("ENFORCE_APPCHECK");
    expect(example).not.toMatch(/^ENFORCE_APPCHECK=true/m);
    expect(example).not.toMatch(/^CLICKPESA_ALLOW_LIVE_API=true/m);
  });
});
