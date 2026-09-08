import { defineConfig } from "vitest/config";

const rawHost = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const host = String(rawHost).replace(/^https?:\/\//i, "");
const allowed = new Set([
  "127.0.0.1:8080",
  "localhost:8080",
  "127.0.0.1:18080",
  "localhost:18080",
]);

if (!allowed.has(host)) {
  throw new Error(
    `Refusing non-local Firestore emulator host: ${rawHost}`
  );
}

process.env.FIRESTORE_EMULATOR_HOST = host;

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/firestore.rules.test.js", "tests/chat.scale.test.js"],
    fileParallelism: false,
    testTimeout: 180000,
    hookTimeout: 60000,
  },
});
