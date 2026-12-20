export type LensOptionCategory = "design" | "treatment";

export type LensOptionDefinition = {
  id: string;
  label: string;
  category: LensOptionCategory;
};

export type LensOptionPrice = LensOptionDefinition & {
  enabled: boolean;
  supplement: number;
};

export const LENS_OPTION_CATALOG: readonly LensOptionDefinition[] = [
  { id: "design_unifocal", label: "Unifocal", category: "design" },
  { id: "design_bifocal", label: "Bifocal", category: "design" },
  { id: "design_progressive", label: "Progressif", category: "design" },
  { id: "design_reading", label: "Lecture", category: "design" },
  { id: "design_other", label: "Autre conception", category: "design" },
  { id: "treatment_blue_light", label: "Filtre lumière bleue", category: "treatment" },
  { id: "treatment_photochromic", label: "Photochromique", category: "treatment" },
  { id: "treatment_polarized", label: "Polarisé", category: "treatment" },
  { id: "treatment_anti_reflective", label: "Anti-reflet", category: "treatment" },
  { id: "treatment_scratch_resistant", label: "Anti-rayure", category: "treatment" },
  { id: "treatment_uv_protection", label: "Protection UV", category: "treatment" },
  { id: "treatment_other", label: "Autre traitement", category: "treatment" },
];

export function getLensOptionPrices(value: unknown): LensOptionPrice[] {
  const saved = Array.isArray(value) ? value : [];
  return LENS_OPTION_CATALOG.map((option) => {
    const match = saved.find(
      (item): item is Record<string, unknown> =>
        Boolean(item) &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        (item as Record<string, unknown>).id === option.id,
    );
    const supplement =
      typeof match?.supplement === "number" &&
      Number.isFinite(match.supplement) &&
      match.supplement >= 0
        ? match.supplement
        : 0;
    return {
      ...option,
      enabled: typeof match?.enabled === "boolean" ? match.enabled : true,
      supplement,
    };
  });
}
