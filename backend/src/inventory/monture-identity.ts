export interface ParsedReferenceMonture {
  reference: string | null;
  codeCouleur: string | null;
  calibre: number | null;
  pont: number | null;
  branche: number | null;
}

export function normalizeMontureSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function tokenizeMontureSearch(value: string): string[] {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter(Boolean);
}

export function parseReferenceMonture(texte: string): ParsedReferenceMonture {
  const dimensionMatch = /(?:^|\D)(\d{2})\s*(?:[□▯☐xX×/-]|\s)\s*(\d{2})\s+(\d{3})(?!\d)/u.exec(
    texte,
  );
  const dimensionStart = dimensionMatch?.index ?? texte.length;
  const prefix = texte.slice(0, dimensionStart);
  const parts = prefix.match(/[a-z0-9]+/giu) ?? [];
  const hasSplitBrandReference =
    /^[a-z]{2}$/iu.test(parts[0] ?? '') && /^\d{4}$/u.test(parts[1] ?? '');
  const reference = hasSplitBrandReference
    ? `${parts[0]} ${parts[1]}`
    : parts[0] ?? null;
  const colorPart = hasSplitBrandReference ? parts[2] : parts[1];

  return {
    reference,
    codeCouleur: colorPart && /^[a-z0-9]{3,4}$/iu.test(colorPart) ? colorPart : null,
    calibre: dimensionMatch ? Number(dimensionMatch[1]) : null,
    pont: dimensionMatch ? Number(dimensionMatch[2]) : null,
    branche: dimensionMatch ? Number(dimensionMatch[3]) : null,
  };
}

export function formaterDimensions(
  calibre: number | null | undefined,
  pont: number | null | undefined,
  branche: number | null | undefined,
): string {
  if (calibre == null || pont == null || branche == null) return '';
  return `${calibre} □ ${pont} · ${branche}`;
}

export function buildMontureSearchText(values: Array<string | number | null | undefined>): string {
  return normalizeMontureSearch(values.filter((value) => value != null).join(' '));
}
