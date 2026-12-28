import { Prisma, TypeArticleStock } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AfterSalesService } from '../after-sales/after-sales.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { InvoicingService } from './invoicing.service';
import * as fiscalPdf from './fiscal-pdf';
import { FiscalPdfInput } from './fiscal-pdf';

describe('counter invoice and credit note PDFs', () => {
  const userId = 'user-id';
  const storeId = 'store-id';
  const orderId = 'order-id';
  const invoiceId = 'invoice-id';
  const medicalSentinel = 'MEDICAL-SENTINEL-SPHERE';

  function fiscalProfile() {
    return {
      id: 'profile-id',
      version: 1,
      raison_sociale: 'Optique Test',
      adresse_fiscale: 'Adresse Test',
      identifiant_fiscal: 'MF-STORE-1',
      registre_commerce: null,
      telephone: null,
      email: null,
      timbre_a_rendre_avoir: false,
      montant_timbre: new Prisma.Decimal(0),
      format_numero_facture: 'FAC-{SEQ:6}',
      format_numero_avoir: 'AV-{SEQ:6}',
      configuration_validee_le: null,
      taux_tva: Object.values(TypeArticleStock).map((categorie) => ({
        categorie,
        taux: new Prisma.Decimal(0),
      })),
    };
  }

  function serviceFor(transaction: Record<string, unknown>) {
    const prisma = {
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback(transaction),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
    };
    const afterSales = {
      onInvoiceIssued: jest.fn().mockResolvedValue(undefined),
      onCreditNoteIssued: jest.fn().mockResolvedValue(undefined),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    return new InvoicingService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      afterSales as unknown as AfterSalesService,
    );
  }

  function capturePdfInputs() {
    const inputs: FiscalPdfInput[] = [];
    jest
      .spyOn(fiscalPdf, 'createFiscalPdf')
      .mockImplementation(async (input) => {
        inputs.push(input);
        return Buffer.from('%PDF-test');
      });
    return inputs;
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates an invoice PDF without prescription fields', async () => {
    const inputs = capturePdfInputs();
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: orderId, dernier_numero: 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      configurationFacturationMagasin: {
        findUnique: jest.fn().mockResolvedValue(fiscalProfile()),
      },
      factureComptoir: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: invoiceId,
          commande_id: orderId,
          mode: 'TEST',
          numero: 'FAC-000001',
          devise: 'TND',
          total_ttc: new Prisma.Decimal('98.000'),
        }),
      },
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: orderId,
          numero_commande: 'LUN-1',
          statut: 'TERMINE',
          devise: 'TND',
          sous_total: new Prisma.Decimal('98.000'),
          total_taxes: new Prisma.Decimal(0),
          total_timbre_fiscal: new Prisma.Decimal(0),
          total_general: new Prisma.Decimal('98.000'),
          ventilation_taxes: { mode_prix: 'TTC' },
          terminee_le: new Date('2026-01-01T00:00:00.000Z'),
          client_magasin: {
            prenom: 'Client',
            nom: 'Test',
            telephone: '',
            email: '',
            adresse_ligne: '1 rue du test',
            adresse_ville: 'Tunis',
            identifiant_fiscal: 'MF-CLIENT-1',
          },
          articles: [
            {
              id: 'order-line-id',
              instantane_nom_produit: 'Verre de vue',
              quantite: 1,
              prix_unitaire: new Prisma.Decimal('100.000'),
              montant_remise: new Prisma.Decimal('2.000'),
              total_ligne: new Prisma.Decimal('98.000'),
              instantane_taxe: {
                categorie: TypeArticleStock.VERRE_VUE,
                total_ht: '98',
                taux_tva: '0',
                total_tva: '0',
                total_ttc: '98',
              },
              caracteristiques_verre: {
                sphere: medicalSentinel,
              },
            },
          ],
          paiements: [],
        }),
      },
    };
    const service = serviceFor(transaction);

    const preview = await service.previewInvoice(userId, storeId, orderId);
    await service.issueInvoice(userId, storeId, orderId, {
      confirmation: true,
      preview_hash: preview.preview_hash,
    });

    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({
      title: 'FACTURE',
      seller: { identifiant_fiscal: 'MF-STORE-1' },
      client: {
        adresse: '1 rue du test, Tunis',
        identifiant_fiscal: 'MF-CLIENT-1',
      },
      lines: [
        {
          description: 'Verre de vue',
          quantity: 1,
          discountTtc: '2',
        },
      ],
      vatBreakdown: [
        {
          rate: '0',
          totalHt: '98',
          totalVat: '0',
          totalTtc: '98',
        },
      ],
      totals: { discount: '2' },
    });
    expect(JSON.stringify(inputs)).not.toContain(medicalSentinel);
  });

  it('returns an existing TEST invoice instead of issuing a second official invoice', async () => {
    const existing = {
      id: invoiceId,
      commande_id: orderId,
      mode: 'TEST',
      numero: 'TEST-FAC-000001',
      devise: 'TND',
    };
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: orderId }]),
      factureComptoir: {
        findFirst: jest.fn().mockResolvedValue(existing),
        create: jest.fn(),
      },
    };
    const service = serviceFor(transaction);

    await expect(
      service.issueInvoice(userId, storeId, orderId, {
        confirmation: true,
        preview_hash: 'a'.repeat(64),
      }),
    ).resolves.toBe(existing);
    expect(transaction.factureComptoir.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { magasin_id: storeId, commande_id: orderId },
      }),
    );
    expect(transaction.factureComptoir.create).not.toHaveBeenCalled();
  });

  it('blocks invoice preview when the client address is missing', async () => {
    const transaction = {
      configurationFacturationMagasin: {
        findUnique: jest.fn().mockResolvedValue(fiscalProfile()),
      },
      factureComptoir: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: orderId,
          numero_commande: 'LUN-1',
          statut: 'TERMINE',
          devise: 'TND',
          sous_total: new Prisma.Decimal('100.000'),
          total_taxes: new Prisma.Decimal(0),
          total_timbre_fiscal: new Prisma.Decimal(0),
          total_general: new Prisma.Decimal('100.000'),
          ventilation_taxes: { mode_prix: 'TTC' },
          client_magasin: {
            prenom: 'Client',
            nom: 'Test',
            telephone: null,
            email: null,
            adresse_ligne: null,
            adresse_ville: null,
            identifiant_fiscal: null,
          },
          articles: [
            {
              id: 'line-1',
              instantane_nom_produit: 'Monture',
              quantite: 1,
              prix_unitaire: new Prisma.Decimal('100.000'),
              montant_remise: new Prisma.Decimal(0),
              instantane_taxe: {
                categorie: TypeArticleStock.MONTURE,
                total_ht: '100',
                taux_tva: '0',
                total_tva: '0',
                total_ttc: '100',
              },
            },
          ],
          paiements: [],
        }),
      },
    };
    const service = serviceFor(transaction);

    await expect(
      service.previewInvoice(userId, storeId, orderId),
    ).rejects.toThrow('Adresse du client manquante');
  });

  it('blocks preview when the store fiscal identifier is missing', async () => {
    const profile = fiscalProfile();
    profile.identifiant_fiscal = null;
    const transaction = {
      configurationFacturationMagasin: {
        findUnique: jest.fn().mockResolvedValue(profile),
      },
    };
    const service = serviceFor(transaction);

    await expect(
      service.previewInvoice(userId, storeId, orderId),
    ).rejects.toThrow('matricule fiscal de la boutique');
  });

  it('creates a credit note PDF without prescription fields', async () => {
    const inputs = capturePdfInputs();
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: invoiceId, dernier_numero: 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      factureComptoir: {
        findFirst: jest.fn().mockResolvedValue({
          id: invoiceId,
          commande_id: orderId,
          mode: 'TEST',
          numero: 'FAC-000001',
          devise: 'TND',
          total_timbre: new Prisma.Decimal(0),
          total_ttc: new Prisma.Decimal('100.000'),
          boutique_snapshot: { raison_sociale: 'Optique Test' },
          client_snapshot: { nom_complet: 'Client Test' },
          taxes_snapshot: {
            timbre_a_rendre_avoir: false,
            format_numero_avoir: 'AV-{SEQ:6}',
          },
          lignes: [
            {
              id: 'invoice-line-id',
              description: 'Verre de vue',
              categorie: TypeArticleStock.VERRE_VUE,
              quantite: 1,
              total_ht: new Prisma.Decimal('100.000'),
              taux_tva: new Prisma.Decimal(0),
              total_tva: new Prisma.Decimal(0),
              total_ttc: new Prisma.Decimal('100.000'),
              caracteristiques_verre: {
                sphere: medicalSentinel,
              },
            },
          ],
        }),
      },
      avoirComptoir: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({
          id: 'credit-note-id',
          facture_id: invoiceId,
          numero: 'AV-000001',
        }),
      },
    };
    const service = serviceFor(transaction);

    await service.createCreditNote(userId, storeId, invoiceId, {
      type: 'TOTAL',
      motif: 'Retour intégral',
    });

    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({
      title: 'AVOIR',
      lines: [{ description: 'Verre de vue', quantity: 1 }],
    });
    expect(JSON.stringify(inputs)).not.toContain(medicalSentinel);
  });
});
