import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  formatFiscalDocumentNumber,
  splitTaxIncludedAmount,
} from './fiscal-math';
import {
  allocateCreditAmount,
  calculateCreditStamp,
} from './credit-note-math';
import { createFiscalPdf } from './fiscal-pdf';

describe('fiscal math', () => {
  it('splits a tax-inclusive amount using decimal arithmetic and three decimals', () => {
    expect(
      splitTaxIncludedAmount(
        new Prisma.Decimal('107.500'),
        new Prisma.Decimal('7.500'),
      ),
    ).toEqual({
      amountHt: new Prisma.Decimal('100.000'),
      amountVat: new Prisma.Decimal('7.500'),
    });
  });

  it('formats separate test and official sequences from the configured template', () => {
    const date = new Date('2026-12-23T12:00:00.000Z');
    expect(
      formatFiscalDocumentNumber('FAC-{YEAR}-{SEQ:5}', 12, date, 'OFFICIEL'),
    ).toBe('FAC-2026-00012');
    expect(
      formatFiscalDocumentNumber('FAC-{YEAR}-{SEQ:5}', 12, date, 'TEST'),
    ).toBe('TEST-FAC-2026-00012');
  });

  it('rejects a fiscal-number template without one sequence token', () => {
    expect(() =>
      formatFiscalDocumentNumber('FAC-{YEAR}', 1, new Date(), 'TEST'),
    ).toThrow(BadRequestException);
  });

  it('allocates partial credit amounts to three decimals without exceeding the remaining amount', () => {
    expect(
      allocateCreditAmount(
        new Prisma.Decimal('10.000'),
        3,
        1,
        new Prisma.Decimal('3.333'),
      ),
    ).toEqual(new Prisma.Decimal('3.333'));
    expect(
      allocateCreditAmount(
        new Prisma.Decimal('10.000'),
        3,
        2,
        new Prisma.Decimal('5.000'),
      ),
    ).toEqual(new Prisma.Decimal('5.000'));
  });

  it('returns the remaining stamp only when configured and caps partial refunds', () => {
    expect(
      calculateCreditStamp({
        returnStamp: true,
        originalStamp: new Prisma.Decimal('1.000'),
        remainingStamp: new Prisma.Decimal('0.250'),
        originalProductTtc: new Prisma.Decimal('100.000'),
        creditProductTtc: new Prisma.Decimal('50.000'),
        allRemainingCredited: false,
      }),
    ).toEqual(new Prisma.Decimal('0.250'));
    expect(
      calculateCreditStamp({
        returnStamp: false,
        originalStamp: new Prisma.Decimal('1.000'),
        remainingStamp: new Prisma.Decimal('1.000'),
        originalProductTtc: new Prisma.Decimal('100.000'),
        creditProductTtc: new Prisma.Decimal('100.000'),
        allRemainingCredited: true,
      }),
    ).toEqual(new Prisma.Decimal('0'));
  });

  it('generates a PDF document for an immutable counter invoice', async () => {
    const pdf = await createFiscalPdf({
      title: 'FACTURE',
      mode: 'TEST',
      number: 'TEST-FAC-2026-000001',
      issuedAt: new Date('2026-12-23T12:00:00.000Z'),
      seller: { raison_sociale: 'Optique Test' },
      client: { nom_complet: 'Client Test' },
      lines: [
        {
          description: 'Monture optique',
          quantity: 1,
          unitPriceTtc: '119.000',
          totalHt: '110.000',
          vatRate: '8.182',
          totalVat: '9.000',
          totalTtc: '119.000',
        },
      ],
      totals: {
        ht: '110.000',
        vat: '9.000',
        stamp: '1.000',
        ttc: '120.000',
        paid: '50.000',
        due: '70.000',
      },
    });

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
