import { ConflictException } from '@nestjs/common';
import { Prisma, TypeMouvementStock } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { StockService } from './stock.service';

function createStockFixture(
  quantityOnHand: number,
  quantityReserved: number,
  purchasePrice: string | null = null,
) {
  const state = {
    id: 'stock-id',
    emplacement_id: 'location-id',
    storeListingVariantId: null,
    catalogueProductId: null,
    catalogueVariantId: null,
    catalogueImageId: null,
    frameImageUploadId: null,
    type_article: null,
    conception_verre: null,
    traitement_verre: null,
    puissance_droite: null,
    puissance_gauche: null,
    marque_reference: null,
    age_monture: null,
    public_cible: null,
    taille_monture: null,
    quantite_disponible: quantityOnHand,
    quantite_reservee: quantityReserved,
    seuil_reapprovisionnement: 0,
    prix_vente: new Prisma.Decimal('120.000'),
    prix_achat: purchasePrice ? new Prisma.Decimal(purchasePrice) : null,
    est_publie: false,
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: state.id }]),
    stock: {
      findMany: jest.fn().mockResolvedValue([{ id: state.id }]),
      findFirst: jest.fn().mockImplementation(async () => ({ ...state })),
      updateMany: jest.fn().mockImplementation(async ({ where, data }) => {
        if (
          state.quantite_disponible !== where.quantite_disponible ||
          state.quantite_reservee !== where.quantite_reservee
        ) {
          return { count: 0 };
        }
        state.quantite_disponible = data.quantite_disponible;
        state.quantite_reservee = data.quantite_reservee;
        if (data.prix_achat !== undefined) state.prix_achat = data.prix_achat;
        return { count: 1 };
      }),
    },
    mouvementStock: {
      create: jest.fn().mockImplementation(async ({ data }) => ({
        id: 'movement-id',
        ...data,
      })),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
  const authorization = {
    requirePermission: jest.fn().mockResolvedValue({ id: 'membership-id' }),
  };
  const prisma = {
    $transaction: jest.fn(
      (operation: (transaction: typeof tx) => Promise<unknown>) =>
        operation(tx),
    ),
  };
  const service = new StockService(
    prisma as unknown as PrismaService,
    authorization as unknown as StoreAuthorizationService,
    audit as never,
  );
  return { service, state, tx, audit, authorization, prisma };
}

describe('StockService', () => {
  it('records a receipt, recomputes weighted cost and audits in one transaction', async () => {
    const { service, state, tx, audit, prisma } = createStockFixture(
      2,
      1,
      '10.000',
    );

    await service.recevoir(
      'user-id',
      'store-id',
      'stock-id',
      1,
      '20.000',
      'INV-42',
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(state.quantite_disponible).toBe(3);
    expect(state.quantite_reservee).toBe(1);
    expect(state.prix_achat?.toString()).toBe('13.333');
    expect(tx.mouvementStock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: TypeMouvementStock.RECEPTION,
          quantite_precedente: 2,
          quantite_suivante: 3,
          reserve_precedente: 1,
          reserve_suivante: 1,
          reference: 'INV-42',
          cout_unitaire: new Prisma.Decimal('20.000'),
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('rejects adjustments below reserved quantity without writing', async () => {
    const { service, state, tx } = createStockFixture(5, 3);

    await expect(
      service.ajuster(
        'user-id',
        'store-id',
        'stock-id',
        2,
        'Comptage physique',
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(state.quantite_disponible).toBe(5);
    expect(tx.stock.updateMany).not.toHaveBeenCalled();
    expect(tx.mouvementStock.create).not.toHaveBeenCalled();
  });

  it('consumes both physical and reserved quantities when completing a sale', async () => {
    const { service, state, tx } = createStockFixture(5, 2, '40.000');

    await service.vendre(
      'user-id',
      'store-id',
      'stock-id',
      2,
      'ORDER-7',
    );

    expect(state.quantite_disponible).toBe(3);
    expect(state.quantite_reservee).toBe(0);
    expect(tx.mouvementStock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: TypeMouvementStock.VENTE,
          quantite_precedente: 5,
          quantite_suivante: 3,
          reserve_precedente: 2,
          reserve_suivante: 0,
          reference: 'ORDER-7',
        }),
      }),
    );
  });

  it('allows only one simultaneous reservation of the last available unit', async () => {
    const fixture = createStockFixture(1, 0);
    let transactionTail = Promise.resolve();
    fixture.prisma.$transaction.mockImplementation(
      async (operation: (transaction: typeof fixture.tx) => Promise<unknown>) => {
        const previous = transactionTail;
        let release!: () => void;
        transactionTail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        try {
          return await operation(fixture.tx);
        } finally {
          release();
        }
      },
    );

    const results = await Promise.allSettled([
      fixture.service.reserver(
        'user-id',
        'store-id',
        'stock-id',
        1,
        'ORDER-1',
      ),
      fixture.service.reserver(
        'user-id',
        'store-id',
        'stock-id',
        1,
        'ORDER-2',
      ),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(fixture.state.quantite_disponible).toBe(1);
    expect(fixture.state.quantite_reservee).toBe(1);
    expect(fixture.tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(fixture.tx.mouvementStock.create).toHaveBeenCalledTimes(1);
  });

  it('rejects an oversized order reservation without revealing remaining stock', async () => {
    const { service, state, tx } = createStockFixture(2, 1);

    await expect(
      service.reserverVarianteDansTransaction(
        tx as never,
        'store-id',
        'listing-variant-id',
        2,
        'user-id',
        'ORDER-1',
      ),
    ).rejects.toMatchObject({
      message: 'Le stock est insuffisant pour passer la commande.',
    });

    expect(state.quantite_disponible).toBe(2);
    expect(state.quantite_reservee).toBe(1);
    expect(tx.mouvementStock.create).not.toHaveBeenCalled();
  });
});
