import { ConflictException } from '@nestjs/common';
import { Prisma, TypeArticleStock } from '@prisma/client';
import { calculateCounterOrderRegularization } from './counter-order-regularization-math';

describe('calculateCounterOrderRegularization', () => {
  const rate = new Prisma.Decimal('19');
  const base = {
    orderTotalTtc: new Prisma.Decimal('100.000'),
    stamp: new Prisma.Decimal('1.000'),
    ratesByCategory: new Map([[TypeArticleStock.MONTURE, rate]]),
    configurationVersion: 4,
  };

  it('absorbs configured stamp within the agreed TTC and calculates VAT on the remainder', () => {
    const result = calculateCounterOrderRegularization({
      ...base,
      lines: [
        {
          id: 'line-1',
          description: 'Monture',
          category: TypeArticleStock.MONTURE,
          quantity: 1,
          unitPrice: new Prisma.Decimal('100.000'),
          amountTtc: new Prisma.Decimal('100.000'),
        },
      ],
    });

    expect(result.totalHt.toFixed(3)).toBe('83.193');
    expect(result.totalVat.toFixed(3)).toBe('15.807');
    expect(result.stamp.toFixed(3)).toBe('1.000');
    expect(result.totalTtc.toFixed(3)).toBe('100.000');
    expect(
      result.totalHt.add(result.totalVat).add(result.stamp).toFixed(3),
    ).toBe('100.000');
    expect(result.rates).toMatchObject([
      {
        rate: new Prisma.Decimal('19'),
        totalHt: new Prisma.Decimal('83.193'),
        totalVat: new Prisma.Decimal('15.807'),
        totalTtc: new Prisma.Decimal('99.000'),
      },
    ]);
  });

  it('aggregates different VAT rates separately and keeps allocated stamp exact', () => {
    const result = calculateCounterOrderRegularization({
      ...base,
      stamp: new Prisma.Decimal('0.500'),
      lines: [
        {
          id: 'line-1',
          description: 'Monture',
          category: TypeArticleStock.MONTURE,
          quantity: 1,
          unitPrice: new Prisma.Decimal('60.000'),
          amountTtc: new Prisma.Decimal('60.000'),
        },
        {
          id: 'line-2',
          description: 'Lentilles',
          category: TypeArticleStock.LENTILLE,
          quantity: 1,
          unitPrice: new Prisma.Decimal('40.000'),
          amountTtc: new Prisma.Decimal('40.000'),
        },
      ],
      ratesByCategory: new Map([
        [TypeArticleStock.MONTURE, new Prisma.Decimal('19')],
        [TypeArticleStock.LENTILLE, new Prisma.Decimal('7')],
      ]),
    });

    expect(result.rates).toHaveLength(2);
    expect(
      result.rates
        .reduce((sum, entry) => sum.add(entry.totalTtc), new Prisma.Decimal(0))
        .add(result.stamp)
        .toFixed(3),
    ).toBe('100.000');
  });

  it('refuses a stamp larger than the agreed total', () => {
    expect(() =>
      calculateCounterOrderRegularization({
        ...base,
        stamp: new Prisma.Decimal('100.001'),
        lines: [
          {
            id: 'line-1',
            description: 'Monture',
            category: TypeArticleStock.MONTURE,
            quantity: 1,
            unitPrice: new Prisma.Decimal('100.000'),
            amountTtc: new Prisma.Decimal('100.000'),
          },
        ],
      }),
    ).toThrow(ConflictException);
  });

  it('uses zero stamp only when zero is the configured amount', () => {
    const result = calculateCounterOrderRegularization({
      ...base,
      stamp: new Prisma.Decimal('0.000'),
      lines: [
        {
          id: 'line-1',
          description: 'Monture',
          category: TypeArticleStock.MONTURE,
          quantity: 1,
          unitPrice: new Prisma.Decimal('100.000'),
          amountTtc: new Prisma.Decimal('100.000'),
        },
      ],
    });

    expect(result.stamp.toFixed(3)).toBe('0.000');
    expect(result.totalHt.add(result.totalVat).toFixed(3)).toBe('100.000');
  });

  it('refuses inconsistent order and line totals', () => {
    expect(() =>
      calculateCounterOrderRegularization({
        ...base,
        lines: [
          {
            id: 'line-1',
            description: 'Monture',
            category: TypeArticleStock.MONTURE,
            quantity: 1,
            unitPrice: new Prisma.Decimal('99.000'),
            amountTtc: new Prisma.Decimal('99.000'),
          },
        ],
      }),
    ).toThrow(ConflictException);
  });
});
