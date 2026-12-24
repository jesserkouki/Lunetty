import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  AgeMontureStock,
  ConceptionVerreStock,
  Prisma,
  PublicCible,
  RoleMembre,
  TraitementVerreStock,
  TypeArticleStock,
  TypeMouvementStock,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { InventoryService } from './inventory.service';

describe('InventoryService', () => {
  const authorization = {
    requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.GERANT }),
  };
  const audit = { record: jest.fn().mockResolvedValue({}) };
  const stockService = {
    reserver: jest.fn().mockResolvedValue({ id: 'movement-id' }),
    vendre: jest.fn().mockResolvedValue({ id: 'movement-id' }),
    ajusterDelta: jest.fn().mockResolvedValue({ id: 'movement-id' }),
    recevoirDansTransaction: jest.fn().mockResolvedValue({ id: 'movement-id' }),
  };

  function makeService(prisma: unknown) {
    return new InventoryService(
      prisma as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as never,
      stockService as never,
    );
  }

  beforeEach(() => jest.clearAllMocks());

  it('returns an allowlisted public listing with availability but no stock details', async () => {
    const listingVariant = {
      id: 'listing-variant-1',
      prix: new Prisma.Decimal('120.000'),
      devise: 'TND',
      est_disponible: true,
    };
    const stocks = [
      {
        storeListingVariantId: 'listing-variant-2',
        marque_reference: 'RB-02',
        quantite_disponible: 1,
        quantite_reservee: 0,
        cree_le: new Date('2026-12-03T10:00:00.000Z'),
        variante_annonce: {
          id: 'listing-variant-2',
          prix: new Prisma.Decimal('140.000'),
          devise: 'TND',
          est_disponible: false,
        },
        catalogueProduct: null,
        catalogueVariant: null,
        catalogueImage: null,
      },
      {
        storeListingVariantId: listingVariant.id,
        marque_reference: 'RB-01',
        quantite_disponible: 2,
        quantite_reservee: 1,
        cree_le: new Date('2026-12-02T10:00:00.000Z'),
        variante_annonce: listingVariant,
        catalogueProduct: { brand: 'Ray-Ban', reference: 'RB-01', model: 'Wayfarer' },
        catalogueVariant: { colorName: 'Noir' },
        catalogueImage: {
          imageUrl: '/images/frame.webp',
          isVerified: true,
          product: { isActive: true },
        },
      },
      {
        storeListingVariantId: listingVariant.id,
        marque_reference: 'RB-01',
        quantite_disponible: 0,
        quantite_reservee: 0,
        cree_le: new Date('2026-12-01T10:00:00.000Z'),
        variante_annonce: listingVariant,
        catalogueProduct: { brand: 'Ray-Ban', reference: 'RB-01', model: 'Wayfarer' },
        catalogueVariant: { colorName: 'Noir' },
        catalogueImage: null,
      },
    ];
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }) },
      stock: { findMany: jest.fn().mockResolvedValue(stocks) },
    };
    const service = makeService(prisma);

    const result = await service.listPublishedFrames('store-id', {
      page: 1,
      limit: 20,
      skip: 0,
    });

    expect(result.data).toEqual([
      {
        listingVariantId: 'listing-variant-2',
        name: 'RB-02',
        brand: '',
        reference: 'RB-02',
        color: null,
        price: '140',
        currency: 'TND',
        imageUrl: null,
        availability: 'RUPTURE',
        createdAt: '2026-12-03T10:00:00.000Z',
      },
      {
        listingVariantId: 'listing-variant-1',
        name: 'Wayfarer',
        brand: 'Ray-Ban',
        reference: 'RB-01',
        color: 'Noir',
        price: '120',
        currency: 'TND',
        imageUrl: '/images/frame.webp',
        availability: 'DISPONIBLE',
        createdAt: '2026-12-02T10:00:00.000Z',
      },
    ]);
    expect(result.meta.total).toBe(2);
    for (const item of result.data) {
      expect(item).not.toHaveProperty('id');
      expect(item).not.toHaveProperty('stock_id');
      expect(item).not.toHaveProperty('quantite_disponible');
      expect(item).not.toHaveProperty('quantite_reservee');
      expect(item).not.toHaveProperty('seuil_reapprovisionnement');
      expect(item).not.toHaveProperty('prix_achat');
      expect(item).not.toHaveProperty('emplacement_id');
    }
    expect(prisma.stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          storeListingVariantId: { not: null },
        }),
        select: expect.objectContaining({
          storeListingVariantId: true,
          quantite_disponible: true,
          quantite_reservee: true,
        }),
      }),
    );
    const stockQuery = prisma.stock.findMany.mock.calls[0][0];
    expect(stockQuery.where).not.toHaveProperty('quantite_disponible');
    const selected = stockQuery.select;
    expect(selected).not.toHaveProperty('id');
    expect(selected).not.toHaveProperty('emplacement_id');
    expect(selected).not.toHaveProperty('prix_achat');
    expect(selected).not.toHaveProperty('seuil_reapprovisionnement');
  });

  it('filters inventory rows by an authorized store location', async () => {
    const stock = {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    };
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }) },
      stock,
      $queryRaw: jest.fn().mockResolvedValue([
        {
          total: 0n,
          low: 0n,
          out: 0n,
          frames: 0n,
          lenses: 0n,
          contacts: 0n,
        },
      ]),
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    const service = makeService(prisma);
    const pagination = Object.assign(new PaginationDto(), {
      page: 1,
      limit: 20,
    });

    await service.list('user-id', 'store-id', {
      page: pagination.page,
      limit: pagination.limit,
      locationId: 'location-id',
    });

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'user-id',
      'store-id',
      'inventory.view',
    );
    expect(stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          location: { magasin_id: 'store-id' },
          emplacement_id: 'location-id',
        },
      }),
    );
    expect(stock.count).toHaveBeenCalledWith({
      where: {
        location: { magasin_id: 'store-id' },
        emplacement_id: 'location-id',
      },
    });
    expect(prisma.$queryRaw.mock.calls[0][0].sql).toContain('::uuid');
    expect(prisma.$queryRaw.mock.calls[0][0].sql).toMatch(
      /s\."location_id" = \?::uuid/,
    );
  });

  it('searches normalized stock identities in the database with store-scoped paging', async () => {
    const stock = {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'matching-stock',
          quantite_disponible: 2,
          quantite_reservee: 0,
          prix_vente: null,
          prix_achat: null,
        },
      ]),
      count: jest.fn(),
    };
    const rawQuery = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'matching-stock', total: 10_000n }])
      .mockResolvedValueOnce([
        {
          total: 10_000n,
          low: 0n,
          out: 0n,
          frames: 10_000n,
          lenses: 0n,
          contacts: 0n,
        },
      ]);
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }) },
      stock,
      $queryRaw: rawQuery,
    };
    const service = makeService(prisma);

    const result = await service.list('user-id', 'store-id', {
      page: 2,
      limit: 20,
      taille: 20,
      locationId: 'location-id',
      q: 'Gucci 0447',
    });

    expect(result.meta).toMatchObject({ page: 2, limit: 20, total: 10_000 });
    expect(rawQuery).toHaveBeenCalledTimes(2);
    expect(rawQuery.mock.calls[0][0].sql).toMatch(
      /s\."location_id" = \?::uuid/,
    );
    expect(rawQuery.mock.calls[1][0].sql).toMatch(
      /s\."location_id" = \?::uuid/,
    );
    expect(rawQuery.mock.calls[0][0].sql).toContain('"modifie_le"');
    expect(rawQuery.mock.calls[0][0].values).toContain('store-id');
    expect(rawQuery.mock.calls[0][0].values).toContain('location-id');
    expect(rawQuery.mock.calls[0][0].values).toContain('%gucci%');
    expect(rawQuery.mock.calls[0][0].values).toContain('%0447%');
    expect(stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['matching-stock'] } }),
      }),
    );
  });

  it('returns a zero-valued summary for an empty store using a UUID-scoped query', async () => {
    const rawQuery = jest.fn().mockResolvedValue([
      {
        references: 0n,
        units: 0n,
        reserved_units: 0n,
        purchase_value: '0',
        selling_value: '0',
        low: 0n,
        out: 0n,
      },
    ]);
    const service = makeService({
      magasin: { findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }) },
      $queryRaw: rawQuery,
    });

    await expect(service.resume('user-id', 'store-id')).resolves.toEqual({
      references: 0,
      unites: 0,
      reservees: 0,
      valeur_achat: '0',
      valeur_vente: '0',
      stock_bas: 0,
      ruptures: 0,
      devise: 'TND',
    });
    expect(rawQuery.mock.calls[0][0].sql).toContain('::uuid');
  });

  it('filters by color and audience and applies descending sort direction', async () => {
    const stock = {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    };
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }) },
      stock,
      $queryRaw: jest.fn().mockResolvedValue([
        {
          total: 0n,
          low: 0n,
          out: 0n,
          frames: 0n,
          prescription_glasses: 0n,
          sun_glasses: 0n,
          contacts: 0n,
        },
      ]),
    };
    const service = makeService(prisma);

    await service.list('user-id', 'store-id', {
      page: 1,
      limit: 20,
      couleur: 'noir',
      publicCible: PublicCible.FEMME,
      tri: 'marque',
      ordre: 'desc',
    });

    expect(stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          location: { magasin_id: 'store-id' },
          public_cible: PublicCible.FEMME,
          AND: [
            {
              OR: [
                { couleur: { contains: 'noir', mode: 'insensitive' } },
                { code_couleur: { contains: 'noir', mode: 'insensitive' } },
              ],
            },
          ],
        },
        orderBy: [{ marque: 'desc' }, { modele: 'desc' }],
        select: expect.objectContaining({
          articles_commande: expect.objectContaining({
            where: expect.objectContaining({
              order: expect.objectContaining({ magasin_id: 'store-id' }),
            }),
          }),
        }),
      }),
    );
  });

  it('keeps brand suggestions scoped to the requested store', async () => {
    const stock = {
      findMany: jest.fn().mockResolvedValue([{ marque: 'Ray-Ban' }]),
    };
    const service = makeService({ stock });

    await expect(
      service.suggestions('user-id', 'store-b', { champ: 'marque' }),
    ).resolves.toMatchObject({ suggestions: ['Ray-Ban'] });
    expect(stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          location: { magasin_id: 'store-b', est_actif: true },
        }),
      }),
    );
  });

  it('finds an exact frame duplicate only in the active authorized store', async () => {
    const stock = {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'matching-stock',
          marque: 'Ray-Ban',
          modele: 'Wayfarer',
          reference: 'RB 5154',
          couleur: 'Noîr',
          quantite_disponible: 3,
          quantite_reservee: 1,
        },
      ]),
    };
    const service = makeService({ stock });

    await expect(
      service.findDuplicate('user-id', 'store-1', {
        marque: 'ray ban',
        reference: 'RB5154',
        couleur: 'noir',
      }),
    ).resolves.toMatchObject({ id: 'matching-stock' });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'user-id',
      'store-1',
      'inventory.create',
    );
    expect(stock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          type_article: TypeArticleStock.MONTURE,
          location: { magasin_id: 'store-1', est_actif: true },
          AND: expect.arrayContaining([
            {
              recherche_normalisee: {
                contains: 'rayban',
                mode: 'insensitive',
              },
            },
          ]),
        }),
      }),
    );
  });

  it('does not treat a different frame color as a duplicate', async () => {
    const stock = {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'other-color',
          marque: 'Ray-Ban',
          modele: 'Wayfarer',
          reference: 'RB 5154',
          couleur: 'Écaille',
          quantite_disponible: 3,
          quantite_reservee: 0,
        },
      ]),
    };
    const service = makeService({ stock });

    await expect(
      service.findDuplicate('user-id', 'store-1', {
        marque: 'ray-ban',
        reference: 'RB5154',
        couleur: 'noir',
      }),
    ).resolves.toBeNull();
  });

  it('reserves stock and records the movement in one transaction', async () => {
    const tx = {
      stock: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'stock-id',
          quantite_disponible: 10,
          quantite_reservee: 2,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      mouvementStock: {
        create: jest.fn().mockResolvedValue({ id: 'movement-id' }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);
    stockService.reserver.mockResolvedValueOnce({ id: 'movement-id' });

    await service.createMovement('user-id', 'store-id', 'stock-id', {
      type: TypeMouvementStock.RESERVE,
      quantite: 3,
    });

    expect(stockService.reserver).toHaveBeenCalledWith(
      'user-id',
      'store-id',
      'stock-id',
      3,
      '',
    );
  });

  it('rejects a sale that would consume reserved stock', async () => {
    const tx = {
      stock: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'stock-id',
          quantite_disponible: 10,
          quantite_reservee: 8,
        }),
        updateMany: jest.fn(),
      },
      mouvementStock: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);
    stockService.vendre.mockRejectedValueOnce(
      new ConflictException('Le stock non réservé est insuffisant.'),
    );

    await expect(
      service.createMovement('user-id', 'store-id', 'stock-id', {
        type: TypeMouvementStock.VENTE,
        quantite: 3,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(stockService.vendre).toHaveBeenCalledWith(
      'user-id',
      'store-id',
      'stock-id',
      3,
      '',
      undefined,
    );
  });

  it('rejects a confirmed adjustment if stock changed after proposal', async () => {
    const tx = {
      stock: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'stock-id',
          quantite_disponible: 11,
          quantite_reservee: 2,
        }),
        updateMany: jest.fn(),
      },
      mouvementStock: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);
    stockService.ajusterDelta.mockRejectedValueOnce(
      new ConflictException('Le stock a changé entre-temps.'),
    );

    await expect(
      service.createMovement(
        'user-id',
        'store-id',
        'stock-id',
        {
          type: TypeMouvementStock.AJUSTEMENT,
          quantite: 3,
          note: 'Correction après inventaire',
        },
        10,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(stockService.ajusterDelta).toHaveBeenCalledWith(
      'user-id',
      'store-id',
      'stock-id',
      3,
      'Correction après inventaire',
      10,
    );
  });

  it('creates a standalone prescription-glasses stock item', async () => {
    const stock = { id: 'stock-id', quantite_disponible: 0 };
    const tx = {
      stock: {
        create: jest.fn().mockResolvedValue(stock),
        findFirst: jest.fn().mockResolvedValue(stock),
      },
      mouvementStock: { create: jest.fn() },
    };
    const prisma = {
      emplacementMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'location-id' }),
      },
      varianteAnnonceMagasin: { findFirst: jest.fn() },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-id', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.VERRE_VUE,
        conception_verre: ConceptionVerreStock.SIMPLE,
        traitement_verre: TraitementVerreStock.BLEU,
        puissance_droite: -2,
        puissance_gauche: -1.5,
        prix_vente: '120.000',
      }),
    ).resolves.toEqual(stock);

    expect(prisma.varianteAnnonceMagasin.findFirst).not.toHaveBeenCalled();
    expect(tx.stock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type_article: TypeArticleStock.VERRE_VUE,
          conception_verre: ConceptionVerreStock.SIMPLE,
          traitement_verre: TraitementVerreStock.BLEU,
          puissance_droite: -2,
          puissance_gauche: -1.5,
          emplacement_id: 'location-id',
        }),
      }),
    );
    expect(stockService.recevoirDansTransaction).not.toHaveBeenCalled();
  });

  it('requires both eye powers for optical glass stock', async () => {
    const prisma = {
      emplacementMagasin: { findFirst: jest.fn() },
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-id', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.VERRE_SOLEIL,
        conception_verre: ConceptionVerreStock.PROGRESSIF,
        traitement_verre: TraitementVerreStock.PHOTO,
        puissance_droite: 1,
        prix_vente: '150.000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.emplacementMagasin.findFirst).not.toHaveBeenCalled();
  });

  it('requires frame reference, audience, and size', async () => {
    const prisma = {
      emplacementMagasin: { findFirst: jest.fn() },
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-id', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.MONTURE,
        marque_reference: 'Monture test',
        public_cible: PublicCible.ENFANT,
        prix_vente: '200.000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.emplacementMagasin.findFirst).not.toHaveBeenCalled();
  });

  it('creates stock with matching catalogue product and variant links', async () => {
    const stock = {
      id: 'stock-id',
      catalogueProductId: 'catalogue-p1',
      catalogueVariantId: 'catalogue-v1',
    };
    const tx = {
      stock: {
        create: jest.fn().mockResolvedValue(stock),
        findFirst: jest.fn().mockResolvedValue(stock),
      },
      mouvementStock: { create: jest.fn() },
    };
    const prisma = {
      emplacementMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'location-id' }),
      },
      varianteAnnonceMagasin: { findFirst: jest.fn() },
      catalogueProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'catalogue-p1' }),
      },
      catalogueProductImage: {
        findFirst: jest.fn().mockResolvedValue({ id: 'catalogue-image-1' }),
      },
      catalogueProductVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'catalogue-v1',
          catalogueProductId: 'catalogue-p1',
        }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-1', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.MONTURE,
        marque_reference: 'Frame reference',
        public_cible: PublicCible.MIXTE,
        age_monture: AgeMontureStock.ADULTE,
        taille_monture: '52-18',
        catalogueProductId: 'catalogue-p1',
        catalogueVariantId: 'catalogue-v1',
        catalogueImageId: 'catalogue-image-1',
        quantite_disponible: 0,
        seuil_reapprovisionnement: 0,
        prix_vente: '220.000',
      }),
    ).resolves.toEqual(stock);

    expect(tx.stock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          catalogueProductId: 'catalogue-p1',
          catalogueVariantId: 'catalogue-v1',
          catalogueImageId: 'catalogue-image-1',
        }),
      }),
    );
  });

  it('replaces a frame image only with an upload owned by the same shop', async () => {
    const current = {
      id: 'stock-id',
      type_article: TypeArticleStock.MONTURE,
      seuil_reapprovisionnement: 3,
      catalogueProductId: null,
      catalogueVariantId: null,
      catalogueImageId: null,
      frameImageUploadId: 'old-image',
    };
    const tx = {
      stock: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      stock: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(current)
          .mockResolvedValueOnce({
            ...current,
            frameImageUploadId: 'new-image',
          }),
      },
      frameImageUpload: {
        findFirst: jest.fn().mockResolvedValue({ id: 'new-image' }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);

    await service.update('owner-id', 'shop-a', 'stock-id', {
      seuil_reapprovisionnement: 3,
      frameImageUploadId: 'new-image',
      catalogueImageId: null,
    });

    expect(prisma.frameImageUpload.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'new-image',
          storeId: 'shop-a',
        }),
      }),
    );
    expect(tx.stock.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          frameImageUploadId: 'new-image',
          catalogueImageId: null,
        }),
      }),
    );

    prisma.stock.findFirst.mockResolvedValueOnce(current);
    prisma.frameImageUpload.findFirst.mockResolvedValue(null);
    await expect(
      service.update('owner-id', 'shop-b', 'stock-id', {
        seuil_reapprovisionnement: 3,
        frameImageUploadId: 'new-image',
        catalogueImageId: null,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.stock.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects a catalogue variant belonging to another product', async () => {
    const prisma = {
      emplacementMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'location-id' }),
      },
      varianteAnnonceMagasin: { findFirst: jest.fn() },
      catalogueProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'catalogue-p1' }),
      },
      catalogueProductImage: { findFirst: jest.fn() },
      catalogueProductVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'catalogue-v1',
          catalogueProductId: 'catalogue-p2',
        }),
      },
      $transaction: jest.fn(),
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-1', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.MONTURE,
        marque_reference: 'Frame reference',
        public_cible: PublicCible.MIXTE,
        age_monture: AgeMontureStock.ADULTE,
        taille_monture: '52-18',
        catalogueProductId: 'catalogue-p1',
        catalogueVariantId: 'catalogue-v1',
        catalogueImageId: 'catalogue-image-1',
        quantite_disponible: 0,
        seuil_reapprovisionnement: 0,
        prix_vente: '220.000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('persists only an uploaded image owned by the stock shop', async () => {
    const tx = {
      stock: {
        create: jest.fn().mockResolvedValue({
          id: 'stock-id',
          frameImageUploadId: 'frame-image-id',
        }),
        findFirst: jest.fn().mockResolvedValue({
          id: 'stock-id',
          frameImageUploadId: 'frame-image-id',
        }),
      },
      mouvementStock: { create: jest.fn() },
    };
    const prisma = {
      emplacementMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'location-id' }),
      },
      varianteAnnonceMagasin: { findFirst: jest.fn() },
      frameImageUpload: {
        findFirst: jest.fn().mockResolvedValue({ id: 'frame-image-id' }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);
    const input = {
      emplacement_id: 'location-id',
      type_article: TypeArticleStock.MONTURE,
      marque_reference: 'Ray-Ban RB5228',
      public_cible: PublicCible.MIXTE,
      age_monture: AgeMontureStock.ADULTE,
      taille_monture: '52-18',
      frameImageUploadId: 'frame-image-id',
      prix_vente: '180.000',
    };

    await service.create('owner-id', 'store-1', input);

    expect(prisma.frameImageUpload.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'frame-image-id',
          storeId: 'store-1',
        }),
      }),
    );
    expect(tx.stock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          frameImageUploadId: 'frame-image-id',
        }),
      }),
    );

    prisma.frameImageUpload.findFirst.mockResolvedValue(null);
    await expect(
      service.create('owner-id', 'store-2', input),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('allows two shops to reference the same catalogue variant independently', async () => {
    const createForShop = (storeId: string) => {
      const tx = {
        stock: {
          create: jest.fn().mockResolvedValue({
            id: `${storeId}-stock`,
            catalogueVariantId: 'catalogue-v1',
          }),
          findFirst: jest.fn().mockResolvedValue({
            id: `${storeId}-stock`,
            catalogueVariantId: 'catalogue-v1',
          }),
        },
        mouvementStock: { create: jest.fn() },
      };
      const prisma = {
        emplacementMagasin: {
          findFirst: jest.fn().mockResolvedValue({ id: `${storeId}-location` }),
        },
        varianteAnnonceMagasin: { findFirst: jest.fn() },
        catalogueProduct: {
          findFirst: jest.fn().mockResolvedValue({ id: 'catalogue-p1' }),
        },
        catalogueProductImage: {
          findFirst: jest.fn().mockResolvedValue({ id: 'catalogue-image-1' }),
        },
        catalogueProductVariant: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'catalogue-v1',
            catalogueProductId: 'catalogue-p1',
          }),
        },
        $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
          callback(tx),
        ),
      };
      return makeService(prisma);
    };

    const first = await createForShop('store-1').create('owner-1', 'store-1', {
      emplacement_id: 'store-1-location',
      type_article: TypeArticleStock.MONTURE,
      marque_reference: 'Shared frame',
      public_cible: PublicCible.MIXTE,
      age_monture: AgeMontureStock.ADULTE,
      taille_monture: '52-18',
      catalogueProductId: 'catalogue-p1',
      catalogueVariantId: 'catalogue-v1',
      catalogueImageId: 'catalogue-image-1',
      prix_vente: '220.000',
    });
    const second = await createForShop('store-2').create('owner-2', 'store-2', {
      emplacement_id: 'store-2-location',
      type_article: TypeArticleStock.MONTURE,
      marque_reference: 'Shared frame',
      public_cible: PublicCible.MIXTE,
      age_monture: AgeMontureStock.ADULTE,
      taille_monture: '52-18',
      catalogueProductId: 'catalogue-p1',
      catalogueVariantId: 'catalogue-v1',
      catalogueImageId: 'catalogue-image-1',
      prix_vente: '220.000',
    });

    expect(first.catalogueVariantId).toBe('catalogue-v1');
    expect(second.catalogueVariantId).toBe('catalogue-v1');
  });

  it('rejects an unverified or mismatched catalogue image', async () => {
    const tx = {
      stock: { create: jest.fn() },
      mouvementStock: { create: jest.fn() },
    };
    const prisma = {
      emplacementMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'location-id' }),
      },
      varianteAnnonceMagasin: { findFirst: jest.fn() },
      catalogueProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'catalogue-p1' }),
      },
      catalogueProductVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'catalogue-v1',
          catalogueProductId: 'catalogue-p1',
        }),
      },
      catalogueProductImage: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-1', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.MONTURE,
        marque_reference: 'Frame reference',
        public_cible: PublicCible.MIXTE,
        age_monture: AgeMontureStock.ADULTE,
        taille_monture: '52-18',
        catalogueProductId: 'catalogue-p1',
        catalogueVariantId: 'catalogue-v1',
        catalogueImageId: 'unverified-image',
        prix_vente: '220.000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.catalogueProductImage.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isVerified: true,
          catalogueProductId: 'catalogue-p1',
          OR: [{ variantId: null }, { variantId: 'catalogue-v1' }],
        }),
      }),
    );
    expect(tx.stock.create).not.toHaveBeenCalled();
  });

  it('returns an existing stock record for an idempotent retry in the same shop', async () => {
    const existing = { id: 'created-stock', creationRequestId: 'request-1' };
    const prisma = {
      stock: {
        findFirst: jest.fn().mockResolvedValue(existing),
      },
    };
    const service = makeService(prisma);

    await expect(
      service.create('owner-id', 'store-1', {
        emplacement_id: 'location-id',
        type_article: TypeArticleStock.MONTURE,
        marque_reference: 'Frame reference',
        public_cible: PublicCible.MIXTE,
        age_monture: AgeMontureStock.ADULTE,
        taille_monture: '52-18',
        creationRequestId: '00000000-0000-4000-8000-000000000001',
        prix_vente: '220.000',
      }),
    ).resolves.toEqual(existing);
  });
});
