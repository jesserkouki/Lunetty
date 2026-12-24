import { createFiscalPdf } from './fiscal-pdf';

describe('Fiscal PDF format', () => {
  it('renders a TEST document on an A4 page', async () => {
    const pdf = await createFiscalPdf({
      title: 'FACTURE',
      mode: 'TEST',
      number: 'TEST-FAC-1',
      issuedAt: new Date('2026-01-01T00:00:00.000Z'),
      seller: { raison_sociale: 'Optique test' },
      client: { nom_complet: 'Client test' },
      lines: [],
      totals: {
        ht: '0',
        vat: '0',
        stamp: '0',
        ttc: '0',
      },
    });

    const document = pdf.toString('latin1');
    expect(document.startsWith('%PDF-')).toBe(true);
    expect(document).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(document).toContain('Document de test');
  });
});
