import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma, TypeArticleStock } from '@prisma/client';
import { InvoicingService } from './invoicing.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { AuditService } from '../audit/audit.service';

describe('InvoicingService permissions', () => {
  const userId = 'user-id';
  const storeId = 'store-id';
  const authorization = {
    requirePermission: jest.fn(),
    requireMembership: jest.fn(),
  };
  const prisma = {
    $transaction: jest.fn(),
    configurationFacturationMagasin: { findUnique: jest.fn() },
    commande: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };
  const service = new InvoicingService(
    prisma as unknown as PrismaService,
    authorization as unknown as StoreAuthorizationService,
    {} as AuditService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Counter-order fiscal regularization', () => {
    const userId = 'owner-id';
    const storeId = 'store-id';
    const orderId = 'order-id';

    function createHarness(options?: {
      owner?: boolean;
      historical?: boolean;
      stamp?: string;
    }) {
      const order = {
        id: orderId,
        numero_commande: 'LUN-COUNTER-1',
        statut: 'CONFIRME',
        canal_vente: 'COMPTOIR',
        devise: 'TND',
        sous_total: new Prisma.Decimal('100.000'),
        total_remise: new Prisma.Decimal('0.000'),
        total_taxes: new Prisma.Decimal('0.000'),
        total_timbre_fiscal: new Prisma.Decimal('0.000'),
        total_general: new Prisma.Decimal('100.000'),
        ventilation_taxes: options?.historical
          ? null
          : {
              mode_prix: 'TTC',
              statut: 'NON_FACTURABLE',
              raisons: ['PROFIL_FISCAL_ABSENT'],
            },
        articles: [
          {
            id: 'line-id',
            instantane_nom_produit: 'Monture test',
            instantane_variante: { type_article: 'MONTURE' },
            quantite: 1,
            prix_unitaire: new Prisma.Decimal('100.000'),
            total_ligne: new Prisma.Decimal('100.000'),
            instantane_taxe: null,
            stock: { type_article: TypeArticleStock.MONTURE },
          },
        ],
        paiements: [
          {
            id: 'payment-id',
            statut: 'REUSSI',
            montant: new Prisma.Decimal('20.000'),
            paye_le: new Date('2026-12-22T10:00:00.000Z'),
            mode_encaissement: 'ESPECES',
            remboursements: [],
          },
        ],
      };
      const profile = {
        id: 'profile-id',
        version: 3,
        raison_sociale: 'Optique test',
        adresse_fiscale: 'Adresse fiscale',
        identifiant_fiscal: 'MF-TEST-1',
        timbre_a_rendre_avoir: false,
        montant_timbre: new Prisma.Decimal(options?.stamp ?? '1.000'),
        format_numero_facture: 'FAC-{SEQ:6}',
        format_numero_avoir: 'AV-{SEQ:6}',
        taux_tva: Object.values(TypeArticleStock).map((categorie) => ({
          categorie,
          taux: new Prisma.Decimal(categorie === 'MONTURE' ? '19' : '7'),
        })),
      };
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: orderId }]),
        commande: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockImplementation(({ data }) =>
            Promise.resolve({
              id: orderId,
              numero_commande: order.numero_commande,
              total_general: order.total_general,
              sous_total: data.sous_total,
              total_remise: data.total_remise,
              total_taxes: data.total_taxes,
              total_timbre_fiscal: data.total_timbre_fiscal,
            }),
          ),
        },
        factureComptoir: { findFirst: jest.fn().mockResolvedValue(null) },
        configurationFacturationMagasin: {
          findUnique: jest.fn().mockResolvedValue(profile),
        },
      };
      const prisma = {
        $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
          callback(tx),
        ),
      };
      const authorization = {
        requireMembership: jest
          .fn()
          .mockImplementation(() =>
            options?.owner === false
              ? Promise.reject(new ForbiddenException())
              : Promise.resolve({ role: 'PROPRIETAIRE' }),
          ),
      };
      const audit = { record: jest.fn().mockResolvedValue(undefined) };
      const service = new InvoicingService(
        prisma as unknown as PrismaService,
        authorization as unknown as StoreAuthorizationService,
        audit as unknown as AuditService,
      );
      return { service, prisma, tx, order, audit, authorization };
    }

    it('limits preview and confirmation to an active store owner', async () => {
      const { service, prisma } = createHarness({ owner: false });

      await expect(
        service.previewCounterOrderRegularization(userId, storeId, orderId),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.confirmCounterOrderRegularization(userId, storeId, orderId, {
          confirmation: true,
          preview_hash: 'a'.repeat(64),
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('previews tax by rate, absorbs the configured stamp, and preserves collected payments', async () => {
      const { service, tx } = createHarness();
      const preview = await service.previewCounterOrderRegularization(
        userId,
        storeId,
        orderId,
      );

      expect(preview).toMatchObject({
        total_ht: '83.193',
        total_tva: '15.807',
        total_timbre: '1.000',
        total_ttc: '100.000',
        timbre_absorbe_par_magasin: true,
        montant_encaisse: '20.000',
        reste_a_payer: '80.000',
        ventilation_tva: [
          {
            taux_tva: '19.000',
            total_ht: '83.193',
            total_tva: '15.807',
            total_ttc: '99.000',
          },
        ],
      });
      expect(tx.commande.update).not.toHaveBeenCalled();
    });

    it('does not make historical orders eligible for recalculation', async () => {
      const { service, tx } = createHarness({ historical: true });

      await expect(
        service.previewCounterOrderRegularization(userId, storeId, orderId),
      ).rejects.toThrow(ConflictException);
      expect(tx.commande.update).not.toHaveBeenCalled();
    });

    it('requires the preview hash and audits confirmation without changing TTC or payments', async () => {
      const { service, tx, order, audit } = createHarness();
      const preview = await service.previewCounterOrderRegularization(
        userId,
        storeId,
        orderId,
      );
      const result = await service.confirmCounterOrderRegularization(
        userId,
        storeId,
        orderId,
        {
          confirmation: true,
          preview_hash: preview.preview_hash,
        },
      );

      expect(result).toMatchObject({
        total_ttc: new Prisma.Decimal('100.000'),
        montant_encaisse: new Prisma.Decimal('20.000'),
        reste_a_payer: new Prisma.Decimal('80.000'),
        timbre_absorbe_par_magasin: true,
      });
      const updateData = tx.commande.update.mock.calls[0][0].data;
      expect(updateData).not.toHaveProperty('total_general');
      expect(updateData).not.toHaveProperty('paiements');
      expect(updateData.total_remise).toEqual(new Prisma.Decimal('1.000'));
      expect(updateData.ventilation_taxes).toMatchObject({
        statut: 'REGULARISE',
        total_ttc: '100.000',
        total_timbre: '1.000',
        timbre_absorbe_par_magasin: true,
      });
      expect(order.total_general).toEqual(new Prisma.Decimal('100.000'));
      expect(order.paiements[0].montant).toEqual(new Prisma.Decimal('20.000'));
      expect(audit.record).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          action: 'invoice.counter_order_regularized',
          entityId: orderId,
          after: expect.objectContaining({
            totalTtc: '100.000',
            totalPaid: '20.000',
            paymentsUnchanged: true,
            stampAbsorbedByStore: true,
          }),
        }),
      );
    });

    it('rejects confirmation if the preview is stale', async () => {
      const { service, tx } = createHarness();

      await expect(
        service.confirmCounterOrderRegularization(userId, storeId, orderId, {
          confirmation: true,
          preview_hash: 'a'.repeat(64),
        }),
      ).rejects.toThrow(ConflictException);
      expect(tx.commande.update).not.toHaveBeenCalled();
    });

    it('rejects a configured stamp greater than the agreed total', async () => {
      const { service } = createHarness({ stamp: '100.001' });

      await expect(
        service.previewCounterOrderRegularization(userId, storeId, orderId),
      ).rejects.toThrow(ConflictException);
    });
  });

  it('requires issue permission before starting invoice work', async () => {
    authorization.requirePermission.mockRejectedValue(new ForbiddenException());

    await expect(
      service.issueInvoice(userId, storeId, 'order-id', {
        confirmation: true,
        preview_hash: 'a'.repeat(64),
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      userId,
      storeId,
      'invoices.issue',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires dedicated permission before creating a credit note', async () => {
    authorization.requirePermission.mockRejectedValue(new ForbiddenException());

    await expect(
      service.createCreditNote(userId, storeId, 'invoice-id', {
        type: 'TOTAL',
        motif: 'Correction',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      userId,
      storeId,
      'invoices.create_credit_note',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires issue permission before listing orders awaiting an invoice', async () => {
    authorization.requirePermission.mockRejectedValue(new ForbiddenException());

    await expect(
      service.listOrdersAwaitingInvoice(userId, storeId, {
        page: 1,
        limit: 20,
        skip: 0,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      userId,
      storeId,
      'invoices.issue',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('lists only completed counter orders without any existing invoice', async () => {
    authorization.requirePermission.mockResolvedValue({});
    prisma.configurationFacturationMagasin.findUnique.mockResolvedValue({
      configuration_validee_le: null,
      taux_tva: [],
    });
    prisma.commande.findMany.mockResolvedValue([]);
    prisma.commande.count.mockResolvedValue(0);
    prisma.$transaction.mockResolvedValue([[], 0]);

    await expect(
      service.listOrdersAwaitingInvoice(userId, storeId, {
        page: 1,
        limit: 20,
        skip: 0,
      }),
    ).resolves.toMatchObject({ data: [], mode_cible: 'TEST' });
    expect(prisma.commande.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          magasin_id: storeId,
          canal_vente: 'COMPTOIR',
          terminee_le: { not: null },
          statut: {
            notIn: ['ANNULE', 'REMBOURSE', 'PARTIELLEMENT_REMBOURSE'],
          },
          factures_comptoir: { none: {} },
        }),
      }),
    );
  });

  it('marks orders without saved fiscal snapshots as non-invoiceable', async () => {
    authorization.requirePermission.mockResolvedValue({});
    prisma.configurationFacturationMagasin.findUnique.mockResolvedValue({
      configuration_validee_le: null,
      raison_sociale: 'Optique Test',
      adresse_fiscale: 'Adresse Test',
      identifiant_fiscal: 'MF-STORE-1',
      timbre_a_rendre_avoir: false,
      taux_tva: ['MONTURE', 'VERRE_VUE', 'VERRE_SOLEIL', 'LENTILLE'].map(
        (categorie) => ({ categorie }),
      ),
    });
    const orders = [
      {
        id: 'legacy-order',
        ventilation_taxes: null,
        articles: [{ instantane_taxe: null }],
      },
      {
        id: 'ready-order',
        ventilation_taxes: { mode_prix: 'TTC' },
        articles: [
          {
            instantane_taxe: {
              categorie: 'MONTURE',
              devise: 'TND',
              mode_prix: 'TTC',
              taux_tva: '7',
              total_ht: '10',
              total_tva: '0.7',
              total_ttc: '10.7',
            },
          },
        ],
        client_magasin: {
          prenom: 'Client',
          nom: 'Test',
          adresse_ligne: '1 rue Test',
          adresse_ville: 'Tunis',
        },
      },
      {
        id: 'new-unconfigured-order',
        ventilation_taxes: {
          mode_prix: 'TTC',
          statut: 'NON_FACTURABLE',
          raisons: ['PROFIL_FISCAL_ABSENT'],
        },
        articles: [{ instantane_taxe: null }],
      },
    ];
    prisma.commande.findMany.mockResolvedValue(orders);
    prisma.commande.count.mockResolvedValue(3);
    prisma.$transaction.mockResolvedValue([orders, 3]);

    await expect(
      service.listOrdersAwaitingInvoice(userId, storeId, {
        page: 1,
        limit: 20,
        skip: 0,
      }),
    ).resolves.toMatchObject({
      data: [
        {
          id: 'legacy-order',
          facturable: false,
          motif_non_facturable: 'SNAPSHOT_FISCAL_ABSENT',
        },
        {
          id: 'ready-order',
          facturable: true,
        },
        {
          id: 'new-unconfigured-order',
          facturable: false,
          regularisable: true,
          motif_non_facturable: 'SNAPSHOT_FISCAL_ABSENT',
        },
      ],
    });
  });

  it('marks saved orders unavailable while the current fiscal configuration is incomplete', async () => {
    authorization.requirePermission.mockResolvedValue({});
    prisma.configurationFacturationMagasin.findUnique.mockResolvedValue({
      configuration_validee_le: null,
      raison_sociale: 'Optique Test',
      adresse_fiscale: 'Adresse Test',
      identifiant_fiscal: 'MF-STORE-1',
      timbre_a_rendre_avoir: false,
      taux_tva: [],
    });
    const orders = [
      {
        id: 'saved-tax-order',
        ventilation_taxes: { mode_prix: 'TTC' },
        articles: [
          {
            instantane_taxe: {
              categorie: 'MONTURE',
              devise: 'TND',
              mode_prix: 'TTC',
              taux_tva: '7',
              total_ht: '10',
              total_tva: '0.7',
              total_ttc: '10.7',
            },
          },
        ],
      },
    ];
    prisma.commande.findMany.mockResolvedValue(orders);
    prisma.commande.count.mockResolvedValue(1);
    prisma.$transaction.mockResolvedValue([orders, 1]);

    await expect(
      service.listOrdersAwaitingInvoice(userId, storeId, {
        page: 1,
        limit: 20,
        skip: 0,
      }),
    ).resolves.toMatchObject({
      data: [
        {
          id: 'saved-tax-order',
          facturable: false,
          motif_non_facturable: 'CONFIGURATION_FISCALE_INCOMPLETE',
        },
      ],
    });
  });

  it('restricts fiscal-profile access to store owners', async () => {
    authorization.requireMembership.mockRejectedValue(new ForbiddenException());

    await expect(service.getBillingProfile(userId, storeId)).rejects.toThrow(
      ForbiddenException,
    );
    expect(authorization.requireMembership).toHaveBeenCalledWith(
      userId,
      storeId,
      ['PROPRIETAIRE'],
    );
    expect(
      prisma.configurationFacturationMagasin.findUnique,
    ).not.toHaveBeenCalled();
  });
});
