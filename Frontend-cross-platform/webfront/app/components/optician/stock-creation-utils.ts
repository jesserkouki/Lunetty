export type StockCreationType =
  | "MONTURE"
  | "VERRE_VUE"
  | "VERRE_SOLEIL"
  | "LENTILLE";

export function getStockTypeFields(type: StockCreationType) {
  return {
    frame: type === "MONTURE",
    lens: type === "VERRE_VUE" || type === "VERRE_SOLEIL",
    contactLens: type === "LENTILLE",
  };
}

export function canSubmitStockForm(input: {
  identityValid: boolean;
  sellingPriceValid: boolean;
  purchasePriceValid: boolean;
  locationSelected: boolean;
  submitting: boolean;
}): boolean {
  return (
    input.identityValid &&
    input.sellingPriceValid &&
    input.purchasePriceValid &&
    input.locationSelected &&
    !input.submitting
  );
}

export function canCreateWithSelectedImage(input: {
  hasVerifiedOrPrivateImage: boolean;
  hasWebImage: boolean;
  confirmsRights: boolean;
  hasBrandAndReference: boolean;
  submitting: boolean;
}): boolean {
  return (
    (input.hasVerifiedOrPrivateImage || input.hasWebImage) &&
    (!input.hasWebImage ||
      (input.confirmsRights && input.hasBrandAndReference)) &&
    !input.submitting
  );
}

function parseTnd(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,3})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.round(amount * 1000) : null;
}

export function calculateStockMargin(selling: string, purchase: string) {
  const sellingMilli = parseTnd(selling);
  const purchaseMilli = parseTnd(purchase);
  if (
    sellingMilli === null ||
    purchaseMilli === null ||
    sellingMilli <= 0 ||
    purchaseMilli < 0
  ) {
    return null;
  }
  const marginMilli = sellingMilli - purchaseMilli;
  return {
    amount: `${(marginMilli / 1000).toFixed(3)} TND`,
    percent:
      sellingMilli === 0
        ? null
        : `${((marginMilli / sellingMilli) * 100).toFixed(1)} %`,
  };
}

export function isValidLensPower(value: string): boolean {
  if (!value.trim()) return false;
  const normalized = value.trim().replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(normalized)) return false;
  const power = Number(normalized);
  return (
    Number.isFinite(power) &&
    Math.abs(power) <= 20 &&
    Math.abs(power * 4 - Math.round(power * 4)) < 0.000001
  );
}

export function stepLensPower(value: string, delta: -0.25 | 0.25): string {
  const parsed = Number(value.replace(",", "."));
  const current = Number.isFinite(parsed) ? parsed : 0;
  const stepped = Math.max(-20, Math.min(20, current + delta));
  return (Math.round(stepped * 4) / 4).toFixed(2);
}

export function safeImageSearchError(): string {
  return "La recherche web est limitée pour le moment. Réessayez ou continuez sans image.";
}
