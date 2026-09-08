import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const homeCss = readFileSync(new URL("../styles/Home.css", import.meta.url), "utf8");
const homePage = readFileSync(
  new URL("../components/home/HomePageContent.jsx", import.meta.url),
  "utf8"
);
const homeLogic = readFileSync(
  new URL("../pages/Home.jsx", import.meta.url),
  "utf8"
);

describe("home search mobile layout", () => {
  it("keeps the 3D pill search box inside the viewport on 320px–430px phones", () => {
    expect(homeCss).toContain(".search-box{");
    expect(homeCss).toMatch(/\.search-box\{[\s\S]*min-width:\s*0/);
    expect(homeCss).toMatch(/\.search-box\{[\s\S]*max-width:\s*100%/);
    expect(homeCss).toMatch(/\.search-box input\{[\s\S]*max-width:\s*100%/);
    expect(homeCss).toContain("border-radius:40px");
    expect(homeCss).toContain("overflow-x: hidden");
    expect(homeCss).toContain("@media (max-width: 430px)");
    expect(homeCss).toContain("@media (max-width:768px)");
    expect(homeCss).toContain("@media (max-width:480px)");
  });

  it("uses a compact wrap/grid on phones instead of stacking every control full-width", () => {
    expect(homeCss).toMatch(
      /@media \(max-width:768px\)\{[\s\S]*\.hero \.search-box\{[\s\S]*display:\s*grid/
    );
    expect(homeCss).toMatch(
      /@media \(max-width:768px\)\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\) minmax\(0,\s*1fr\)/
    );
    expect(homeCss).not.toMatch(
      /@media \(max-width:768px\)\{[\s\S]*\.search-box\{\s*flex-direction:\s*column/
    );
    expect(homeCss).toContain("min-height:44px");
  });

  it("keeps Search as a compact orange pill without Clear filters or sort", () => {
    expect(homeCss).toMatch(/\.search-box button\{[\s\S]*background:#ff9800/);
    expect(homePage).toContain('type="submit"');
    expect(homePage).not.toContain('className="search-box-clear"');
    expect(homePage).not.toContain('t("home.clearFilters")');
    expect(homePage).not.toContain("Clear filters");
    expect(homePage).not.toContain("Newest first");
    expect(homePage).not.toContain("Oldest first");
    expect(homePage).not.toContain('t("home.sortNewest")');
    expect(homePage).not.toContain('t("home.sortOldest")');
    expect(homePage).not.toContain("LISTING_SORT");
    expect(homePage).not.toContain("onClearFilters");
    expect(homePage).not.toContain("onSortOrderChange");
    expect(homeLogic).not.toContain("onClearFilters");
    expect(homeLogic).not.toContain("setSortOrder");
    expect(homeLogic).not.toContain("LISTING_SORT");
    expect(homeLogic).not.toContain("emptyHomeSearchFilters");
    expect(homeLogic).not.toContain("clearFilters");
  });

  it("keeps every required Home filter in the search form", () => {
    expect(homePage).toContain("<LocationSelects");
    expect(homePage).toContain('t("home.searchPlaceholder")');
    expect(homePage).toContain('t("home.allProperties")');
    expect(homePage).toContain("date-filter-select");
    expect(homePage).toContain('type="submit"');
    expect(homePage).not.toContain("home-search-panel");
  });
});
