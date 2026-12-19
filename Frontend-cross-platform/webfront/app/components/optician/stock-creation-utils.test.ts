import { describe, expect, it } from "vitest";
import {
  canCreateWithSelectedImage,
  canSubmitStockForm,
  calculateStockMargin,
  getStockTypeFields,
  isValidLensPower,
  stepLensPower,
  safeImageSearchError,
} from "./stock-creation-utils";

describe("stock creation form helpers", () => {
  it("selects the matching fields when changing article type", () => {
    expect(getStockTypeFields("MONTURE")).toEqual({
      frame: true,
      lens: false,
      contactLens: false,
    });
    expect(getStockTypeFields("VERRE_SOLEIL")).toEqual({
      frame: false,
      lens: true,
      contactLens: false,
    });
  });

  it("keeps the stock submit action disabled until all required values are valid", () => {
    const required = {
      identityValid: true,
      sellingPriceValid: true,
      purchasePriceValid: true,
      locationSelected: true,
      submitting: false,
    };
    expect(canSubmitStockForm({ ...required, sellingPriceValid: false })).toBe(false);
    expect(canSubmitStockForm({ ...required, locationSelected: false })).toBe(false);
    expect(canSubmitStockForm(required)).toBe(true);
  });

  it("requires rights confirmation and product metadata for a web image", () => {
    expect(
      canCreateWithSelectedImage({
        hasVerifiedOrPrivateImage: false,
        hasWebImage: true,
        confirmsRights: false,
        hasBrandAndReference: true,
        submitting: false,
      }),
    ).toBe(false);
    expect(
      canCreateWithSelectedImage({
        hasVerifiedOrPrivateImage: false,
        hasWebImage: true,
        confirmsRights: true,
        hasBrandAndReference: true,
        submitting: false,
      }),
    ).toBe(true);
  });

  it("calculates a live margin from TND values", () => {
    expect(calculateStockMargin("120,000", "80.500")).toEqual({
      amount: "39.500 TND",
      percent: "32.9 %",
    });
  });

  it("accepts negative quarter-diopter powers and rejects invalid ranges", () => {
    expect(isValidLensPower("-1,25")).toBe(true);
    expect(isValidLensPower("0,30")).toBe(false);
    expect(isValidLensPower("20,25")).toBe(false);
    expect(stepLensPower("20", 0.25)).toBe("20.00");
    expect(stepLensPower("-", -0.25)).toBe("-0.25");
  });

  it("uses a non-technical web search error message", () => {
    expect(safeImageSearchError()).not.toMatch(/api|provider|key|brave|serpapi/i);
  });
});
