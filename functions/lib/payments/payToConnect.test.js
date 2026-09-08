import { describe, expect, it } from "vitest";
import { PAYMENT_SYSTEM_DEFAULTS } from "./constants.js";
import { evaluateProtectedContactAccess } from "./contactAccess.js";
import {
  applyPayToConnectEntitlement,
  evaluatePayToConnectUnlock,
  runPayToConnectFlow,
  verifyPayToConnectPayment,
} from "./payToConnect.js";
import { getPaymentProvider } from "./providers/registry.js";
import { getServerPaymentProvider } from "./providers/serverRegistry.js";
import { createMockTestProvider } from "./providers/mock.js";
import { assertLockedResponseHasNoContact } from "./reveal.js";

const SETTINGS = {
  ...PAYMENT_SYSTEM_DEFAULTS,
};

const NOW = new Date("2026-09-25T09:00:00.000Z");
const OWNER_ROLE = "Mmiliki wa Nyumba";
const AGENT_ROLE = "Dalali";
const TENANT_ROLE = "Mpangaji";
const HOUSE_B = {
  id: "house-b",
  ownerId: "owner-b",
};
const CONTACT_B = {
  phone: "0755111111",
  whatsapp: "0755222222",
};

function publisherCaller(uid, role, subscription = null) {
  return {
    uid,
    role,
    isAdmin: false,
    subscription,
  };
}

