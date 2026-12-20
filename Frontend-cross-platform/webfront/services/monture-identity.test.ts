import { describe, expect, it } from "vitest";
import {
  buildMontureSearchText,
  formaterDimensions,
  normalizeMontureSearch,
  parseReferenceMonture,
  tokenizeMontureSearch,
} from "./monture-identity";

describe("monture identity helpers", () => {
  it("parses both supported reference and dimension formats", () => {
    expect(parseReferenceMonture("GG0447S 002 56□18 145")).toEqual({
      reference: "GG0447S",
      codeCouleur: "002",
      calibre: 56,
      pont: 18,
      branche: 145,
    });
    expect(parseReferenceMonture("RB 5154 2000 49□21 140")).toEqual({
      reference: "RB 5154",
      codeCouleur: "2000",
      calibre: 49,
      pont: 21,
      branche: 140,
    });
  });

  it("normalizes accent, spacing, punctuation, and the lens symbol", () => {
    expect(
      buildMontureSearchText(["Gucci", "GG0447S", "Écaillé", "56 □ 18 · 145"]),
    ).toBe("guccigg0447secaillé5618145".replaceAll("é", "e"));
    expect(normalizeMontureSearch("Écaillé □ 52-18")).toBe("ecaille5218");
    expect(tokenizeMontureSearch("Écaillé □ 52-18")).toEqual([
      "ecaille",
      "52",
      "18",
    ]);
  });

  it("formats dimensions only when all values are present", () => {
    expect(formaterDimensions(56, 18, 145)).toBe("56 □ 18 · 145");
    expect(formaterDimensions(56, null, 145)).toBe("");
  });
});
