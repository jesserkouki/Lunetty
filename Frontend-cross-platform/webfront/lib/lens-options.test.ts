import { describe, expect, it } from "vitest";
import { getLensOptionPrices, LENS_OPTION_CATALOG } from "./lens-options";

describe("lens option prices", () => {
  it("provides every shared option with an enabled zero-price default", () => {
    const options = getLensOptionPrices([]);

    expect(options).toHaveLength(LENS_OPTION_CATALOG.length);
    expect(options.every((option) => option.enabled && option.supplement === 0)).toBe(true);
    expect(options.some((option) => option.id.endsWith("_other"))).toBe(false);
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

  it("restores custom options with their category, label, and price", () => {
    const options = getLensOptionPrices([
      {
        id: "custom-123e4567-e89b-42d3-a456-426614174000",
        label: "Verre amincissant",
        category: "design",
        enabled: true,
        supplement: 18.5,
      },
    ]);

    expect(
      options.find(
        (option) =>
          option.id === "custom-123e4567-e89b-42d3-a456-426614174000",
      ),
    ).toMatchObject({
      id: "custom-123e4567-e89b-42d3-a456-426614174000",
      label: "Verre amincissant",
      category: "design",
      enabled: true,
      supplement: 18.5,
    });
  });
});