describe("Phase 5A mock Pay-to-Connect", () => {
  it("keeps production payment flags unchanged", () => {
    expect(PAYMENT_SYSTEM_DEFAULTS.provider).toBe("none");
    expect(PAYMENT_SYSTEM_DEFAULTS.acceptingPayments).toBe(false);
    expect(PAYMENT_SYSTEM_DEFAULTS.enforcementEnabled).toBe(false);
  });

  it("does not register the mock provider in production registries", () => {
    expect(getPaymentProvider("mock-test").name).toBe("unknown");
    expect(getPaymentProvider("mock-test").configured).toBe(false);
    expect(getServerPaymentProvider("mock-test").name).toBe("unknown");
    expect(getServerPaymentProvider("none").name).toBe("none");
  });

  it("never uses fetch or a real payment API in the mock adapter", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("network should not be used");
    };
    try {
      const adapter = createMockTestProvider();
      const created = await adapter.createCheckout({
        paymentId: "pay-success",
        scriptedStatus: "SUCCESS",
      });
      const queried = await adapter.queryStatus({ paymentId: "pay-success" });
      expect(created.status).toBe("SUCCESS");
      expect(queried.providerRef).toBe("mock-ref-pay-success");
      expect(adapter.networkCalls).toBe(0);
      expect(fetchCalls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("unlocks phone, WhatsApp, and chat after a verified SUCCESS payment", async () => {
    const adapter = createMockTestProvider();
    await adapter.createCheckout({
      paymentId: "pay-owner-a",
      scriptedStatus: "SUCCESS",
    });
    const result = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-owner-a",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      clientInput: { paid: false, status: "FAILED" },
      now: NOW,
    });

    expect(result.verified.status).toBe("SUCCESS");
    expect(result.grant.applied).toBe(true);
    expect(result.grant.subscription.status).toBe("ACTIVE");
    expect(result.grant.subscription.paymentId).toBe("pay-owner-a");
    expect(result.unlock.locked).toBe(false);
    expect(result.unlock.contactAllowed).toBe(true);
    expect(result.unlock.chatAllowed).toBe(true);
    expect(result.unlock.phone).toBe("0755111111");
    expect(result.unlock.whatsapp).toBe("0755222222");
  });

  it("unlocks the same way for an agent after a verified SUCCESS payment", async () => {
    const adapter = createMockTestProvider();
    await adapter.createCheckout({
      paymentId: "pay-agent-a",
      scriptedStatus: "SUCCESS",
    });
    const result = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-agent-a",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("agent-a", AGENT_ROLE),
      now: NOW,
    });
    expect(result.unlock.locked).toBe(false);
    expect(result.unlock.chatAllowed).toBe(true);
    expect(result.unlock.phone).toBe("0755111111");
  });

  it("keeps a foreign listing locked when there is no entitlement", () => {
    const unlock = evaluatePayToConnectUnlock({
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      nowMs: NOW.getTime(),
    });
    expect(unlock.locked).toBe(true);
    expect(unlock.contactAllowed).toBe(false);
    expect(unlock.chatAllowed).toBe(false);
    expect(unlock.phone).toBeUndefined();
    expect(unlock.whatsapp).toBeUndefined();
    expect(unlock.leakFree).toBe(true);
  });

  it.each([
    ["PENDING", "pending_does_not_activate"],
    ["PROCESSING", "processing_does_not_activate"],
    ["FAILED", "failed_does_not_activate"],
    ["CANCELLED", "cancelled_does_not_activate"],
    ["REFUNDED", "refunded_does_not_activate"],
    ["REVERSED", "reversed_does_not_activate"],
    ["EXPIRED", "expired_does_not_activate"],
  ])("does not grant entitlement from a %s payment", async (status, reason) => {
    const adapter = createMockTestProvider();
    await adapter.createCheckout({
      paymentId: `pay-${status.toLowerCase()}`,
      scriptedStatus: status,
    });
    const result = await runPayToConnectFlow({
      adapter,
      paymentId: `pay-${status.toLowerCase()}`,
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      now: NOW,
    });
    expect(result.grant.applied).toBe(false);
    expect(result.grant.reason).toBe(reason);
    expect(result.unlock.locked).toBe(true);
    expect(result.unlock.chatAllowed).toBe(false);
    expect(assertLockedResponseHasNoContact(result.unlock)).toBe(true);
  });

  it("denies expired, cancelled, refunded, and reversed entitlements", () => {
    for (const subscription of [
      { status: "ACTIVE", expiresAt: new Date("2026-09-01T09:00:00.000Z"), paymentId: "pay-old" },
      { status: "CANCELLED", expiresAt: new Date("2026-10-05T09:00:00.000Z"), paymentId: "pay-c" },
      { status: "REFUNDED", expiresAt: new Date("2026-10-05T09:00:00.000Z"), paymentId: "pay-r" },
      { status: "REVERSED", expiresAt: new Date("2026-10-05T09:00:00.000Z"), paymentId: "pay-v" },
    ]) {
      const unlock = evaluatePayToConnectUnlock({
        settings: SETTINGS,
        house: HOUSE_B,
        listingContact: CONTACT_B,
        caller: publisherCaller("owner-a", OWNER_ROLE, subscription),
        nowMs: NOW.getTime(),
      });
      expect(unlock.locked).toBe(true);
      expect(unlock.chatAllowed).toBe(false);
      expect(unlock.leakFree).toBe(true);
    }
  });

  it("does not create a second entitlement from the same payment or providerRef", async () => {
    const adapter = createMockTestProvider();
    await adapter.createCheckout({
      paymentId: "pay-dup",
      scriptedStatus: "SUCCESS",
      providerRef: "mock-ref-dup",
    });
    const first = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-dup",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      now: NOW,
    });
    const second = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-dup",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      existingSubscription: first.grant.subscription,
      now: NOW,
    });
    expect(second.grant.applied).toBe(false);
    expect(second.grant.reason).toBe("already_applied");
    expect(second.grant.subscription.expiresAt).toEqual(first.grant.subscription.expiresAt);
    expect(second.unlock.locked).toBe(false);

    const sameRef = applyPayToConnectEntitlement({
      verifiedPayment: {
        status: "SUCCESS",
        paymentId: "pay-other",
        providerRef: "mock-ref-dup",
      },
      existingSubscription: first.grant.subscription,
      settings: SETTINGS,
      now: NOW,
      userId: "owner-a",
    });
    expect(sameRef.applied).toBe(false);
    expect(sameRef.reason).toBe("already_applied");
  });

  it("rejects a missing or unknown paymentId", async () => {
    const adapter = createMockTestProvider();
    const missing = applyPayToConnectEntitlement({
      verifiedPayment: { status: "SUCCESS", paymentId: "" },
      settings: SETTINGS,
      now: NOW,
      userId: "owner-a",
    });
    expect(missing.applied).toBe(false);
    expect(missing.reason).toBe("invalid_payment_id");

    const unknown = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-missing",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      now: NOW,
    });
    expect(unknown.verified.status).toBe("FAILED");
    expect(unknown.grant.applied).toBe(false);
    expect(unknown.unlock.locked).toBe(true);
  });

  it("ignores fake client paid, role, ownerId, userId, listingId, and status", async () => {
    const adapter = createMockTestProvider();
    await adapter.createCheckout({
      paymentId: "pay-real",
      scriptedStatus: "PENDING",
    });
    const result = await runPayToConnectFlow({
      adapter,
      paymentId: "pay-real",
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      clientInput: {
        paid: true,
        role: OWNER_ROLE,
        ownerId: "owner-b",
        userId: "owner-b",
        listingId: "house-b",
        status: "SUCCESS",
        paymentId: "pay-fake",
        expiresAt: "2027-01-01",
        providerRef: "SELCOM-FAKE",
      },
      now: NOW,
    });
    expect(result.verified.status).toBe("PENDING");
    expect(result.grant.applied).toBe(false);
    expect(result.unlock.locked).toBe(true);
    expect(result.unlock.chatAllowed).toBe(false);

    expect(
      evaluateProtectedContactAccess({
        caller: { uid: "owner-a", role: TENANT_ROLE, subscription: null },
        house: HOUSE_B,
        listingId: "house-b",
        clientInput: { role: OWNER_ROLE, paid: true, ownerId: "owner-a" },
        nowMs: NOW.getTime(),
      }).allowed
    ).toBe(false);
    expect(
      evaluateProtectedContactAccess({
        caller: { uid: "owner-a", role: OWNER_ROLE, subscription: null },
        house: HOUSE_B,
        listingId: "house-b",
        clientInput: { userId: "owner-b", listingId: "house-a" },
        nowMs: NOW.getTime(),
      }).allowed
    ).toBe(false);
  });

  it("does not treat a client SUCCESS result as verification", () => {
    const verified = verifyPayToConnectPayment({
      providerResult: { status: "PENDING", providerRef: "mock-ref-1" },
      clientInput: { status: "SUCCESS", paid: true, paymentId: "pay-fake" },
    });
    expect(verified.status).toBe("PENDING");
  });

  it("keeps tenant free contact access while enforcement is off", () => {
    const unlock = evaluatePayToConnectUnlock({
      settings: SETTINGS,
      house: HOUSE_B,
      listingContact: CONTACT_B,
      caller: publisherCaller("tenant-a", TENANT_ROLE),
      nowMs: NOW.getTime(),
    });
    expect(unlock.locked).toBe(false);
    expect(unlock.phone).toBe("0755111111");
    expect(unlock.chatAllowed).toBe(true);
  });

  it("still allows a listing owner without payment", () => {
    const unlock = evaluatePayToConnectUnlock({
      settings: SETTINGS,
      house: { id: "house-a", ownerId: "owner-a" },
      listingContact: CONTACT_B,
      caller: publisherCaller("owner-a", OWNER_ROLE),
      nowMs: NOW.getTime(),
    });
    expect(unlock.locked).toBe(false);
    expect(unlock.chatAllowed).toBe(true);
    expect(unlock.reason).toBe("listing_owner");
  });

  it("revokes an existing entitlement when the mock payment is refunded or reversed", () => {
    const active = {
      status: "ACTIVE",
      expiresAt: new Date("2026-10-05T09:00:00.000Z"),
      paymentId: "pay-live",
    };
    const refunded = applyPayToConnectEntitlement({
      verifiedPayment: { status: "REFUNDED", paymentId: "pay-live" },
      existingSubscription: active,
      settings: SETTINGS,
      now: NOW,
      userId: "owner-a",
    });
    expect(refunded.applied).toBe(false);
    expect(refunded.subscription.status).toBe("REFUNDED");

    const reversed = applyPayToConnectEntitlement({
      verifiedPayment: { status: "REVERSED", paymentId: "pay-live" },
      existingSubscription: active,
      settings: SETTINGS,
      now: NOW,
      userId: "owner-a",
    });
    expect(reversed.applied).toBe(false);
    expect(reversed.subscription.status).toBe("REVERSED");
  });
});
