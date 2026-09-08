/**
 * Stage 1 — create appConfig/paymentSettings ONLY if missing.
 * Safe closed-payment defaults only. Never enables ClickPesa.
 *
 * Usage: node scripts/ensure-payment-settings-safe.mjs
 */
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const require = createRequire(resolve(__dirname, "../functions/package.json"));
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const SAFE_BOOTSTRAP = Object.freeze({
  systemEnabled: true,
  enforcementEnabled: false,
  acceptingPayments: false,
  monthlyPrice: 5000,
  currency: "TZS",
  periodDays: 30,
  provider: "none",
});

if (SAFE_BOOTSTRAP.provider !== "none") {
  throw new Error("Refusing: provider must be none");
}
if (SAFE_BOOTSTRAP.acceptingPayments !== false) {
  throw new Error("Refusing: acceptingPayments must be false");
}
if (SAFE_BOOTSTRAP.enforcementEnabled !== false) {
  throw new Error("Refusing: enforcementEnabled must be false");
}

initializeApp({
  credential: applicationDefault(),
  projectId: "puju-tz",
});

const db = getFirestore();
const ref = db.collection("appConfig").doc("paymentSettings");
const snap = await ref.get();

if (snap.exists) {
  const data = snap.data() || {};
  console.log(
    JSON.stringify(
      {
        action: "noop_exists",
        path: "appConfig/paymentSettings",
        provider: data.provider ?? null,
        acceptingPayments: data.acceptingPayments ?? null,
        systemEnabled: data.systemEnabled ?? null,
        enforcementEnabled: data.enforcementEnabled ?? null,
      },
      null,
      2
    )
  );
  process.exit(0);
}

await ref.set({
  ...SAFE_BOOTSTRAP,
  createdAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
  updatedBy: "ensure-payment-settings-safe.mjs",
});

const after = await ref.get();
const data = after.data() || {};
console.log(
  JSON.stringify(
    {
      action: "created",
      path: "appConfig/paymentSettings",
      provider: data.provider ?? null,
      acceptingPayments: data.acceptingPayments ?? null,
      systemEnabled: data.systemEnabled ?? null,
      enforcementEnabled: data.enforcementEnabled ?? null,
      monthlyPrice: data.monthlyPrice ?? null,
      currency: data.currency ?? null,
      periodDays: data.periodDays ?? null,
    },
    null,
    2
  )
);
