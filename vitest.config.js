import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  esbuild: {
    jsx: "automatic",
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.js", "server/**/*.test.js", "functions/**/*.test.js"],
    exclude: ["**/node_modules/**"],
  },
});
