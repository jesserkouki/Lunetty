import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const HUNDRED = new Prisma.Decimal(100);

export function splitTaxIncludedAmount(
  amountTtc: Prisma.Decimal,
  ratePercent: Prisma.Decimal,
) {
  if (amountTtc.lt(0) || ratePercent.lt(0) || ratePercent.gt(HUNDRED)) {
    throw new BadRequestException('Montant TTC ou taux de TVA invalide.');
  }
  const amountHt = amountTtc
    .mul(HUNDRED)
    .div(HUNDRED.add(ratePercent))
    .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
  return {
    amountHt,
    amountVat: amountTtc.sub(amountHt).toDecimalPlaces(3),
  };
}

export function formatFiscalDocumentNumber(
  template: string,
  sequence: number,
  date: Date,
  mode: 'TEST' | 'OFFICIEL',
): string {
  const sequenceTokens = [...template.matchAll(/\{SEQ(?::(\d{1,2}))?\}/g)];
  const yearTokens = template.match(/\{YEAR\}/g) ?? [];
  const withoutKnownTokens = template
    .replace(/\{SEQ(?::\d{1,2})?\}/g, '')
    .replace(/\{YEAR\}/g, '');
  if (
    sequenceTokens.length !== 1 ||
    yearTokens.length > 1 ||
    /[{}]/.test(withoutKnownTokens) ||
    sequence < 1
  ) {
    throw new BadRequestException(
      'Le format du numéro fiscal doit contenir exactement un jeton {SEQ}.',
    );
  }
  const width = Number(sequenceTokens[0][1] ?? 1);
  if (width < 1 || width > 12) {
    throw new BadRequestException('La largeur du numéro fiscal est invalide.');
  }
  const formatted = template
    .replace(/\{YEAR\}/g, String(date.getUTCFullYear()))
    .replace(/\{SEQ(?::\d{1,2})?\}/, String(sequence).padStart(width, '0'));
  const result = mode === 'TEST' ? `TEST-${formatted}` : formatted;
  if (result.length > 100) {
    throw new BadRequestException('Le numéro fiscal formaté est trop long.');
  }
  return result;
}
