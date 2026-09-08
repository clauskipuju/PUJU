import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function loadDotEnv(filename = ".env") {
  const env = { ...process.env };
  const text = readFileSync(resolve(filename), "utf8");

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const index = line.indexOf("=");
    if (index === -1) {
      continue;
    }

    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (key && env[key] == null) {
      env[key] = value;
    }
  }

  return env;
}
