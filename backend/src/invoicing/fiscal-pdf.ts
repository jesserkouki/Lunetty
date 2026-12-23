import PDFDocument from 'pdfkit';
import { Prisma } from '@prisma/client';

export interface FiscalPdfInput {
  title: 'FACTURE' | 'AVOIR';
  mode: 'TEST' | 'OFFICIEL';
  number: string;
  issuedAt: Date;
  relatedNumber?: string;
  reason?: string;
  seller: Record<string, string>;
  client: Record<string, string>;
  lines: Array<{
    description: string;
    quantity: number;
    unitPriceTtc: string;
    discountTtc?: string;
    totalHt: string;
    vatRate: string;
    totalVat: string;
    totalTtc: string;
  }>;
  vatBreakdown?: Array<{
    rate: string;
    totalHt: string;
    totalVat: string;
    totalTtc: string;
  }>;
  payments?: Array<{ amount: string; paidAt: string; method: string }>;
  totals: {
    discount?: string;
    ht: string;
    vat: string;
    stamp: string;
    ttc: string;
    paid?: string;
    due?: string;
  };
}

export function createFiscalPdf(input: FiscalPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      margins: { top: 48, right: 48, bottom: 48, left: 48 },
      info: {
        Title: `${input.title} ${input.number}`,
        Author: input.seller.raison_sociale || 'Lunetty',
        Subject: input.mode === 'TEST' ? 'Document de test' : 'Document fiscal',
      },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('error', reject);
    document.on('end', () => resolve(Buffer.concat(chunks)));

    document.font('Helvetica-Bold').fontSize(18).text(input.title, {
      align: 'left',
    });
    if (input.mode === 'TEST') {
      document
        .fillColor('#b42318')
        .fontSize(14)
        .text('TEST — DOCUMENT DE SIMULATION', { align: 'right' })
        .fillColor('#111827');
    }
    document
      .font('Helvetica')
      .fontSize(10)
      .text(`N° ${input.number}`)
      .text(`Date : ${input.issuedAt.toISOString().slice(0, 10)}`);
    if (input.relatedNumber) {
      document.text(`Document d’origine : ${input.relatedNumber}`);
    }
    if (input.reason) document.text(`Motif : ${input.reason}`);

    document.moveDown();
    writeParty(document, 'Vendeur', input.seller, [
      ['raison_sociale', 'Raison sociale'],
      ['adresse_fiscale', 'Adresse fiscale'],
      ['identifiant_fiscal', 'Matricule fiscal'],
      ['registre_commerce', 'Registre du commerce'],
      ['telephone', 'Téléphone'],
      ['email', 'E-mail'],
    ]);
    document.moveDown(0.5);
    writeParty(document, 'Client', input.client, [
      ['nom_complet', 'Client'],
      ['adresse', 'Adresse'],
      ['identifiant_fiscal', 'Matricule fiscal'],
      ['telephone', 'Téléphone'],
      ['email', 'E-mail'],
    ]);

    document.moveDown();
    document.font('Helvetica-Bold').text('Détail');
    document.font('Helvetica');
    for (const line of input.lines) {
      document
        .moveDown(0.35)
        .font('Helvetica-Bold')
        .text(line.description, { width: 500 });
      document
        .font('Helvetica')
        .text(
          `Qté ${line.quantity} · PU TTC ${formatTnd(line.unitPriceTtc)} TND · ` +
            `${line.discountTtc === undefined ? '' : `Remise ${formatTnd(line.discountTtc)} TND · `}` +
            `HT ${formatTnd(line.totalHt)} TND · TVA ${line.vatRate}% ` +
            `(${formatTnd(line.totalVat)} TND) · TTC ${formatTnd(line.totalTtc)} TND`,
          { width: 500 },
        );
    }

    document.moveDown();
    if (input.vatBreakdown?.length) {
      document.font('Helvetica-Bold').text('Récapitulatif TVA par taux');
      document.font('Helvetica');
      for (const rate of input.vatBreakdown) {
        document.text(
          `${rate.rate}% · HT ${formatTnd(rate.totalHt)} TND · ` +
            `TVA ${formatTnd(rate.totalVat)} TND · TTC ${formatTnd(rate.totalTtc)} TND`,
        );
      }
      document.moveDown();
    }
    document.font('Helvetica-Bold').text('Totaux', { align: 'right' });
    document.font('Helvetica');
    const totalRows: Array<[string, string | undefined]> = [
      ['Remises', input.totals.discount],
      ['Total HT', input.totals.ht],
      ['TVA', input.totals.vat],
      ['Timbre fiscal', input.totals.stamp],
      ['Total TTC', input.totals.ttc],
      ['Acomptes nets encaissés à l’émission', input.totals.paid],
      ['Reste à payer à l’émission', input.totals.due],
    ];
    for (const [label, value] of totalRows) {
      if (value === undefined) continue;
      document.text(`${label} : ${formatTnd(value)} TND`, { align: 'right' });
    }
    if (input.payments?.length) {
      document.moveDown(0.5).font('Helvetica-Bold').text('Paiements enregistrés');
      document.font('Helvetica');
      for (const payment of input.payments) {
        document.text(
          `${payment.paidAt || 'Date non renseignée'} · ${payment.method || 'Mode non renseigné'} · ` +
            `${formatTnd(payment.amount)} TND`,
        );
      }
    }
    document.end();
  });
}

function writeParty(
  document: PDFKit.PDFDocument,
  title: string,
  party: Record<string, string>,
  fields: Array<[string, string]>,
) {
  document.font('Helvetica-Bold').text(title);
  document.font('Helvetica');
  for (const [key, label] of fields) {
    const value = party[key]?.trim();
    if (value) document.text(`${label} : ${value}`);
  }
}

function formatTnd(value: string): string {
  return new Prisma.Decimal(value).toFixed(3).replace('.', ',');
}
