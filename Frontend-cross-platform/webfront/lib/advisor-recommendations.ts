const RECOMMENDATION_ID_PATTERN = /^[0-9a-f-]{36}$/i;

export function parseRecommendationIds(value: string | null): string[] {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(",")
        .filter((id) => RECOMMENDATION_ID_PATTERN.test(id)),
    ),
  ].slice(0, 10);
}

export function getRecommendationCollectionUrl(ids: string[]): string {
  const recommendationIds = parseRecommendationIds(ids.join(","));
  if (recommendationIds.length < 2) return "/lunettes";
  return `/lunettes?recommendations=${encodeURIComponent(
    recommendationIds.join(","),
  )}`;
}
