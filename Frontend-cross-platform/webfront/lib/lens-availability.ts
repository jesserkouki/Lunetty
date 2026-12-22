export type LensAvailabilityFilter = "" | "with-lenses" | "frame-only";

export function matchesLensAvailability(
  includesLenses: boolean | undefined,
  filter: LensAvailabilityFilter,
) {
  if (!filter) return true;
  return Boolean(includesLenses) === (filter === "with-lenses");
}
