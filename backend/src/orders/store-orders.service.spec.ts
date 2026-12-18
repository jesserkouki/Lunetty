import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma, RoleMembre, RolePlateforme, StatutCommande } from '@prisma/client';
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
});
