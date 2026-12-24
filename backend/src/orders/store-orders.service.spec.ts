import { ConflictException, ForbiddenException } from '@nestjs/common';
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

  it('allows cancelling an in-progress order and releases its reservations', async () => {
    const tx = {
      commande: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'order-id',
          numero_commande: 'LUN-100',
          statut: StatutCommande.EN_TRAITEMENT,
        }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: 'order-id',
          statut: StatutCommande.ANNULE,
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
      libererReservationsDansTransaction: jest.fn().mockResolvedValue([]),
      vendreReservationsDansTransaction: jest.fn(),
    };
    const service = new StoreOrdersService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
      stockService as unknown as StockService,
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
    expect(tx.historiqueStatutCommande.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut_precedent: StatutCommande.EN_TRAITEMENT,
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
            marque_reference: 'REF-001',
            prix_vente: new Prisma.Decimal('25.500'),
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
          statut: StatutCommande.CONFIRME,
        }),
      }),
    );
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

  it('records a partial counter payment without creating another stock movement', async () => {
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
          statut: StatutCommande.CONFIRME,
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
