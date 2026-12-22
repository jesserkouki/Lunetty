import { describe, expect, it } from "vitest";
import { matchesLensAvailability } from "./lens-availability";

describe("lens availability filters", () => {
  it("matches products with included lenses and frame-only products", () => {
    expect(matchesLensAvailability(true, "with-lenses")).toBe(true);
    expect(matchesLensAvailability(false, "with-lenses")).toBe(false);
    expect(matchesLensAvailability(false, "frame-only")).toBe(true);
    expect(matchesLensAvailability(true, "frame-only")).toBe(false);
  });

  it("treats missing lens information as frame-only and leaves the default unfiltered", () => {
    expect(matchesLensAvailability(undefined, "frame-only")).toBe(true);
    expect(matchesLensAvailability(undefined, "with-lenses")).toBe(false);
    expect(matchesLensAvailability(undefined, "")).toBe(true);
  });
});
