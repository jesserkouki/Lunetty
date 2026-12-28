import { StatutAnnonce, StatutProduit } from '@prisma/client';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoreListingsService } from './store-listings.service';

describe('StoreListingsService', () => {
  it('lists private store listings for an authorized manager', async () => {
    const prisma = {
      magasin: { findFirst: jest.fn() },
      annonceMagasin: {
        findMany: jest.fn().mockResolvedValue([{ id: 'listing-id' }]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    };
    const storeAuthorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
    };
    const service = new StoreListingsService(
      prisma as unknown as PrismaService,
      storeAuthorization as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
    );

    await service.listManaged('user-id', 'store-id', {
      page: 1,
      limit: 20,
      skip: 0,
    });

    expect(storeAuthorization.requirePermission).toHaveBeenCalledWith(
      'user-id',
      'store-id',
      'shop.manage_products',
    );
    expect(prisma.magasin.findFirst).not.toHaveBeenCalled();
    expect(prisma.annonceMagasin.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { magasin_id: 'store-id', supprime_le: null },
        orderBy: { cree_le: 'desc' },
        skip: 0,
        take: 20,
      }),
    );
  });

  it('keeps unavailable active variants public without selecting stock data', async () => {
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue({ id: 'store-id' }) },
      annonceMagasin: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'listing-id',
            variantes: [{ id: 'variant-id', est_disponible: false }],
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    };
    const service = new StoreListingsService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
    );

    const result = await service.listPublic('store-id', {
      page: 1,
      limit: 20,
      skip: 0,
    });

    expect(result.data).toEqual([
      {
        id: 'listing-id',
        variantes: [{ id: 'variant-id', est_disponible: false }],
      },
    ]);
    expect(prisma.annonceMagasin.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          statut: StatutAnnonce.ACTIVE,
          produit: {
            is: { statut: StatutProduit.ACTIVE, supprime_le: null },
          },
        }),
        select: expect.objectContaining({
          variantes: expect.objectContaining({
            where: {
              variante: { is: { est_actif: true } },
            },
            select: expect.objectContaining({
              est_disponible: true,
            }),
          }),
        }),
      }),
    );
    const select = prisma.annonceMagasin.findMany.mock.calls[0][0].select;
    expect(select.variantes.select).not.toHaveProperty('stocks');
  });
});
