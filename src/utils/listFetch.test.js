import { describe, expect, it } from "vitest";
import { isStaleListFetch, nextListFetchGeneration } from "./listFetch.js";

describe("list fetch generations", () => {
  it("advances only for a fresh query, not for pagination", () => {
    expect(nextListFetchGeneration(3, false)).toBe(4);
    expect(nextListFetchGeneration(3, true)).toBe(3);
  });

  it("ignores a slower previous filter query", () => {
    const first = nextListFetchGeneration(0, false);
    const second = nextListFetchGeneration(first, false);
    expect(isStaleListFetch(first, second)).toBe(true);
    expect(isStaleListFetch(second, second)).toBe(false);
  });
});
