import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./OwnerRequests.css", import.meta.url), "utf8");

describe("owner request filter mobile layout", () => {
  it("keeps the filter panel inside the viewport on small phones", () => {
    expect(css).toContain(".owner-request-filters");
    expect(css).toMatch(/\.owner-request-filters\s*\{[\s\S]*min-width:\s*0/);
    expect(css).toMatch(/\.owner-request-filters\s*\{[\s\S]*overflow-x:\s*hidden/);
    expect(css).toMatch(/\.owner-request-filter-field input[\s\S]*max-width:\s*100%/);
    expect(css).toContain("@media (min-width: 600px)");
  });
});
