import { ConflictException, ForbiddenException } from '@nestjs/common';
import { RoleMembre, RolePlateforme, StatutCommande } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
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
});
