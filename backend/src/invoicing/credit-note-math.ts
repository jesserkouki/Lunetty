import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export function allocateCreditAmount(
  original: Prisma.Decimal,
  originalQuantity: number,
  requestedQuantity: number,
  remaining: Prisma.Decimal,
) {
  if (
    originalQuantity < 1 ||
    requestedQuantity < 1 ||
    requestedQuantity > originalQuantity ||
    original.lt(0) ||
    remaining.lt(0)
  ) {
    throw new BadRequestException('La répartition du montant de l’avoir est invalide.');
  }
  const requested = original
    .mul(requestedQuantity)
    .div(originalQuantity)
    .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
  return requested.lessThan(remaining) ? requested : remaining;
}

export function calculateCreditStamp(input: {
  returnStamp: boolean;
  originalStamp: Prisma.Decimal;
  remainingStamp: Prisma.Decimal;
  originalProductTtc: Prisma.Decimal;
  creditProductTtc: Prisma.Decimal;
  allRemainingCredited: boolean;
}) {
  const {
    returnStamp,
    originalStamp,
    remainingStamp,
    originalProductTtc,
    creditProductTtc,
    allRemainingCredited,
  } = input;
  if (!returnStamp || remainingStamp.lte(0)) {
    return new Prisma.Decimal(0);
  }
  if (allRemainingCredited) return remainingStamp;
  if (originalProductTtc.lte(0) || creditProductTtc.lte(0)) {
    return new Prisma.Decimal(0);
  }
  const proportional = originalStamp
    .mul(creditProductTtc)
    .div(originalProductTtc)
    .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
  return proportional.lessThan(remainingStamp)
    ? proportional
    : remainingStamp;
}
