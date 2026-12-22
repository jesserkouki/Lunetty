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

export const MAX_LENS_OPTIONS = 30;

export const LENS_OPTION_CATALOG: readonly LensOptionDefinition[] = [
  { id: "design_unifocal", label: "Unifocal", category: "design" },
  { id: "design_bifocal", label: "Bifocal", category: "design" },
  { id: "design_progressive", label: "Progressif", category: "design" },
  { id: "design_reading", label: "Lecture", category: "design" },
  { id: "treatment_blue_light", label: "Filtre lumière bleue", category: "treatment" },
  { id: "treatment_photochromic", label: "Photochromique", category: "treatment" },
  { id: "treatment_polarized", label: "Polarisé", category: "treatment" },
  { id: "treatment_anti_reflective", label: "Anti-reflet", category: "treatment" },
  { id: "treatment_scratch_resistant", label: "Anti-rayure", category: "treatment" },
  { id: "treatment_uv_protection", label: "Protection UV", category: "treatment" },
];

export function getLensOptionPrices(value: unknown): LensOptionPrice[] {
  const saved = Array.isArray(value) ? value : [];
  const configuredCatalog = LENS_OPTION_CATALOG.map((option) => {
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

  const customOptions = saved.flatMap((item): LensOptionPrice[] => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const option = item as Record<string, unknown>;
    if (
      typeof option.id !== "string" ||
      !option.id.startsWith("custom-") ||
      typeof option.label !== "string" ||
      !option.label.trim() ||
      (option.category !== "design" && option.category !== "treatment")
    ) {
      return [];
    }

    return [{
      id: option.id,
      label: option.label.trim(),
      category: option.category,
      enabled: typeof option.enabled === "boolean" ? option.enabled : true,
      supplement:
        typeof option.supplement === "number" &&
        Number.isFinite(option.supplement) &&
        option.supplement >= 0
          ? option.supplement
          : 0,
    }];
  });

  return [...configuredCatalog, ...customOptions].slice(0, MAX_LENS_OPTIONS);
}
