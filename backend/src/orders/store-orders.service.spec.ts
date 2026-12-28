import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ModeEncaissement,
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutCommande,
  StatutPaiement,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { StockService } from '../inventory/stock.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoreOrdersService } from './store-orders.service';

describe('StoreOrdersService', () => {
  function makeCounterOrderHarness(
    prescription: Record<string, unknown> | null = null,
    stocks: Array<Record<string, unknown>> = [],
  ) {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'stock-id' }]),
      clientMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'client-id',
          profil_client_id: null,
          prenom: 'Lina',
          nom: 'Ben Ali',
          consentement_donnees_le: new Date('2025-01-01T00:00:00Z'),
        }),
      },
      magasin: {
        findUnique: jest.fn().mockResolvedValue({
          duree_avertissement_ordonnance_mois: 12,
        }),
      },
      configurationFacturationMagasin: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      tauxTvaMagasin: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      ordonnance: {
        findFirst: jest.fn().mockResolvedValue(prescription),
      },
      stock: { findMany: jest.fn().mockResolvedValue(stocks) },
      commande: {
        create: jest.fn().mockResolvedValue({ id: 'order-id' }),
        findFirstOrThrow: jest.fn().mockResolvedValue({ id: 'order-id' }),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => unknown) => callback(transaction),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
    };
    const stockService = {
      reserverDansTransaction: jest.fn().mockResolvedValue(undefined),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      stockService as unknown as StockService,
    );
    return { service, transaction, authorization, stockService, audit, prisma };
  }

  it('returns limited order summaries to an active vendor shop owner', async () => {
    const order = {
      id: 'order-id',
      numero_commande: 'LUN-100',
      statut: StatutCommande.PAYE,
      devise: 'TND',
      total_general: 120,
      passee_le: new Date('2025-03-01T10:00:00Z'),
      cree_le: new Date('2025-03-01T09:00:00Z'),
      articles: [{ id: 'item-id' }],
    };
    const prisma = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({ role: RolePlateforme.VENDEUR }),
      },
      commande: {
        findMany: jest.fn().mockResolvedValue([order]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    };
    const authorization = {
      requireActiveMembership: jest
        .fn()
        .mockResolvedValue({ role: RoleMembre.PROPRIETAIRE }),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    await expect(
      service.listForSellerProfile(
        'vendor-id',
        'store-id',
        { page: 1, limit: 20 } as never,
      ),
    ).resolves.toEqual({
      data: [order],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(authorization.requireActiveMembership).toHaveBeenCalledWith(
      'vendor-id',
      'store-id',
    );
    expect(prisma.commande.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { magasin_id: 'store-id' },
        select: {
          id: true,
          numero_commande: true,
          statut: true,
          devise: true,
          total_general: true,
          passee_le: true,
          cree_le: true,
          articles: { select: { id: true } },
        },
      }),
    );
  });

  it('denies non-vendors and vendor members who are not shop owners', async () => {
    const prisma = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({ role: RolePlateforme.CLIENT }),
      },
      commande: { findMany: jest.fn(), count: jest.fn() },
    };
    const authorization = {
      requireActiveMembership: jest
        .fn()
        .mockResolvedValue({ role: RoleMembre.GERANT }),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    await expect(
      service.listForSellerProfile(
        'client-id',
        'store-id',
        { page: 1, limit: 20 } as never,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authorization.requireActiveMembership).not.toHaveBeenCalled();

    prisma.utilisateur.findUnique.mockResolvedValue({
      role: RolePlateforme.VENDEUR,
    });
    await expect(
      service.listForSellerProfile(
        'manager-id',
        'store-id',
        { page: 1, limit: 20 } as never,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.commande.findMany).not.toHaveBeenCalled();
  });

  it('requires membership authorization before reading store orders', async () => {
    const authorization = {
      requirePermission: jest.fn().mockRejectedValue(new ForbiddenException()),
    };
    const prisma = { commande: { findMany: jest.fn() } };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    await expect(service.list('outsider-id', 'store-id', { page: 1, limit: 20 } as never, {} as never))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.commande.findMany).not.toHaveBeenCalled();
  });

  it('searches every query word across customer, order and item fields', async () => {
    const order = {
      id: 'order-1',
      numero_commande: 'LUN-BA4915',
      statut: StatutCommande.CONFIRME,
      articles: [{ instantane_reference: 'GG0447S' }],
    };
    const prisma = {
      commande: { findMany: jest.fn().mockResolvedValue([order]) },
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ id: order.id }])
        .mockResolvedValueOnce([
          { status: 'PENDING_PAYMENT', count: 2n },
          { status: 'CONFIRMED', count: 1n },
        ]),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        role: RoleMembre.GERANT,
      }),
      effectivePermissions: jest.fn().mockReturnValue(new Set(['clients.read'])),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    const result = await service.list(
      'member-id',
      'store-a',
      { page: 1, limit: 20 } as never,
      { q: 'taïb amine', page: 1, limit: 20 } as never,
    );

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'member-id',
      'store-a',
      'orders.view',
    );
    expect(prisma.$queryRaw.mock.calls[0][0].sql).toContain(
      'public.normalize_order_search',
    );
    expect(prisma.$queryRaw.mock.calls[0][0].sql).toContain(
      'item."sku_snapshot"',
    );
    expect(prisma.$queryRaw.mock.calls[0][0].values).toContain('store-a');
    expect(prisma.$queryRaw.mock.calls[0][0].values).toContain('%taïb%');
    expect(prisma.$queryRaw.mock.calls[0][0].values).toContain('%amine%');
    expect(prisma.commande.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { magasin_id: 'store-a', id: { in: ['order-1'] } },
      }),
    );
    expect(result).toMatchObject({
      data: [order],
      meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
      compteurs_statut: {
        EN_ATTENTE_PAIEMENT: 2,
        CONFIRME: 1,
      },
    });
  });

  it('combines status and type filters while keeping status counts search-scoped', async () => {
    const prisma = {
      commande: { findMany: jest.fn().mockResolvedValue([{ id: 'order-2' }]) },
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'order-2' }])
        .mockResolvedValueOnce([{ status: 'CONFIRMED', count: 1n }]),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        role: RoleMembre.GERANT,
      }),
      effectivePermissions: jest.fn().mockReturnValue(new Set()),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    const result = await service.list(
      'member-id',
      'store-a',
      { page: 1, limit: 20 } as never,
      {
        q: 'GG0447S',
        status: StatutCommande.CONFIRME,
        type: 'payees',
        au: new Date('2025-01-30T00:00:00.000Z'),
        page: 1,
        limit: 20,
      } as never,
    );

    expect(prisma.$queryRaw.mock.calls[0][0].sql).toContain(
      'o."status"::text = ?',
    );
    expect(prisma.$queryRaw.mock.calls[0][0].sql).toContain(
      'EXISTS (',
    );
    expect(prisma.$queryRaw.mock.calls[0][0].sql).toContain(
      `o."cree_le" < ?::date + INTERVAL '1 day'`,
    );
    expect(prisma.$queryRaw.mock.calls[0][0].values).toContain('CONFIRMED');
    expect(prisma.$queryRaw.mock.calls[1][0].sql).not.toContain(
      'o."status"::text =',
    );
    expect(result.meta.total).toBe(1);
    expect(result.compteurs_statut.CONFIRME).toBe(1);
  });

  it('records an allowed order status change and its audit event atomically', async () => {
    const tx = {
      commande: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({
            id: 'order-id',
            numero_commande: 'LUN-100',
            statut: StatutCommande.PAYE,
          })
          .mockResolvedValueOnce({ id: 'order-id', statut: StatutCommande.CONFIRME }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'order-id',
          statut: StatutCommande.CONFIRME,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      historiqueStatutCommande: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      {} as StockService,
    );

    await service.updateStatus('manager-id', 'store-id', 'order-id', {
      status: StatutCommande.CONFIRME,
      note: 'Verified for fulfillment',
    });

    expect(tx.commande.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ statut: StatutCommande.PAYE }),
        data: expect.objectContaining({ statut: StatutCommande.CONFIRME }),
      }),
    );
    expect(tx.historiqueStatutCommande.create).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'order.status_changed',
        before: { status: StatutCommande.PAYE },
        after: { status: StatutCommande.CONFIRME },
        reason: 'Verified for fulfillment',
      }),
    );
  });

  it('sells the reserved stock exactly when the order reaches TERMINE', async () => {
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'order-id',
          numero_commande: 'LUN-100',
          statut: StatutCommande.PRET_A_RETIRER,
        }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'order-id',
          statut: StatutCommande.TERMINE,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      historiqueStatutCommande: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const stockService = {
      vendreReservationsDansTransaction: jest.fn().mockResolvedValue([]),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
      stockService as unknown as StockService,
      {} as never,
    );

    await service.updateStatus('manager-id', 'store-id', 'order-id', {
      status: StatutCommande.TERMINE,
      note: 'Remis au client',
    });

    expect(stockService.vendreReservationsDansTransaction).toHaveBeenCalledTimes(1);
    expect(stockService.vendreReservationsDansTransaction).toHaveBeenCalledWith(
      tx,
      'store-id',
      'LUN-100',
      'manager-id',
    );
    expect(tx.historiqueStatutCommande.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut_precedent: StatutCommande.PRET_A_RETIRER,
          statut_suivant: StatutCommande.TERMINE,
        }),
      }),
    );
  });

  it('treats a repeated status update as an idempotent no-op', async () => {
    const auditRecord = jest.fn().mockResolvedValue(undefined);
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'order-id',
          numero_commande: 'LUN-100',
          statut: StatutCommande.TERMINE,
        }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'order-id',
          statut: StatutCommande.TERMINE,
        }),
        updateMany: jest.fn(),
      },
      historiqueStatutCommande: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const stockService = {
      vendreReservationsDansTransaction: jest.fn(),
      libererReservationsDansTransaction: jest.fn(),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: auditRecord } as never,
      stockService as unknown as StockService,
    );

    await expect(
      service.updateStatus('manager-id', 'store-id', 'order-id', {
        status: StatutCommande.TERMINE,
      }),
    ).resolves.toMatchObject({ statut: StatutCommande.TERMINE });

    expect(tx.commande.updateMany).not.toHaveBeenCalled();
    expect(tx.historiqueStatutCommande.create).not.toHaveBeenCalled();
    expect(auditRecord).not.toHaveBeenCalled();
    expect(stockService.vendreReservationsDansTransaction).not.toHaveBeenCalled();
  });

  it('signals linked purchase lines when cancelling an order awaiting supply', async () => {
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'order-id',
          numero_commande: 'LUN-100',
          statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
        }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'order-id',
          statut: StatutCommande.ANNULE,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      articleCommande: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      ligneCommandeAchat: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      historiqueStatutCommande: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const stockService = {
      libererReservationsDansTransaction: jest.fn().mockResolvedValue([]),
      vendreReservationsDansTransaction: jest.fn(),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
      stockService as unknown as StockService,
      { onOrderCancelled: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await service.updateStatus('manager-id', 'store-id', 'order-id', {
      status: StatutCommande.ANNULE,
      note: 'Annulée à la demande du client',
    });

    expect(stockService.libererReservationsDansTransaction).toHaveBeenCalledWith(
      tx,
      'store-id',
      'LUN-100',
      'manager-id',
    );
    expect(stockService.vendreReservationsDansTransaction).not.toHaveBeenCalled();
    expect(tx.commande.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statut: StatutCommande.ANNULE }),
      }),
    );
    expect(tx.articleCommande.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          commande_id: 'order-id',
          quantite_a_approvisionner: { gt: 0 },
        },
        data: { quantite_a_approvisionner: 0 },
      }),
    );
    expect(tx.ligneCommandeAchat.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          article_commande: { is: { commande_id: 'order-id' } },
          commande_client_annulee_le: null,
        },
        data: { commande_client_annulee_le: expect.any(Date) },
      }),
    );
    expect(tx.historiqueStatutCommande.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut_precedent: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
          statut_suivant: StatutCommande.ANNULE,
        }),
      }),
    );
  });

  it('rejects invalid order transitions before updating the database', async () => {
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'order-id',
          numero_commande: 'LUN-100',
          statut: StatutCommande.PAYE,
        }),
        updateMany: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      {} as StockService,
    );

    await expect(
      service.updateStatus('manager-id', 'store-id', 'order-id', {
        status: StatutCommande.TERMINE,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.commande.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    StatutCommande.PRET_A_RETIRER,
    StatutCommande.TERMINE,
  ])(
    'rejects moving an order awaiting supply to %s',
    async (status) => {
      const tx = {
        commande: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'order-id',
            numero_commande: 'LUN-100',
            statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
          }),
          updateMany: jest.fn(),
        },
      };
      const prisma = {
        $transaction: jest.fn(
          (callback: (transaction: typeof tx) => unknown) => callback(tx),
        ),
      };
      const authorization = {
        requireActiveMembership: jest
          .fn()
          .mockResolvedValue({ role: RoleMembre.GERANT }),
        requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
        effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
      };
      const service = new StoreOrdersService(
        prisma as unknown as PrismaService,
        authorization as unknown as StoreAuthorizationService,
        { record: jest.fn() } as never,
        {} as StockService,
      );

      await expect(
        service.updateStatus('manager-id', 'store-id', 'order-id', {
          status,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.commande.updateMany).not.toHaveBeenCalled();
    },
  );

  it('rejects a confirmed status change if the order changed after proposal', async () => {
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'order-id',
          numero_commande: 'LUN-100',
          statut: StatutCommande.CONFIRME,
        }),
        updateMany: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest
        .fn()
        .mockResolvedValue({ role: RoleMembre.GERANT }),
      requirePermission: jest.fn(),
      effectivePermissions: jest.fn().mockReturnValue(new Set<string>()),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      {} as StockService,
    );

    await expect(
      service.updateStatus(
        'manager-id',
        'store-id',
        'order-id',
        { status: StatutCommande.EN_TRAITEMENT },
        StatutCommande.PAYE,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authorization.requirePermission).not.toHaveBeenCalled();
    expect(tx.commande.updateMany).not.toHaveBeenCalled();
  });

  it('creates a counter order for a store client without a platform account', async () => {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'stock-id' }]),
      clientMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'store-client',
          profil_client_id: null,
          prenom: 'Sami',
          nom: 'Trabelsi',
        }),
      },
      configurationFacturationMagasin: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      tauxTvaMagasin: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      stock: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'stock-id',
            type_article: 'MONTURE',
            marque_reference: 'REF-001',
            prix_vente: new Prisma.Decimal('25.500'),
            quantite_disponible: 1,
            quantite_reservee: 0,
          },
        ]),
      },
      commande: {
        create: jest.fn().mockResolvedValue({ id: 'order-id' }),
        findFirstOrThrow: jest.fn().mockResolvedValue({ id: 'order-id' }),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => unknown) => callback(transaction),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
    };
    const stockService = {
      reserverDansTransaction: jest.fn().mockResolvedValue(undefined),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      stockService as unknown as StockService,
      {} as never,
    );

    await service.createCounterOrder('staff-id', 'store-a', {
      client_magasin_id: 'store-client',
      articles: [{ stock_id: 'stock-id', quantite: 1 }],
    });

    expect(transaction.clientMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'store-client',
          magasin_id: 'store-a',
          supprime_le: null,
        },
      }),
    );
    expect(transaction.commande.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          utilisateur_id: null,
          client_magasin_id: 'store-client',
          canal_vente: 'COMPTOIR',
          statut: StatutCommande.CONFIRME,
        }),
      }),
    );
    const createdOrder = transaction.commande.create.mock.calls[0][0].data;
    expect(createdOrder.ventilation_taxes).toEqual({
      mode_prix: 'TTC',
      statut: 'NON_FACTURABLE',
      raisons: ['PROFIL_FISCAL_ABSENT', 'TAUX_TVA_ABSENT'],
    });
    expect(createdOrder.total_general).toEqual(new Prisma.Decimal('25.500'));
    expect(stockService.reserverDansTransaction).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        storeId: 'store-a',
        stockId: 'stock-id',
        quantity: 1,
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({ action: 'order.counter_created' }),
    );
  });

  it('stores frozen OD and OG corrections with independent technical lens options', async () => {
    const prescription = {
      id: 'prescription-id',
      titre: 'Ordonnance',
      prescrit_le: new Date(),
      expire_le: null,
      yeux: [
        {
          cote: 'DROIT',
          sphere: new Prisma.Decimal('-1.25'),
          cylindre: null,
          axe: null,
          addition: null,
          prisme: null,
          base: null,
          ecart_pupillaire: null,
        },
        {
          cote: 'GAUCHE',
          sphere: new Prisma.Decimal('-2.00'),
          cylindre: null,
          axe: null,
          addition: null,
          prisme: null,
          base: null,
          ecart_pupillaire: null,
        },
      ],
    };
    const stock = {
      id: 'lens-stock',
      type_article: 'VERRE_VUE',
      marque_reference: 'LENS-01',
      prix_vente: new Prisma.Decimal('80.000'),
      quantite_disponible: 2,
      quantite_reservee: 0,
      conception_verre: 'SIMPLE',
      traitement_verre: null,
    };
    const { service, transaction } = makeCounterOrderHarness(
      prescription,
      [stock],
    );

    await service.createCounterOrder('staff-id', 'store-a', {
      client_magasin_id: 'client-id',
      ordonnance_id: 'prescription-id',
      articles: [
        {
          stock_id: 'lens-stock',
          quantite: 2,
          cotes: ['DROIT', 'GAUCHE'],
          options_techniques_verre: {
            yeux: [
              { cote: 'DROIT', conception_verre: 'SIMPLE' },
              {
                cote: 'GAUCHE',
                conception_verre: 'PROGRESSIF',
                traitement_verre: 'PHOTO',
                materiau: 'Polycarbonate',
                indice_refraction: 1.6,
              },
            ],
          },
        },
      ],
    });

    const article = transaction.commande.create.mock.calls[0][0].data.articles
      .create[0];
    expect(article.quantite).toBe(2);
    expect(article.caracteristiques_verre).toMatchObject({
      yeux: [
        { cote: 'DROIT', sphere: '-1.25' },
        { cote: 'GAUCHE', sphere: '-2' },
      ],
    });
    expect(article.options_techniques_verre).toEqual({
      yeux: [
        { cote: 'DROIT', conception_verre: 'SIMPLE' },
        {
          cote: 'GAUCHE',
          conception_verre: 'PROGRESSIF',
          traitement_verre: 'PHOTO',
          materiau: 'Polycarbonate',
          indice_refraction: 1.6,
        },
      ],
    });
  });

  it('allows a counter order containing only one prescribed lens', async () => {
    const prescription = {
      id: 'prescription-id',
      titre: null,
      prescrit_le: new Date(),
      expire_le: null,
      yeux: [
        {
          cote: 'DROIT',
          sphere: new Prisma.Decimal('-1.25'),
          cylindre: null,
          axe: null,
          addition: null,
          prisme: null,
          base: null,
          ecart_pupillaire: null,
        },
        {
          cote: 'GAUCHE',
          sphere: new Prisma.Decimal('-2.00'),
          cylindre: null,
          axe: null,
          addition: null,
          prisme: null,
          base: null,
          ecart_pupillaire: null,
        },
      ],
    };
    const stock = {
      id: 'lens-stock',
      type_article: 'VERRE_VUE',
      marque_reference: 'LENS-01',
      prix_vente: new Prisma.Decimal('80.000'),
      quantite_disponible: 1,
      quantite_reservee: 0,
      conception_verre: null,
      traitement_verre: null,
    };
    const { service, transaction } = makeCounterOrderHarness(
      prescription,
      [stock],
    );

    await service.createCounterOrder('staff-id', 'store-a', {
      client_magasin_id: 'client-id',
      ordonnance_id: 'prescription-id',
      articles: [
        { stock_id: 'lens-stock', quantite: 1, cotes: ['DROIT'] },
      ],
    });

    const article = transaction.commande.create.mock.calls[0][0].data.articles
      .create[0];
    expect(article.quantite).toBe(1);
    expect(article.caracteristiques_verre).toEqual({
      yeux: [{ cote: 'DROIT', sphere: '-1.25' }],
    });
  });

  it('splits configured TTC prices without changing the amount due and snapshots the rates', async () => {
    const stock = {
      id: 'frame-stock',
      type_article: 'MONTURE',
      marque_reference: 'FRAME-01',
      prix_vente: new Prisma.Decimal('107.500'),
      quantite_disponible: 1,
      quantite_reservee: 0,
    };
    const { service, transaction } = makeCounterOrderHarness(null, [stock]);
    transaction.configurationFacturationMagasin.findUnique.mockResolvedValue({
      id: 'billing-profile',
      version: 3,
      montant_timbre: new Prisma.Decimal('0.500'),
    });
    transaction.tauxTvaMagasin.findMany.mockResolvedValue([
      {
        categorie: 'MONTURE',
        taux: new Prisma.Decimal('7.500'),
        effectif_le: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    await service.createCounterOrder('staff-id', 'store-a', {
      client_magasin_id: 'client-id',
      articles: [{ stock_id: 'frame-stock', quantite: 1 }],
    });

    const createData = transaction.commande.create.mock.calls[0][0].data;
    expect(createData.sous_total).toEqual(new Prisma.Decimal('100.000'));
    expect(createData.total_taxes).toEqual(new Prisma.Decimal('7.500'));
    expect(createData.total_timbre_fiscal).toEqual(
      new Prisma.Decimal('0.500'),
    );
    expect(createData.total_general).toEqual(new Prisma.Decimal('108.000'));
    expect(createData.ventilation_taxes).toMatchObject({
      mode_prix: 'TTC',
      total_ht: '100',
      total_tva: '7.5',
      total_timbre: '0.5',
      total_ttc: '108',
    });
    expect(createData.articles.create[0].instantane_taxe).toEqual({
      categorie: 'MONTURE',
      devise: 'TND',
      mode_prix: 'TTC',
      taux_tva: '7.5',
      total_ht: '100',
      total_tva: '7.5',
      total_ttc: '107.5',
      version_configuration: 3,
    });
  });

  it('requires and audits confirmation for an old prescription, then freezes it on the sale', async () => {
    const now = new Date();
    const oldPrescriptionDate = new Date(
      Date.UTC(now.getUTCFullYear() - 2, now.getUTCMonth(), 1),
    );
    const expiredDate = new Date(
      Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1),
    );
    const prescription = {
      id: 'prescription-id',
      titre: 'Ordonnance',
      prescrit_le: oldPrescriptionDate,
      expire_le: expiredDate,
      yeux: [
        {
          cote: 'DROIT',
          sphere: new Prisma.Decimal('-1.25'),
          cylindre: new Prisma.Decimal('-0.50'),
          axe: 90,
          addition: null,
          prisme: null,
          base: null,
          ecart_pupillaire: new Prisma.Decimal('31.5'),
        },
        {
          cote: 'GAUCHE',
          sphere: new Prisma.Decimal('-1.00'),
          cylindre: null,
          axe: null,
          addition: null,
          prisme: null,
          base: null,
          ecart_pupillaire: new Prisma.Decimal('31.5'),
        },
      ],
    };
    const { service, transaction, audit } = makeCounterOrderHarness(
      prescription,
      [
        {
          id: 'stock-id',
          type_article: 'VERRE_VUE',
          marque_reference: 'PAIR-01',
          prix_vente: new Prisma.Decimal('80.000'),
          quantite_disponible: 0,
          quantite_reservee: 0,
          conception_verre: 'PROGRESSIF',
          traitement_verre: 'PHOTO',
        },
      ],
    );
    const input = {
      client_magasin_id: 'client-id',
      ordonnance_id: 'prescription-id',
      articles: [{ stock_id: 'stock-id', quantite: 1 }],
    };

    await expect(
      service.createCounterOrder('staff-id', 'store-a', input),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.commande.create).not.toHaveBeenCalled();

    await service.createCounterOrder('staff-id', 'store-a', {
      ...input,
      confirmation_avertissement_ordonnance: true,
    });

    const createdOrder = transaction.commande.create.mock.calls[0][0].data;
    expect(createdOrder.ordonnance_id).toBe('prescription-id');
    expect(createdOrder.instantane_ordonnance).toMatchObject({
      prescrit_le: oldPrescriptionDate.toISOString().slice(0, 10),
      yeux: expect.arrayContaining([
        expect.objectContaining({
          cote: 'DROIT',
          sphere: '-1.25',
          ecart_pupillaire: '31.5',
        }),
      ]),
    });
    expect(createdOrder.articles.create[0].caracteristiques_verre).toMatchObject({
      yeux: expect.arrayContaining([
        expect.objectContaining({
          cote: 'DROIT',
          sphere: '-1.25',
          ecart_pupillaire: '31.5',
        }),
      ]),
    });
    expect(createdOrder.articles.create[0].options_techniques_verre).toEqual({
      yeux: [
        {
          cote: 'DROIT',
          conception_verre: 'PROGRESSIF',
          traitement_verre: 'PHOTO',
        },
        {
          cote: 'GAUCHE',
          conception_verre: 'PROGRESSIF',
          traitement_verre: 'PHOTO',
        },
      ],
    });
    expect(audit.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        actorId: 'staff-id',
        action: 'order.prescription_warning_confirmed',
        after: expect.objectContaining({
          prescriptionId: 'prescription-id',
          warningMonths: 12,
          reasons: expect.arrayContaining(['ANCIENNE', 'EXPIREE']),
        }),
      }),
    );
  });

  it('warns when a selected prescription has no prescribed date', async () => {
    const { service, transaction } = makeCounterOrderHarness(
      {
        id: 'prescription-id',
        titre: null,
        prescrit_le: null,
        expire_le: null,
        yeux: [{ cote: 'DROIT' }],
      },
      [
        {
          id: 'stock-id',
          type_article: 'VERRE_VUE',
          marque_reference: 'PAIR-01',
          prix_vente: new Prisma.Decimal('80.000'),
          quantite_disponible: 1,
          quantite_reservee: 0,
          conception_verre: null,
          traitement_verre: null,
        },
      ],
    );

    await expect(
      service.createCounterOrder('staff-id', 'store-a', {
        client_magasin_id: 'client-id',
        ordonnance_id: 'prescription-id',
        articles: [{ stock_id: 'stock-id', quantite: 1 }],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'PRESCRIPTION_WARNING_CONFIRMATION_REQUIRED',
        raisons: ['DATE_MANQUANTE'],
      }),
    });
    expect(transaction.commande.create).not.toHaveBeenCalled();
  });

  it('records a client-brought frame without stock reservation or movement', async () => {
    const { service, transaction, stockService } = makeCounterOrderHarness();

    await service.createCounterOrder('staff-id', 'store-a', {
      client_magasin_id: 'client-id',
      articles: [
        {
          monture_apportee: {
            nom: 'Monture personnelle',
            marque: 'Atelier',
            prix_vente: '25.000',
          },
        },
      ],
    });

    const createdLine = transaction.commande.create.mock.calls[0][0].data.articles.create[0];
    expect(createdLine).toMatchObject({
      stock_id: null,
      quantite: 1,
      quantite_a_approvisionner: 0,
      prix_unitaire: new Prisma.Decimal('25.000'),
      instantane_nom_produit: 'Monture personnelle',
      instantane_variante: {
        origine: 'APPORTEE_PAR_LE_CLIENT',
        type_article: 'MONTURE',
      },
    });
    expect(transaction.$queryRaw).not.toHaveBeenCalled();
    expect(stockService.reserverDansTransaction).not.toHaveBeenCalled();
  });

  it('requires a linked prescription for corrective-lens lines', async () => {
    const { service, transaction } = makeCounterOrderHarness(null, [
      {
        id: 'stock-id',
        type_article: 'VERRE_VUE',
        marque_reference: 'PAIR-01',
        prix_vente: new Prisma.Decimal('80.000'),
        quantite_disponible: 1,
        quantite_reservee: 0,
        conception_verre: null,
        traitement_verre: null,
      },
    ]);

    await expect(
      service.createCounterOrder('staff-id', 'store-a', {
        client_magasin_id: 'client-id',
        articles: [{ stock_id: 'stock-id', quantite: 1 }],
      }),
    ).rejects.toThrow('Une ordonnance est obligatoire');
    expect(transaction.commande.create).not.toHaveBeenCalled();
  });

  it('rejects a prescription belonging to another client or store', async () => {
    const { service, transaction } = makeCounterOrderHarness(null);

    await expect(
      service.createCounterOrder('staff-id', 'store-a', {
        client_magasin_id: 'client-id',
        ordonnance_id: 'foreign-prescription',
        articles: [{ stock_id: 'stock-id', quantite: 1 }],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transaction.ordonnance.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'foreign-prescription',
          client_magasin_id: 'client-id',
          magasin_prescripteur_id: 'store-a',
        },
      }),
    );
    expect(transaction.commande.create).not.toHaveBeenCalled();
  });

  it('restricts prescription-warning settings to the store owner', async () => {
    const storeAuthorization = {
      requireMembership: jest.fn().mockResolvedValue({
        role: RoleMembre.PROPRIETAIRE,
      }),
    };
    const prisma = {
      magasin: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          duree_avertissement_ordonnance_mois: 12,
        }),
      },
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      storeAuthorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    await expect(
      service.getPrescriptionWarningSettings('owner-id', 'store-id'),
    ).resolves.toEqual({ duree_avertissement_ordonnance_mois: 12 });
    expect(storeAuthorization.requireMembership).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
      [RoleMembre.PROPRIETAIRE],
    );
  });

  it('creates an awaiting-supply order and reserves only available stock', async () => {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'stock-id' }]),
      clientMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'store-client',
          profil_client_id: null,
          prenom: 'Sami',
          nom: 'Trabelsi',
        }),
      },
      stock: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'stock-id',
            type_article: 'MONTURE',
            marque_reference: 'REF-VERRE',
            prix_vente: new Prisma.Decimal('40.000'),
            quantite_disponible: 0,
            quantite_reservee: 0,
          },
          {
            id: 'partially-available-stock',
            type_article: 'MONTURE',
            marque_reference: 'REF-FRAME',
            prix_vente: new Prisma.Decimal('100.000'),
            quantite_disponible: 2,
            quantite_reservee: 1,
          },
        ]),
      },
      configurationFacturationMagasin: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      tauxTvaMagasin: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      commande: {
        create: jest.fn().mockResolvedValue({ id: 'order-id' }),
        findFirstOrThrow: jest.fn().mockResolvedValue({ id: 'order-id' }),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => unknown) => callback(transaction),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
    };
    const stockService = {
      reserverDansTransaction: jest.fn(),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
      stockService as unknown as StockService,
    );

    await service.createCounterOrder('staff-id', 'store-a', {
      client_magasin_id: 'store-client',
      articles: [
        { stock_id: 'stock-id', quantite: 2 },
        { stock_id: 'partially-available-stock', quantite: 3 },
      ],
    });

    const createData = transaction.commande.create.mock.calls[0][0].data;
    expect(createData.statut).toBe(
      StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
    );
    expect(createData.articles.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          quantite: 2,
          quantite_a_approvisionner: 2,
        }),
        expect.objectContaining({
          quantite: 3,
          quantite_a_approvisionner: 2,
        }),
      ]),
    );
    expect(createData.historique_statuts.create.statut_suivant).toBe(
      StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
    );
    expect(stockService.reserverDansTransaction).toHaveBeenCalledTimes(1);
    expect(stockService.reserverDansTransaction).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        stockId: 'partially-available-stock',
        quantity: 1,
      }),
    );
  });

  it('accepts a partial counter payment while the order awaits supply', async () => {
    const payment = { id: 'payment-id', montant: new Prisma.Decimal('25.000') };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-id' }]),
      paiement: {
        findUnique: jest.fn().mockResolvedValue(null),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { montant: new Prisma.Decimal('25.000') },
        }),
        create: jest.fn().mockResolvedValue(payment),
      },
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          numero_commande: 'LUN-100',
          statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
          total_general: new Prisma.Decimal('100.000'),
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const stockService = { retournerDansTransaction: jest.fn() };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      stockService as unknown as StockService,
      { onCounterPaymentRecorded: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.recordCounterPayment('manager-id', 'store-id', 'order-id', {
        montant: '25.000',
        mode_encaissement: ModeEncaissement.ESPECES,
        cle_idempotence: 'counter-payment-1',
      }),
    ).resolves.toBe(payment);

    expect(tx.paiement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          commande_id: 'order-id',
          fournisseur: 'AUTRE',
          statut: StatutPaiement.REUSSI,
          montant: new Prisma.Decimal('25.000'),
          mode_encaissement: ModeEncaissement.ESPECES,
          cle_idempotence: 'counter-payment-1',
        }),
      }),
    );
    expect(stockService.retournerDansTransaction).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'order.counter_payment_recorded' }),
    );
  });

  it('refunds a payment and returns its physical article in the same transaction', async () => {
    const refund = { id: 'refund-id', montant: new Prisma.Decimal('100.000') };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-id' }]),
      remboursement: {
        findUnique: jest.fn().mockResolvedValue(null),
        aggregate: jest
          .fn()
          .mockResolvedValueOnce({ _sum: { montant: null } })
          .mockResolvedValueOnce({
            _sum: { montant: new Prisma.Decimal('100.000') },
          }),
        create: jest.fn().mockResolvedValue(refund),
      },
      paiement: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'payment-id',
          montant: new Prisma.Decimal('100.000'),
          devise: 'TND',
        }),
        update: jest.fn().mockResolvedValue({}),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { montant: new Prisma.Decimal('100.000') },
        }),
      },
      articleCommande: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'article-id', quantite: 1, stock_id: 'stock-id' },
        ]),
      },
      ligneRetourRemboursement: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantite: 0 } }),
      },
      commande: {
        findFirstOrThrow: jest.fn().mockResolvedValue({
          statut: StatutCommande.TERMINE,
          numero_commande: 'LUN-100',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      historiqueStatutCommande: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const stockService = {
      retournerDansTransaction: jest.fn().mockResolvedValue({ id: 'movement-id' }),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      stockService as unknown as StockService,
      { onRefundRecorded: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.createCounterRefund('manager-id', 'store-id', 'order-id', {
        paiement_id: 'payment-id',
        montant: '100.000',
        cle_idempotence: 'counter-refund-1',
        retour_physique: true,
        lignes_retour: [{ article_commande_id: 'article-id', quantite: 1 }],
      }),
    ).resolves.toBe(refund);

    expect(stockService.retournerDansTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        userId: 'manager-id',
        storeId: 'store-id',
        stockId: 'stock-id',
        quantity: 1,
        reference: 'refund-id',
      }),
    );
    expect(tx.paiement.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { statut: StatutPaiement.REMBOURSE },
      }),
    );
    expect(tx.commande.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { statut: StatutCommande.REMBOURSE },
      }),
    );
    expect(tx.historiqueStatutCommande.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut_precedent: StatutCommande.TERMINE,
          statut_suivant: StatutCommande.REMBOURSE,
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'order.counter_refund_recorded' }),
    );
  });

  it('requires orders.accept to accept a paid order and audits order.accepted', async () => {
    const order = {
      id: 'order-accept-id',
      numero_commande: 'LUN-200',
      statut: StatutCommande.PAYE,
    };
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue(order),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({ ...order, statut: StatutCommande.CONFIRME }),
      },
      historiqueStatutCommande: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.EMPLOYE }),
      effectivePermissions: jest.fn().mockReturnValue(new Set(['orders.view', 'orders.accept'])),
    };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
      {} as StockService,
    );

    const result = await service.accept('emp-id', 'store-id', 'order-accept-id', 'Prêt à traiter');

    expect(result.statut).toBe(StatutCommande.CONFIRME);
    expect(authorization.requirePermission).toHaveBeenCalledWith('emp-id', 'store-id', 'orders.accept');
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        storeId: 'store-id',
        actorId: 'emp-id',
        action: 'order.accepted',
        entityId: 'order-accept-id',
        before: { status: StatutCommande.PAYE },
        after: { status: StatutCommande.CONFIRME },
        reason: 'Prêt à traiter',
      }),
    );
  });

  it('denies order acceptance when employee lacks orders.accept', async () => {
    const authorization = {
      requirePermission: jest.fn().mockRejectedValue(new ForbiddenException('denied')),
    };
    const service = new StoreOrdersService(
      {} as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
      {} as StockService,
    );

    await expect(
      service.accept('emp-id', 'store-id', 'order-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
