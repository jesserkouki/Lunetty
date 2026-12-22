import { describe, expect, it } from "vitest";
import {
  getRecommendationCollectionUrl,
  parseRecommendationIds,
} from "./advisor-recommendations";

const firstId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";

describe("advisor product recommendations", () => {
  it("builds a collection link from multiple valid products", () => {
    expect(getRecommendationCollectionUrl([firstId, secondId])).toBe(
      `/lunettes?recommendations=${encodeURIComponent(`${firstId},${secondId}`)}`,
    );
  });

  it("drops malformed and duplicate ids from collection filters", () => {
    expect(parseRecommendationIds(`${firstId},bad,${firstId},${secondId}`)).toEqual([
      firstId,
      secondId,
    ]);
  });
});
