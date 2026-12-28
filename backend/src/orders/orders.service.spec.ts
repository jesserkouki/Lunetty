import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  it('returns cart availability without exposing remaining quantities', async () => {
    const listingVariant = {
      id: 'listing-variant-id',
      prix: new Prisma.Decimal('120.000'),
      devise: 'TND',
      est_disponible: true,
      annonce: {
        id: 'listing-id',
        statut: 'ACTIVE',
        magasin_id: 'store-id',
        magasin: { nom: 'Optique', statut: 'ACTIVE' },
        produit: { nom: 'Monture' },
      },
      variante: {
        id: 'catalog-variant-id',
        variantName: 'Noir',
        couleur: 'Noir',
        taille: null,
      },
      stocks: [{ quantite_disponible: 3, quantite_reservee: 2 }],
    };
    const prisma = {
      panier: {
        findFirst: jest.fn().mockResolvedValue({ id: 'cart-id' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'cart-id',
          statut: 'ACTIVE',
          modifie_le: new Date(),
          articles: [
            {
              id: 'cart-item-id',
              quantite: 1,
              produit_vitrine: null,
              variante_annonce: listingVariant,
            },
          ],
        }),
      },
    };
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      {} as never,
      {} as never,
    );

    const cart = await service.getCart('customer-id');

    expect(cart.articles[0]).toMatchObject({ availability: 'DISPONIBLE' });
    expect(cart.articles[0].variante_annonce).not.toHaveProperty('stocks');
    expect(cart.articles[0]).not.toHaveProperty('stock_disponible');
    expect(JSON.stringify(cart)).not.toMatch(
      /quantite_disponible|quantite_reservee|stock_disponible/,
    );
  });

  it('rejects adding a listing quantity above available stock without returning its amount', async () => {
    const prisma = {
      varianteAnnonceMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'listing-variant-id',
          annonce: { magasin_id: 'store-id' },
          stocks: [{ quantite_disponible: 2, quantite_reservee: 1 }],
        }),
      },
      panier: { findFirst: jest.fn() },
    };
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      {} as never,
      {} as never,
    );

    await expect(
      service.upsertCartItem('customer-id', {
        variante_annonce_id: 'listing-variant-id',
        quantite: 2,
      }),
    ).rejects.toMatchObject({
      message: 'La quantité demandée dépasse le stock disponible.',
    });
    expect(prisma.panier.findFirst).not.toHaveBeenCalled();
  });

  it('rejects an oversized order when stock cannot be reserved', async () => {
    const listingVariant = {
      id: 'listing-variant-id',
      prix: new Prisma.Decimal('120.000'),
      devise: 'TND',
      reference_magasin: null,
      est_disponible: true,
      annonce: {
        magasin_id: 'store-id',
        statut: 'ACTIVE',
        supprime_le: null,
        magasin: { nom: 'Optique', statut: 'ACTIVE', supprime_le: null },
        produit: { nom: 'Monture', statut: 'ACTIVE', supprime_le: null },
      },
      variante: {
        id: 'catalog-variant-id',
        variantName: 'Noir',
        couleur: 'Noir',
        taille: null,
        reference_globale: null,
        est_actif: true,
      },
    };
    const tx = {
      commande: {
        create: jest.fn().mockResolvedValue({ id: 'order-id' }),
      },
      articleCommande: { updateMany: jest.fn() },
      panier: { update: jest.fn() },
    };
    const prisma = {
      panier: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cart-id',
          articles: [
            { quantite: 2, produit_vitrine: null, variante_annonce: listingVariant },
          ],
        }),
      },
      $transaction: jest.fn(
        (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    };
    const stockService = {
      reserverVarianteDansTransaction: jest
        .fn()
        .mockRejectedValue(
          new ConflictException('Le stock est insuffisant pour passer la commande.'),
        ),
    };
    const clientsMagasin = {
      upsertDansTransaction: jest.fn().mockResolvedValue({ id: 'store-customer-id' }),
    };
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      stockService as never,
      clientsMagasin as never,
    );

    await expect(service.createOrder('customer-id', {})).rejects.toMatchObject({
      message: 'Le stock est insuffisant pour passer la commande.',
    });
    expect(stockService.reserverVarianteDansTransaction).toHaveBeenCalledWith(
      tx,
      'store-id',
      'listing-variant-id',
      2,
      'customer-id',
      expect.any(String),
    );
    expect(tx.panier.update).not.toHaveBeenCalled();
  });

  it('rejects a cart containing listings from multiple stores', async () => {
    const listing = (storeId: string) => ({
      id: `listing-${storeId}`,
      prix: { toString: () => '10.00', mul: jest.fn(), },
      devise: 'TND',
      est_disponible: true,
      reference_magasin: null,
      annonce: {
        magasin_id: storeId,
        statut: 'ACTIVE',
        supprime_le: null,
        magasin: { nom: 'Store', statut: 'ACTIVE', supprime_le: null },
        produit: { nom: 'Product', statut: 'ACTIVE', supprime_le: null },
      },
      variante: {
        id: 'variant-id',
        variantName: 'Standard',
        couleur: null,
        taille: null,
        reference_globale: null,
        est_actif: true,
      },
    });
    const prisma = {
      panier: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cart-id',
          articles: [
            { quantite: 1, variante_annonce: listing('store-one') },
            { quantite: 1, variante_annonce: listing('store-two') },
          ],
        }),
      },
    };
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      {} as never,
      {} as never,
    );

    await expect(service.createOrder('owner-id', {}))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.panier.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ utilisateur_id: 'owner-id' }),
      }),
    );
  });
});
