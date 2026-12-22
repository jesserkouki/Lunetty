import { describe, expect, it } from "vitest";
import { DEMO_FRAMES, DEMO_STORES } from "../app/data/marketplace-demo";
import { findSiteSearchResults } from "./site-search";

describe("site search", () => {
  it("finds every matching product and boutique without a result limit", () => {
    const frames = DEMO_FRAMES.slice(0, 7).map((frame, index) => ({
      ...frame,
      id: `search-test-${index}`,
      name: `lunetty ${index}`,
    }));

    expect(findSiteSearchResults(frames, [], "lunetty").frames).toHaveLength(7);
  });

  it("matches unaccented queries against accented names and applies the preview limit", () => {
    const results = findSiteSearchResults(DEMO_FRAMES, DEMO_STORES, "carre", 1);

    expect(results.stores.map((store) => store.name)).toContain("Optique Carré");
    expect(results.frames.length).toBeLessThanOrEqual(1);
  });
});
