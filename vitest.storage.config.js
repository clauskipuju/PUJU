import { defineConfig } from "vitest/config";

function localEmulatorHost(rawHost, fallback, allowed) {
  const host = String(rawHost || fallback).replace(/^https?:\/\//i, "");
  if (!allowed.has(host)) {
    throw new Error(
      `Rules tests may only use a local emulator. Got: ${rawHost || "(missing)"}`
    );
  }
  return host;
}

const firestoreHost = localEmulatorHost(
  process.env.FIRESTORE_EMULATOR_HOST,
  "127.0.0.1:8080",
  new Set([
    "127.0.0.1:8080",
    "localhost:8080",
    "127.0.0.1:18080",
    "localhost:18080",
  ])
);
const storageHost = localEmulatorHost(
  process.env.FIREBASE_STORAGE_EMULATOR_HOST,
  "127.0.0.1:9199",
  new Set([
    "127.0.0.1:9199",
    "localhost:9199",
    "127.0.0.1:19199",
    "localhost:19199",
  ])
);

process.env.FIRESTORE_EMULATOR_HOST = firestoreHost;
process.env.FIREBASE_STORAGE_EMULATOR_HOST = storageHost;

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/storage.rules.test.js"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
