import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  Prisma,
  StatutCommandeAchat,
  TypeArticleStock,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../inventory/stock.service';
import { PurchasingService } from './purchasing.service';

describe('PurchasingService', () => {
  const storeId = '00000000-0000-4000-8000-000000000001';
  const purchaseOrderId = '00000000-0000-4000-8000-000000000002';
  const lineId = '00000000-0000-4000-8000-000000000003';

  function makeService() {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: purchaseOrderId }]),
      receptionCommandeAchat: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'receipt-id' }),
      },
      commandeAchat: {
        create: jest.fn().mockResolvedValue({ id: purchaseOrderId }),
        findFirst: jest.fn().mockResolvedValue({
          id: purchaseOrderId,
          numero: 'ACH-123',
          lignes: [
            {
              id: lineId,
              stock_id: 'stock-id',
              article_commande_id: null,
              quantite_commandee: 5,
              quantite_recue: 0,
              prix_achat_unitaire: new Prisma.Decimal('2.500'),
            },
          ],
        }),
        update: jest.fn().mockResolvedValue({}),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: purchaseOrderId,
          statut: StatutCommandeAchat.PARTIELLEMENT_RECUE,
          lignes: [
            {
              id: lineId,
              caracteristiques_verre: null,
              commande_client_annulee_le: null,
            },
          ],
        }),
      },
      fournisseurMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'supplier-id' }),
      },
      stock: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'stock-id',
            type_article: TypeArticleStock.VERRE_VUE,
            conception_verre: 'SIMPLE',
            traitement_verre: null,
          },
        ]),
      },
      ligneCommandeAchat: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([
          { quantite_commandee: 5, quantite_recue: 3 },
        ]),
      },
      ligneReceptionCommandeAchat: {
        create: jest.fn().mockResolvedValue({ id: 'receipt-line-id' }),
      },
      articleCommande: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn(),
      },
      commande: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      historiqueStatutCommande: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
      ),
      receptionCommandeAchat: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      commandeAchat: {
        findFirst: jest.fn(),
      },
      articleCommande: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      ligneCommandeAchat: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      stock: { findMany: jest.fn().mockResolvedValue([]) },
      magasin: {
        findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }),
      },
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
      requireActiveMembership: jest.fn().mockResolvedValue({ role: 'PROPRIETAIRE' }),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const stock = {
      recevoirDansTransaction: jest.fn().mockResolvedValue({ id: 'movement-id' }),
      reserverDansTransaction: jest.fn().mockResolvedValue({ id: 'reserve-id' }),
    };
    const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
    const service = new PurchasingService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      stock as unknown as StockService,
      audit as unknown as AuditService,
    );
    return { service, prisma, tx, authorization, stock, audit };
  }

  it('records a partial receipt through StockService and keeps the order partial', async () => {
    const { service, tx, stock, audit } = makeService();

    await service.receivePurchaseOrder('user-id', storeId, purchaseOrderId, {
      cle_idempotence: 'receipt-key',
      articles: [{ ligne_id: lineId, quantite: 3 }],
    });

    expect(stock.recevoirDansTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        userId: 'user-id',
        storeId,
        stockId: 'stock-id',
        quantity: 3,
        unitCost: '2.5',
        reference: 'ACH-123',
      }),
    );
    expect(tx.ligneCommandeAchat.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: lineId, quantite_recue: 0 }),
        data: { quantite_recue: { increment: 3 } },
      }),
    );
    expect(tx.commandeAchat.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: purchaseOrderId },
        data: { statut: StatutCommandeAchat.PARTIELLEMENT_RECUE },
      }),
    );
    expect(audit.record).toHaveBeenCalled();
  });

  it('stores supplier unit prices with millime precision without changing stock', async () => {
    const { service, tx, stock } = makeService();

    await service.createPurchaseOrder('user-id', storeId, {
      fournisseur_id: 'supplier-id',
      articles: [
        {
          stock_id: 'stock-id',
          quantite_commandee: 1,
          prix_achat_unitaire: '26.500',
        },
      ],
    });

    const savedPrice =
      tx.commandeAchat.create.mock.calls[0][0].data.lignes.create[0]
        .prix_achat_unitaire;
    expect(savedPrice).toBeInstanceOf(Prisma.Decimal);
    expect(savedPrice.toFixed(3)).toBe('26.500');
    expect(stock.recevoirDansTransaction).not.toHaveBeenCalled();
    expect(stock.reserverDansTransaction).not.toHaveBeenCalled();
  });

  it('does not change stock when a purchase order is sent', async () => {
    const { service, tx, stock } = makeService();
    tx.commandeAchat.findFirst.mockResolvedValueOnce({
      id: purchaseOrderId,
      numero: 'ACH-123',
    });

    await service.sendPurchaseOrder('user-id', storeId, purchaseOrderId);

    expect(tx.commandeAchat.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: purchaseOrderId },
        data: expect.objectContaining({
          statut: StatutCommandeAchat.ENVOYEE,
        }),
      }),
    );
    expect(stock.recevoirDansTransaction).not.toHaveBeenCalled();
    expect(stock.reserverDansTransaction).not.toHaveBeenCalled();
  });

  it('rejects a draft that reserves more than the uncommitted customer-line quantity', async () => {
    const { service, tx } = makeService();
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.MONTURE,
        conception_verre: null,
        traitement_verre: null,
      },
    ]);
    tx.articleCommande.findMany.mockResolvedValue([
      {
        id: 'customer-line-id',
        stock_id: 'stock-id',
        quantite_a_approvisionner: 3,
        ordonnance_id: null,
        caracteristiques_verre: null,
        options_techniques_verre: null,
      },
    ]);
    tx.ligneCommandeAchat.findMany.mockResolvedValue([
      {
        article_commande_id: 'customer-line-id',
        quantite_commandee: 2,
        quantite_recue: 0,
      },
    ]);

    await expect(
      service.createPurchaseOrder('user-id', storeId, {
        fournisseur_id: 'supplier-id',
        articles: [
          {
            stock_id: 'stock-id',
            quantite_commandee: 2,
            prix_achat_unitaire: '10.000',
            article_commande_id: 'customer-line-id',
          },
        ],
      }),
    ).rejects.toThrow(ConflictException);
    expect(tx.commandeAchat.create).not.toHaveBeenCalled();
    expect(tx.articleCommande.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          order: {
            is: expect.objectContaining({
              canal_vente: 'COMPTOIR',
            }),
          },
        }),
      }),
    );
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it('lists only counter-sale lines and subtracts open purchase reservations', async () => {
    const { service, prisma } = makeService();
    prisma.articleCommande.findMany.mockResolvedValue([
      {
        id: 'customer-line-id',
        stock_id: 'stock-id',
        options_techniques_verre: null,
        instantane_nom_produit: 'Monture',
        instantane_reference: 'FRAME-01',
        quantite_a_approvisionner: 5,
        caracteristiques_verre: null,
        order: { id: 'sale-id', numero_commande: 'LUN-1' },
      },
    ]);
    prisma.ligneCommandeAchat.findMany.mockResolvedValue([
      {
        article_commande_id: 'customer-line-id',
        quantite_commandee: 4,
        quantite_recue: 1,
      },
    ]);

    await expect(
      service.listPendingCustomerOrderLines('user-id', storeId),
    ).resolves.toMatchObject([
      { id: 'customer-line-id', quantite_a_commander: 2 },
    ]);
    expect(prisma.articleCommande.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          order: {
            is: expect.objectContaining({
              canal_vente: 'COMPTOIR',
            }),
          },
        }),
      }),
    );
    expect(prisma.ligneCommandeAchat.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          commande_achat: {
            is: expect.objectContaining({
              statut: {
                in: [
                  StatutCommandeAchat.BROUILLON,
                  StatutCommandeAchat.ENVOYEE,
                  StatutCommandeAchat.PARTIELLEMENT_RECUE,
                ],
              },
            }),
          },
        }),
      }),
    );
  });

  it('rejects a draft edit above the remaining quantity after accounting for its prior reservation', async () => {
    const { service, tx } = makeService();
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.MONTURE,
        conception_verre: null,
        traitement_verre: null,
      },
    ]);
    tx.articleCommande.findMany.mockResolvedValue([
      {
        id: 'customer-line-id',
        stock_id: 'stock-id',
        quantite_a_approvisionner: 5,
        ordonnance_id: null,
        caracteristiques_verre: null,
        options_techniques_verre: null,
      },
    ]);
    tx.ligneCommandeAchat.findMany
      .mockResolvedValueOnce([
        {
          article_commande_id: 'customer-line-id',
          quantite_commandee: 2,
          quantite_recue: 0,
        },
      ])
      .mockResolvedValueOnce([
        {
          article_commande_id: 'customer-line-id',
          quantite_commandee: 2,
          quantite_recue: 0,
        },
      ]);

    await expect(
      service.updatePurchaseOrder('user-id', storeId, purchaseOrderId, {
        articles: [
          {
            stock_id: 'stock-id',
            quantite_commandee: 4,
            prix_achat_unitaire: '10.000',
            article_commande_id: 'customer-line-id',
          },
        ],
      }),
    ).rejects.toThrow(ConflictException);

    expect(tx.ligneCommandeAchat.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          commande_achat: {
            is: expect.objectContaining({
              id: { not: purchaseOrderId },
            }),
          },
        }),
      }),
    );
    expect(tx.commandeAchat.update).not.toHaveBeenCalled();
  });

  it('replaces its own draft reservation when the new quantity fits the remainder', async () => {
    const { service, tx } = makeService();
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.MONTURE,
        conception_verre: null,
        traitement_verre: null,
      },
    ]);
    tx.articleCommande.findMany.mockResolvedValue([
      {
        id: 'customer-line-id',
        stock_id: 'stock-id',
        quantite_a_approvisionner: 5,
        ordonnance_id: null,
        caracteristiques_verre: null,
        options_techniques_verre: null,
      },
    ]);
    tx.ligneCommandeAchat.findMany
      .mockResolvedValueOnce([
        {
          article_commande_id: 'customer-line-id',
          quantite_commandee: 2,
          quantite_recue: 0,
        },
      ])
      .mockResolvedValueOnce([
        {
          article_commande_id: 'customer-line-id',
          quantite_commandee: 2,
          quantite_recue: 0,
        },
      ]);

    await service.updatePurchaseOrder('user-id', storeId, purchaseOrderId, {
      articles: [
        {
          stock_id: 'stock-id',
          quantite_commandee: 3,
          prix_achat_unitaire: '10.000',
          article_commande_id: 'customer-line-id',
        },
      ],
    });

    expect(tx.commandeAchat.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lignes: {
            deleteMany: {},
            create: [
              expect.objectContaining({ quantite_commandee: 3 }),
            ],
          },
        }),
      }),
    );
  });

  it('cancels a partially received purchase order while retaining received stock', async () => {
    const { service, tx, stock } = makeService();
    tx.commandeAchat.findFirst.mockResolvedValueOnce({
      id: purchaseOrderId,
      statut: StatutCommandeAchat.PARTIELLEMENT_RECUE,
      numero: 'ACH-123',
    });

    await service.cancelPurchaseOrder('user-id', storeId, purchaseOrderId);

    expect(tx.commandeAchat.update).toHaveBeenCalledWith({
      where: { id: purchaseOrderId },
      data: { statut: StatutCommandeAchat.ANNULEE },
    });
    expect(stock.recevoirDansTransaction).not.toHaveBeenCalled();
  });

  it('returns an existing idempotent receipt without mutating stock again', async () => {
    const { service, tx, stock } = makeService();
    tx.receptionCommandeAchat.findUnique.mockResolvedValueOnce({
      id: 'existing-receipt',
    });

    await service.receivePurchaseOrder('user-id', storeId, purchaseOrderId, {
      cle_idempotence: 'receipt-key',
      articles: [{ ligne_id: lineId, quantite: 3 }],
    });

    expect(tx.commandeAchat.findFirst).not.toHaveBeenCalled();
    expect(stock.recevoirDansTransaction).not.toHaveBeenCalled();
    expect(tx.commandeAchat.findFirstOrThrow).toHaveBeenCalled();
  });

  it('rejects a receipt above the ordered remainder before changing stock', async () => {
    const { service, stock } = makeService();

    await expect(
      service.receivePurchaseOrder('user-id', storeId, purchaseOrderId, {
        cle_idempotence: 'receipt-key',
        articles: [{ ligne_id: lineId, quantite: 6 }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(stock.recevoirDansTransaction).not.toHaveBeenCalled();
  });

  it('reserves received stock for the linked customer order and confirms it when supplied', async () => {
    const { service, tx, stock } = makeService();
    tx.commandeAchat.findFirst.mockResolvedValueOnce({
      id: purchaseOrderId,
      numero: 'ACH-123',
      lignes: [
        {
          id: lineId,
          stock_id: 'stock-id',
          article_commande_id: 'sale-line-id',
          quantite_commandee: 2,
          quantite_recue: 0,
          prix_achat_unitaire: new Prisma.Decimal('2.500'),
        },
      ],
    });
    tx.articleCommande.findFirst.mockResolvedValue({
      id: 'sale-line-id',
      commande_id: 'sale-order-id',
      quantite_a_approvisionner: 2,
    });
    tx.articleCommande.updateMany.mockResolvedValue({ count: 1 });
    tx.articleCommande.count.mockResolvedValue(0);
    tx.commande.findUnique.mockResolvedValue({
      numero_commande: 'LUN-100',
    });
    tx.commande.updateMany.mockResolvedValue({ count: 1 });
    tx.ligneCommandeAchat.findMany.mockResolvedValue([
      { quantite_commandee: 2, quantite_recue: 2 },
    ]);

    await service.receivePurchaseOrder('user-id', storeId, purchaseOrderId, {
      cle_idempotence: 'linked-receipt',
      articles: [{ ligne_id: lineId, quantite: 2 }],
    });

    expect(stock.reserverDansTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        storeId,
        stockId: 'stock-id',
        quantity: 2,
        reference: 'LUN-100',
      }),
    );
    expect(tx.articleCommande.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'sale-line-id',
          quantite_a_approvisionner: 2,
        }),
        data: { quantite_a_approvisionner: { decrement: 2 } },
      }),
    );
    expect(tx.commande.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'sale-order-id' }),
        data: { statut: 'CONFIRME' },
      }),
    );
    expect(tx.historiqueStatutCommande.create).toHaveBeenCalled();
  });

  it('receives and reserves only the partial quantity linked to the customer order', async () => {
    const { service, tx, stock } = makeService();
    tx.commandeAchat.findFirst.mockResolvedValueOnce({
      id: purchaseOrderId,
      numero: 'ACH-123',
      lignes: [
        {
          id: lineId,
          stock_id: 'stock-id',
          article_commande_id: 'sale-line-id',
          quantite_commandee: 2,
          quantite_recue: 0,
          prix_achat_unitaire: new Prisma.Decimal('2.500'),
        },
      ],
    });
    tx.articleCommande.findFirst.mockResolvedValue({
      id: 'sale-line-id',
      commande_id: 'sale-order-id',
      quantite_a_approvisionner: 2,
    });
    tx.articleCommande.updateMany.mockResolvedValue({ count: 1 });
    tx.articleCommande.count.mockResolvedValue(1);
    tx.commande.findUnique.mockResolvedValue({
      numero_commande: 'LUN-100',
    });
    tx.ligneCommandeAchat.findMany.mockResolvedValue([
      { quantite_commandee: 2, quantite_recue: 1 },
    ]);

    await service.receivePurchaseOrder('user-id', storeId, purchaseOrderId, {
      cle_idempotence: 'linked-partial-receipt',
      articles: [{ ligne_id: lineId, quantite: 1 }],
    });

    expect(stock.recevoirDansTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ stockId: 'stock-id', quantity: 1 }),
    );
    expect(stock.reserverDansTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ stockId: 'stock-id', quantity: 1 }),
    );
    expect(tx.articleCommande.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'sale-line-id',
          quantite_a_approvisionner: 2,
        }),
        data: { quantite_a_approvisionner: { decrement: 1 } },
      }),
    );
  });

  it('receives an order linked to an already-cancelled customer order as free stock', async () => {
    const { service, tx, stock } = makeService();
    tx.commandeAchat.findFirst.mockResolvedValueOnce({
      id: purchaseOrderId,
      numero: 'ACH-123',
      lignes: [
        {
          id: lineId,
          stock_id: 'stock-id',
          article_commande_id: 'cancelled-sale-line',
          commande_client_annulee_le: new Date(),
          quantite_commandee: 2,
          quantite_recue: 0,
          prix_achat_unitaire: new Prisma.Decimal('2.500'),
        },
      ],
    });
    tx.articleCommande.findFirst.mockResolvedValue(null);
    tx.ligneCommandeAchat.findMany.mockResolvedValue([
      { quantite_commandee: 2, quantite_recue: 2 },
    ]);

    await service.receivePurchaseOrder('user-id', storeId, purchaseOrderId, {
      cle_idempotence: 'cancelled-order-receipt',
      articles: [{ ligne_id: lineId, quantite: 2 }],
    });

    expect(stock.recevoirDansTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ stockId: 'stock-id', quantity: 2 }),
    );
    expect(stock.reserverDansTransaction).not.toHaveBeenCalled();
    expect(tx.commandeAchat.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut: StatutCommandeAchat.RECUE,
        }),
      }),
    );
  });

  it('copies the order prescription and preserves per-line lens overrides', async () => {
    const { service, tx, authorization } = makeService();
    authorization.effectivePermissions.mockReturnValue(
      new Set(['inventory.view_prescription_data']),
    );
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.VERRE_VUE,
        conception_verre: 'SIMPLE',
        traitement_verre: 'BLEU',
      },
    ]);
    tx.articleCommande.findMany
      .mockResolvedValueOnce([
        {
          id: 'sale-line-id',
          stock_id: 'stock-id',
          ordonnance_id: 'prescription-id',
          caracteristiques_verre: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'sale-line-id',
          prescription: {
            yeux: [
              {
                cote: 'DROIT',
                sphere: new Prisma.Decimal('-1.25'),
                cylindre: new Prisma.Decimal('-0.50'),
                axe: 90,
                addition: null,
              },
              {
                cote: 'GAUCHE',
                sphere: new Prisma.Decimal('-1.00'),
                cylindre: null,
                axe: null,
                addition: null,
              },
            ],
          },
        },
      ]);

    await service.createPurchaseOrder('user-id', storeId, {
      fournisseur_id: 'supplier-id',
      articles: [
        {
          stock_id: 'stock-id',
          article_commande_id: 'sale-line-id',
          quantite_commandee: 1,
          prix_achat_unitaire: '2.500',
          caracteristiques_verre: {
            yeux: [{ cote: 'DROIT', sphere: -2 }],
          },
          options_techniques_verre: {
            yeux: [
              {
                cote: 'DROIT',
                conception_verre: 'PROGRESSIF',
                traitement_verre: 'PHOTO',
                materiau: 'Trivex',
                indice_refraction: 1.53,
              },
              {
                cote: 'GAUCHE',
                conception_verre: 'SIMPLE',
                materiau: 'CR39',
                indice_refraction: 1.5,
              },
            ],
          },
        },
      ],
    });

    const createInput = tx.commandeAchat.create.mock.calls[0][0];
    expect(createInput.data.lignes.create[0].caracteristiques_verre).toEqual({
      yeux: [
        {
          cote: 'DROIT',
          sphere: -2,
          cylindre: '-0.5',
          axe: 90,
        },
        { cote: 'GAUCHE', sphere: '-1' },
      ],
    });
    expect(
      createInput.data.lignes.create[0].options_techniques_verre,
    ).toEqual({
      yeux: [
        {
          cote: 'DROIT',
          conception_verre: 'PROGRESSIF',
          traitement_verre: 'PHOTO',
          materiau: 'Trivex',
          indice_refraction: '1.53',
        },
        {
          cote: 'GAUCHE',
          conception_verre: 'SIMPLE',
          materiau: 'CR39',
          indice_refraction: '1.5',
        },
      ],
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'user-id',
      storeId,
      'inventory.view_prescription_data',
    );
  });

  it('copies the frozen counter-order lens snapshot without rereading the prescription', async () => {
    const { service, tx, authorization } = makeService();
    authorization.effectivePermissions.mockReturnValue(
      new Set(['inventory.view_prescription_data']),
    );
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.VERRE_VUE,
        conception_verre: 'SIMPLE',
        traitement_verre: null,
      },
    ]);
    tx.articleCommande.findMany.mockResolvedValueOnce([
      {
        id: 'sale-line-id',
        stock_id: 'stock-id',
        ordonnance_id: 'prescription-id',
        caracteristiques_verre: {
          yeux: [{ cote: 'DROIT', sphere: '-2.00', ecart_pupillaire: '31.5' }],
        },
        options_techniques_verre: {
          yeux: [
            {
              cote: 'DROIT',
              conception_verre: 'SIMPLE',
              traitement_verre: 'BLEU',
              materiau: 'CR39',
              indice_refraction: '1.5',
            },
            {
              cote: 'GAUCHE',
              conception_verre: 'SIMPLE',
              traitement_verre: 'BLEU',
              materiau: 'CR39',
              indice_refraction: '1.5',
            },
          ],
        },
      },
    ]);

    await service.createPurchaseOrder('user-id', storeId, {
      fournisseur_id: 'supplier-id',
      articles: [
        {
          stock_id: 'stock-id',
          article_commande_id: 'sale-line-id',
          quantite_commandee: 1,
          prix_achat_unitaire: '2.500',
          options_techniques_verre: {
            yeux: [
              {
                cote: 'DROIT',
                conception_verre: 'PROGRESSIF',
                traitement_verre: 'PHOTO',
                materiau: 'Trivex',
                indice_refraction: 1.53,
              },
              {
                cote: 'GAUCHE',
                conception_verre: 'SIMPLE',
                traitement_verre: 'BLEU',
                materiau: 'CR39',
                indice_refraction: 1.5,
              },
            ],
          },
        },
      ],
    });

    expect(tx.articleCommande.findMany).toHaveBeenCalledTimes(1);
    expect(
      tx.commandeAchat.create.mock.calls[0][0].data.lignes.create[0]
        .caracteristiques_verre,
    ).toEqual({
      yeux: [{ cote: 'DROIT', sphere: '-2.00', ecart_pupillaire: '31.5' }],
    });
    expect(
      tx.commandeAchat.create.mock.calls[0][0].data.lignes.create[0]
        .options_techniques_verre,
    ).toEqual({
      yeux: [
        {
          cote: 'DROIT',
          conception_verre: 'PROGRESSIF',
          traitement_verre: 'PHOTO',
          materiau: 'Trivex',
          indice_refraction: '1.53',
        },
        {
          cote: 'GAUCHE',
          conception_verre: 'SIMPLE',
          traitement_verre: 'BLEU',
          materiau: 'CR39',
          indice_refraction: '1.5',
        },
      ],
    });
  });

  it('does not allow supplier-order edits to a frozen counter-order lens snapshot', async () => {
    const { service, tx, authorization } = makeService();
    authorization.effectivePermissions.mockReturnValue(
      new Set(['inventory.view_prescription_data']),
    );
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.VERRE_VUE,
        conception_verre: 'SIMPLE',
        traitement_verre: null,
      },
    ]);
    tx.articleCommande.findMany.mockResolvedValueOnce([
      {
        id: 'sale-line-id',
        stock_id: 'stock-id',
        ordonnance_id: 'prescription-id',
        caracteristiques_verre: {
          yeux: [{ cote: 'DROIT', sphere: '-2.00' }],
        },
      },
    ]);

    await expect(
      service.createPurchaseOrder('user-id', storeId, {
        fournisseur_id: 'supplier-id',
        articles: [
          {
            stock_id: 'stock-id',
            article_commande_id: 'sale-line-id',
            quantite_commandee: 1,
            prix_achat_unitaire: '2.500',
            caracteristiques_verre: {
              yeux: [{ cote: 'DROIT', sphere: '-3.00' }],
            },
          },
        ],
      }),
    ).rejects.toThrow('sont figées');
    expect(tx.commandeAchat.create).not.toHaveBeenCalled();
  });

  it('requires the prescription-data permission to write a lens snapshot', async () => {
    const { service, authorization, tx } = makeService();
    authorization.requirePermission.mockImplementation(
      async (_userId: string, _storeId: string, permission: string) => {
        if (permission === 'inventory.view_prescription_data') {
          throw new ForbiddenException();
        }
        return {};
      },
    );

    await expect(
      service.createPurchaseOrder('user-id', storeId, {
        fournisseur_id: 'supplier-id',
        articles: [
          {
            stock_id: 'stock-id',
            quantite_commandee: 1,
            prix_achat_unitaire: '2.500',
            caracteristiques_verre: {
              yeux: [{ cote: 'DROIT', sphere: -1.25 }],
            },
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.commandeAchat.create).not.toHaveBeenCalled();
  });

  it('stores technical lens options without requiring prescription-data permission', async () => {
    const { service, authorization, tx } = makeService();
    tx.stock.findMany.mockResolvedValue([
      {
        id: 'stock-id',
        type_article: TypeArticleStock.VERRE_VUE,
        conception_verre: null,
        traitement_verre: null,
      },
    ]);

    await service.createPurchaseOrder('user-id', storeId, {
      fournisseur_id: 'supplier-id',
      articles: [
        {
          stock_id: 'stock-id',
          quantite_commandee: 1,
          prix_achat_unitaire: '2.500',
          options_techniques_verre: {
            yeux: [
              {
                cote: 'DROIT',
                materiau: 'Trivex',
                indice_refraction: 1.53,
              },
            ],
          },
        },
      ],
    });

    expect(authorization.requirePermission).not.toHaveBeenCalledWith(
      'user-id',
      storeId,
      'inventory.view_prescription_data',
    );
    expect(
      tx.commandeAchat.create.mock.calls[0][0].data.lignes.create[0]
        .options_techniques_verre,
    ).toEqual({
      yeux: [
        {
          cote: 'DROIT',
          materiau: 'Trivex',
          indice_refraction: '1.53',
        },
      ],
    });
  });

  it('does not return prescription snapshots without their dedicated permission', async () => {
    const { service, prisma } = makeService();
    prisma.commandeAchat.findFirst.mockResolvedValue({
      id: purchaseOrderId,
      lignes: [
        {
          id: lineId,
          caracteristiques_verre: {
            yeux: [{ cote: 'DROIT', sphere: '-1.25' }],
          },
          commande_client_annulee_le: null,
        },
      ],
    });

    const order = await service.getPurchaseOrder(
      'user-id',
      storeId,
      purchaseOrderId,
    );

    expect(order.lignes[0]).not.toHaveProperty('caracteristiques_verre');
  });

  it('does not allow a sent purchase order and its lens snapshot to be modified', async () => {
    const { service, tx } = makeService();
    tx.commandeAchat.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.updatePurchaseOrder('user-id', storeId, purchaseOrderId, {
        articles: [
          {
            stock_id: 'stock-id',
            quantite_commandee: 1,
            prix_achat_unitaire: '2.500',
            caracteristiques_verre: {
              yeux: [{ cote: 'DROIT', sphere: -1.25 }],
            },
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.commandeAchat.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          statut: StatutCommandeAchat.BROUILLON,
        }),
      }),
    );
    expect(tx.commandeAchat.update).not.toHaveBeenCalled();
  });

  it('requires an active order-view permission to list client lines for linking', async () => {
    const { service, authorization } = makeService();
    authorization.requirePermission
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ForbiddenException());

    await expect(
      service.listPendingCustomerOrderLines('user-id', storeId),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not disclose stock options without purchase-order permission', async () => {
    const { service, authorization, prisma } = makeService();
    authorization.requirePermission.mockRejectedValue(
      new ForbiddenException(),
    );

    await expect(
      service.listStockOptions('user-id', storeId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('includes stock options whose on-hand quantity is zero', async () => {
    const { service, prisma } = makeService();
    const outOfStockItem = {
      id: 'zero-stock-id',
      quantite_disponible: 0,
      quantite_reservee: 0,
    };
    prisma.stock.findMany.mockResolvedValue([outOfStockItem]);

    await expect(
      service.listStockOptions('user-id', storeId),
    ).resolves.toEqual([outOfStockItem]);
    expect(prisma.stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { location: { magasin_id: storeId, est_actif: true } },
      }),
    );
  });
});
