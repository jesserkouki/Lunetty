import { ConflictException } from '@nestjs/common';
import { Prisma, TypeArticleStock } from '@prisma/client';
import { splitTaxIncludedAmount } from './fiscal-math';

export interface CounterOrderRegularizationLine {
  id: string;
  description: string;
  category: TypeArticleStock;
  quantity: number;
  unitPrice: Prisma.Decimal;
  amountTtc: Prisma.Decimal;
}

export interface CounterOrderRegularizationRate {
  rate: Prisma.Decimal;
  totalHt: Prisma.Decimal;
  totalVat: Prisma.Decimal;
  totalTtc: Prisma.Decimal;
}

export function calculateCounterOrderRegularization(input: {
  orderTotalTtc: Prisma.Decimal;
  stamp: Prisma.Decimal;
  lines: CounterOrderRegularizationLine[];
  ratesByCategory: Map<TypeArticleStock, Prisma.Decimal>;
  configurationVersion: number;
}) {
  const { orderTotalTtc, stamp, lines, ratesByCategory, configurationVersion } =
    input;
  if (
    orderTotalTtc.isNegative() ||
    stamp.isNegative() ||
    stamp.greaterThan(orderTotalTtc) ||
    lines.length === 0
  ) {
    throw new ConflictException(
      'Le total convenu, le timbre ou les lignes de commande sont incohérents.',
    );
  }
  const productTotal = lines.reduce(
    (total, line) => total.add(line.amountTtc),
    new Prisma.Decimal(0),
  );
  if (!productTotal.equals(orderTotalTtc)) {
    throw new ConflictException(
      'La somme des lignes ne correspond pas au total TTC convenu.',
    );
  }
  for (const line of lines) {
    if (
      line.amountTtc.isNegative() ||
      line.quantity < 1 ||
      !ratesByCategory.has(line.category)
    ) {
      throw new ConflictException(
        'Une ligne de commande ou son taux de TVA est invalide.',
      );
    }
  }

  const stampAllocation = allocateStamp(lines, stamp, orderTotalTtc);
  const rates = new Map<string, CounterOrderRegularizationRate>();
  const lineSnapshots = lines.map((line) => {
    const vatRate = ratesByCategory.get(line.category)!;
    const lineStamp = stampAllocation.get(line.id)!;
    const taxableTtc = line.amountTtc.sub(lineStamp);
    if (taxableTtc.isNegative()) {
      throw new ConflictException(
        'Le timbre absorbé dépasse le montant TTC d’une ligne.',
      );
    }
    const { amountHt, amountVat } = splitTaxIncludedAmount(taxableTtc, vatRate);
    const rateKey = vatRate.toFixed(3);
    const rateTotals = rates.get(rateKey) ?? {
      rate: vatRate,
      totalHt: new Prisma.Decimal(0),
      totalVat: new Prisma.Decimal(0),
      totalTtc: new Prisma.Decimal(0),
    };
    rateTotals.totalHt = rateTotals.totalHt.add(amountHt);
    rateTotals.totalVat = rateTotals.totalVat.add(amountVat);
    rateTotals.totalTtc = rateTotals.totalTtc.add(taxableTtc);
    rates.set(rateKey, rateTotals);
    return {
      id: line.id,
      unitPriceTtc: taxableTtc
        .div(line.quantity)
        .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP),
      category: line.category,
      vatRate,
      totalHt: amountHt,
      totalVat: amountVat,
      totalTtc: taxableTtc,
      snapshot: {
        categorie: line.category,
        devise: 'TND',
        mode_prix: 'TTC',
        taux_tva: vatRate.toString(),
        total_ht: amountHt.toString(),
        total_tva: amountVat.toString(),
        total_ttc: taxableTtc.toString(),
        prix_unitaire_ttc_facture: taxableTtc
          .div(line.quantity)
          .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP)
          .toString(),
        version_configuration: configurationVersion,
      } satisfies Prisma.InputJsonObject,
    };
  });

  const totalHt = [...rates.values()].reduce(
    (total, rate) => total.add(rate.totalHt),
    new Prisma.Decimal(0),
  );
  const totalVat = [...rates.values()].reduce(
    (total, rate) => total.add(rate.totalVat),
    new Prisma.Decimal(0),
  );
  const totalTaxableTtc = [...rates.values()].reduce(
    (total, rate) => total.add(rate.totalTtc),
    new Prisma.Decimal(0),
  );
  if (!totalHt.add(totalVat).equals(totalTaxableTtc)) {
    throw new ConflictException(
      'La ventilation de TVA ne correspond pas au montant taxable.',
    );
  }
  if (!totalTaxableTtc.add(stamp).equals(orderTotalTtc)) {
    throw new ConflictException(
      'Le total TTC calculé ne correspond pas au montant convenu.',
    );
  }

  return {
    lineSnapshots,
    rates: [...rates.values()].sort((left, right) =>
      left.rate.comparedTo(right.rate),
    ),
    totalHt,
    totalVat,
    stamp,
    totalTtc: orderTotalTtc,
    totalTaxableTtc,
  };
}

function allocateStamp(
  lines: CounterOrderRegularizationLine[],
  stamp: Prisma.Decimal,
  total: Prisma.Decimal,
) {
  if (stamp.isZero()) {
    return new Map(lines.map((line) => [line.id, new Prisma.Decimal(0)]));
  }
  const totalMils = toMils(total);
  const stampMils = toMils(stamp);
  const shares = lines.map((line, index) => {
    const amountMils = toMils(line.amountTtc);
    const numerator = stampMils * amountMils;
    return {
      id: line.id,
      index,
      amountMils,
      shareMils: numerator / totalMils,
      remainder: numerator % totalMils,
    };
  });
  let remainingMils =
    stampMils - shares.reduce((sum, share) => sum + share.shareMils, 0n);
  const remainderOrder = [...shares].sort((left, right) =>
    left.remainder === right.remainder
      ? left.index - right.index
      : left.remainder > right.remainder
        ? -1
        : 1,
  );
  for (const share of remainderOrder) {
    if (remainingMils === 0n) break;
    if (share.amountMils > share.shareMils) {
      share.shareMils += 1n;
      remainingMils -= 1n;
    }
  }
  if (remainingMils !== 0n) {
    throw new ConflictException(
      'Le timbre ne peut pas être réparti sur les lignes de la commande.',
    );
  }
  return new Map(shares.map((share) => [share.id, fromMils(share.shareMils)]));
}

function toMils(value: Prisma.Decimal) {
  const formatted = value.toFixed(3);
  if (!/^(0|[1-9]\d*)\.\d{3}$/.test(formatted)) {
    throw new ConflictException('Un montant monétaire est invalide.');
  }
  return BigInt(formatted.replace('.', ''));
}

function fromMils(value: bigint) {
  const formatted = value.toString().padStart(4, '0');
  return new Prisma.Decimal(`${formatted.slice(0, -3)}.${formatted.slice(-3)}`);
}
