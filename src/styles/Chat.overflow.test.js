import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chatCss = readFileSync(new URL("./Chat.css", import.meta.url), "utf8");

describe("chat mobile layout", () => {
  it("keeps the selected image filename inside the composer on small phones", () => {
    expect(chatCss).toMatch(/\.puju-chat-composer\s*\{[\s\S]*max-width:\s*100%/);
    expect(chatCss).toMatch(/\.puju-chat-composer-file\s*\{[\s\S]*max-width:\s*100%/);
    expect(chatCss).toMatch(/\.puju-chat-composer-file\s*\{[\s\S]*text-overflow:\s*ellipsis/);
    expect(chatCss).toMatch(/\.puju-chat-thumb\s*\{[\s\S]*object-fit:\s*contain/);
    expect(chatCss).toContain(".puju-chat-image-viewer");
    expect(chatCss).toContain("overflow-x: hidden");
  });
});
