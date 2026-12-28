import { ForbiddenException } from '@nestjs/common';
import { RoleMembre, StatutAdhesion, StatutMagasin } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StoreAuthorizationService } from './store-authorization.service';

describe('StoreAuthorizationService', () => {
  it('uses the owner exception to grant the complete stable catalog', () => {
    const service = new StoreAuthorizationService({} as PrismaService);
    const permissions = service.effectivePermissions({
      id: 'membership-id',
      role: RoleMembre.PROPRIETAIRE,
      permission_preset: null,
      permissions: [],
    });

    expect(permissions.has('transactions.view')).toBe(true);
    expect(permissions.has('employees.manage_permissions')).toBe(true);
    expect(permissions.size).toBeGreaterThan(25);
  });

  it('prevents non-owners from elevating their role with permission overrides', () => {
    const service = new StoreAuthorizationService({} as PrismaService);
    const permissions = service.effectivePermissions({
      id: 'membership-id',
      role: RoleMembre.GERANT,
      permission_preset: 'stock_manager',
      permissions: [
        { code: 'inventory.adjust_stock', autorise: false },
        { code: 'transactions.view', autorise: true },
      ],
    });

    expect(permissions.has('inventory.view')).toBe(true);
    expect(permissions.has('inventory.adjust_stock')).toBe(false);
    expect(permissions.has('transactions.view')).toBe(false);
  });

  it('adds dashboard block permissions from compatible presets', () => {
    const service = new StoreAuthorizationService({} as PrismaService);
    const permissions = service.effectivePermissions({
      id: 'membership-id',
      role: RoleMembre.EMPLOYE,
      permission_preset: 'read_only',
      permissions: [],
    });

    expect(permissions.has('dashboard.view')).toBe(true);
    expect(permissions.has('dashboard.view_orders')).toBe(true);
    expect(permissions.has('dashboard.view_stock')).toBe(true);
  });

  it('expands the temporary dashboard financial alias', () => {
    const service = new StoreAuthorizationService({} as PrismaService);
    const permissions = service.effectivePermissions({
      id: 'membership-id',
      role: RoleMembre.EMPLOYE,
      permission_preset: 'custom',
      permissions: [{ code: 'dashboard.view_financials', autorise: true }],
    });

    expect(permissions.has('dashboard.view_financials')).toBe(true);
    expect(permissions.has('dashboard.view_revenue')).toBe(true);
    expect(permissions.has('dashboard.view_finance')).toBe(true);
  });

  it('requires an included offer feature and per-member enablement for assistant access', async () => {
    const membership = {
      id: 'membership-id',
      role: RoleMembre.EMPLOYE,
      permission_preset: 'custom',
      assistant_ia_active: false,
      permissions: [],
    };
    const prisma = {
      membreMagasin: { findFirst: jest.fn().mockResolvedValue(membership) },
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          offre_vendeur_snapshot: {
            features: { ai_assistant: true },
          },
        }),
      },
    };
    const service = new StoreAuthorizationService(prisma as unknown as PrismaService);

    await expect(
      service.requireAssistantAccess('employee-id', 'store-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    membership.assistant_ia_active = true;
    await expect(
      service.requireAssistantAccess('employee-id', 'store-id'),
    ).resolves.toMatchObject({ id: 'membership-id' });
    expect(prisma.magasin.findFirst).toHaveBeenCalledTimes(2);
  });

  it('denies access immediately when no active membership exists', async () => {
    const prisma = {
      membreMagasin: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new StoreAuthorizationService(prisma as unknown as PrismaService);

    await expect(
      service.requirePermission('employee-id', 'other-store-id', 'orders.view'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          utilisateur_id: 'employee-id',
          magasin_id: 'other-store-id',
          statut: StatutAdhesion.ACTIVE,
          magasin: {
            is: {
              statut: StatutMagasin.ACTIVE,
              supprime_le: null,
            },
          },
        },
      }),
    );
  });

  it('re-reads overrides so a revoked permission fails on the next request', async () => {
    let allowed = true;
    const prisma = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          offre_vendeur_snapshot: {
            features: { stock_management: true },
          },
        }),
      },
      membreMagasin: {
        findFirst: jest.fn().mockImplementation(async () => ({
          id: 'membership-id',
          role: RoleMembre.EMPLOYE,
          permission_preset: 'custom',
          permissions: [
            { code: 'inventory.adjust_stock', autorise: allowed },
          ],
        })),
      },
    };
    const service = new StoreAuthorizationService(prisma as unknown as PrismaService);

    await expect(
      service.requirePermission('employee-id', 'store-id', 'inventory.adjust_stock'),
    ).resolves.toMatchObject({ id: 'membership-id' });

    allowed = false;
    await expect(
      service.requirePermission('employee-id', 'store-id', 'inventory.adjust_stock'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.magasin.findFirst).toHaveBeenCalledTimes(1);
  });

  it('blocks stock permissions when the seller offer lacks stock management', async () => {
    const prisma = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          offre_vendeur_snapshot: {
            features: { stock_management: false },
          },
        }),
      },
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership-id',
          role: RoleMembre.PROPRIETAIRE,
          permission_preset: null,
          permissions: [],
        }),
      },
    };
    const service = new StoreAuthorizationService(prisma as unknown as PrismaService);

    await expect(
      service.requirePermission('owner-id', 'store-id', 'inventory.view'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('keeps storefront view and updates available without an Espace Pro offer', async () => {
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership-id',
          role: RoleMembre.PROPRIETAIRE,
          permission_preset: null,
          permissions: [],
        }),
      },
    };
    const service = new StoreAuthorizationService(prisma as unknown as PrismaService);

    await expect(
      service.requirePermission('owner-id', 'store-id', 'shop.update'),
    ).resolves.toMatchObject({ id: 'membership-id' });
    await expect(
      service.requirePermission('owner-id', 'store-id', 'shop.view'),
    ).resolves.toMatchObject({ id: 'membership-id' });
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledTimes(2);
  });

  it('keeps paid product management gated but allows direct storefront publishing', async () => {
    const prisma = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          offre_vendeur_snapshot: null,
        }),
      },
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership-id',
          role: RoleMembre.PROPRIETAIRE,
          permission_preset: null,
          permissions: [],
        }),
      },
    };
    const service = new StoreAuthorizationService(prisma as unknown as PrismaService);

    await expect(
      service.requirePermission('owner-id', 'store-id', 'shop.manage_products'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.requireStorefrontProductPermission('owner-id', 'store-id'),
    ).resolves.toMatchObject({ id: 'membership-id' });
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledTimes(2);
  });
});
