const TND_PRICE_PATTERN = /^(?:0|[1-9]\d{0,8})(?:[.,]\d{1,3})?$/;

export function isValidTndPrice(value: string): boolean {
  return TND_PRICE_PATTERN.test(value);
}

export function normalizeTndPrice(value: string): string {
  return value.replace(",", ".");
}

export function isValidPositiveTndPrice(value: string): boolean {
  return (
    isValidTndPrice(value) && Number(normalizeTndPrice(value)) > 0
  );
}
