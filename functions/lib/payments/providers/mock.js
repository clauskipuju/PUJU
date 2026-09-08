/**
 * Test-only payment adapter for Phase 5A.
 *
 * Never imported by the production provider registry.
 * Never calls ClickPesa or any network API.
 */
export const MOCK_TEST_PROVIDER_NAME = "mock-test";

export function createMockTestProvider({ scripted = {} } = {}) {
  const store = new Map();
  for (const [paymentId, record] of Object.entries(scripted)) {
    store.set(paymentId, {
      paymentId,
      status: record.status || "PENDING",
      providerRef: record.providerRef || `mock-ref-${paymentId}`,
      amount: record.amount ?? 5000,
      currency: record.currency || "TZS",
    });
  }

  return {
    name: MOCK_TEST_PROVIDER_NAME,
    configured: true,
    canCollect: true,
    testOnly: true,
    networkCalls: 0,
    createCheckoutCalls: [],
    async createCheckout({
      paymentId = "",
      scriptedStatus = "SUCCESS",
      providerRef = "",
      phoneNumber = "",
      orderReference = "",
    } = {}) {
      this.createCheckoutCalls.push({
        paymentId,
        phoneNumber,
        orderReference,
      });
      const id = String(paymentId || orderReference || `mock-${store.size + 1}`).trim();
      const record = {
        paymentId: id,
        status: scriptedStatus,
        providerRef: String(providerRef || `mock-ref-${id}`).trim(),
        amount: 5000,
        currency: "TZS",
      };
      store.set(id, record);
      return {
        status: record.status,
        paymentId: id,
        providerRef: record.providerRef,
        amount: record.amount,
        currency: record.currency,
        reason: null,
      };
    },
    async queryStatus({ paymentId = "" } = {}) {
      const id = String(paymentId || "").trim();
      const record = store.get(id);
      if (!record) {
        return {
          status: "FAILED",
          reason: "unknown_payment",
          paymentId: id,
          providerRef: "",
        };
      }
      return {
        status: record.status,
        paymentId: record.paymentId,
        providerRef: record.providerRef,
        amount: record.amount,
        currency: record.currency,
        reason: null,
      };
    },
    async verifyWebhook() {
      return { ok: false, reason: "MOCK_WEBHOOK_DISABLED" };
    },
    async refund() {
      return { status: "UNAVAILABLE", reason: "MOCK_REFUND_LOCAL_ONLY" };
    },
    seedPayment(record = {}) {
      const id = String(record.paymentId || "").trim();
      if (!id) {
        return;
      }
      store.set(id, {
        paymentId: id,
        status: record.status || "PENDING",
        providerRef: record.providerRef || `mock-ref-${id}`,
        amount: record.amount ?? 5000,
        currency: record.currency || "TZS",
      });
    },
    getSeededPayment(paymentId) {
      return store.get(String(paymentId || "").trim()) || null;
    },
  };
}
