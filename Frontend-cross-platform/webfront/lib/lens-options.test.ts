import { describe, expect, it } from "vitest";
import { getLensOptionPrices, LENS_OPTION_CATALOG } from "./lens-options";

describe("lens option prices", () => {
  it("provides every shared option with an enabled zero-price default", () => {
    const options = getLensOptionPrices([]);

    expect(options).toHaveLength(LENS_OPTION_CATALOG.length);
    expect(options.every((option) => option.enabled && option.supplement === 0)).toBe(true);
  });

  it("uses saved prices and activation state while ignoring invalid entries", () => {
    const options = getLensOptionPrices([
      { id: "design_progressive", enabled: true, supplement: 75.5 },
      { id: "treatment_uv_protection", enabled: false, supplement: 12 },
      { id: "not-an-option", enabled: true, supplement: 999 },
      { id: "treatment_polarized", enabled: true, supplement: -1 },
    ]);

    expect(options.find((option) => option.id === "design_progressive")).toMatchObject({
      enabled: true,
      supplement: 75.5,
    });
    expect(options.find((option) => option.id === "treatment_uv_protection")).toMatchObject({
      enabled: false,
      supplement: 12,
    });
    expect(options.find((option) => option.id === "treatment_polarized")).toMatchObject({
      enabled: true,
      supplement: 0,
    });
  });
});
