import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorefrontProductsService } from './storefront-products.service';
import { CreateStorefrontProductDto } from './dto/create-storefront-product.dto';
import { UpdateStorefrontProductDto } from './dto/update-storefront-product.dto';

describe('StorefrontProductsService', () => {
  it('validates the included-lenses choice from multipart and JSON inputs', async () => {
    const createInput = plainToInstance(CreateStorefrontProductDto, {
      includesLenses: 'true',
      title: 'Lunettes Riviera',
      description: 'Monture de qualité',
      category: 'Lunettes',
      condition: 'NEUF',
      price: '120',
    });
    const updateInput = plainToInstance(UpdateStorefrontProductDto, {
      includesLenses: false,
    });
    const invalidInput = plainToInstance(UpdateStorefrontProductDto, {
      includesLenses: 'yes',
    });

    await expect(validate(createInput)).resolves.toHaveLength(0);
    expect(createInput.includesLenses).toBe(true);
    await expect(validate(updateInput)).resolves.toHaveLength(0);
    expect(updateInput.includesLenses).toBe(false);
    expect(await validate(invalidInput)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'includesLenses' }),
      ]),
    );
  });

  const authorization = {
    requireStorefrontProductPermission: jest.fn().mockResolvedValue({}),
  };
  const audit = { record: jest.fn().mockResolvedValue({}) };
  const transaction = {
    produitVitrine: {
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const prisma = {
    magasin: { findFirst: jest.fn() },
    produitVitrine: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: StorefrontProductsService;
  let uploadsDirectory: string;
  let png: Buffer;

  beforeEach(async () => {
    jest.clearAllMocks();
    uploadsDirectory = await mkdtemp(
      join(tmpdir(), 'lunetty-storefront-product-'),
    );
    png = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 3,
        background: { r: 12, g: 34, b: 56 },
      },
    })
      .png()
      .toBuffer();
    authorization.requireStorefrontProductPermission.mockResolvedValue({});
    prisma.magasin.findFirst.mockResolvedValue({ devise: 'TND' });
    transaction.produitVitrine.create.mockResolvedValue({
      id: 'product-id',
      magasin_id: 'store-id',
      titre: 'Lunettes Riviera',
      description: 'Monture neuve',
      categorie: 'Lunettes',
      couleur: 'Noir',
      includes_lenses: true,
      etat: 'NEUF',
      prix: new Prisma.Decimal('120.000'),
      prix_initial: new Prisma.Decimal('150.000'),
      devise: 'TND',
      publie_le: new Date('2026-11-28T12:00:00.000Z'),
      medias: [{ id: 'media-id', mime_type: 'image/webp', ordre: 0 }],
    });
    transaction.produitVitrine.update.mockResolvedValue({
      id: 'product-id',
      magasin_id: 'store-id',
      titre: 'Lunettes Riviera',
      description: 'Monture neuve',
      categorie: 'Lunettes',
      couleur: 'Noir',
      includes_lenses: true,
      etat: 'NEUF',
      prix: new Prisma.Decimal('120.000'),
      prix_initial: new Prisma.Decimal('150.000'),
      devise: 'TND',
      publie_le: new Date('2026-11-28T12:00:00.000Z'),
      medias: [{ id: 'media-id', mime_type: 'image/webp', ordre: 0 }],
    });
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );
    service = new StorefrontProductsService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as unknown as AuditService,
    );
    Object.defineProperty(service, 'uploadsDirectory', {
      value: uploadsDirectory,
    });
  });

  afterEach(async () => {
    await rm(uploadsDirectory, { recursive: true, force: true });
  });

  it('creates a storefront product and publishes it immediately', async () => {
    const result = await service.create(
      'owner-id',
      'store-id',
      {
        title: 'Lunettes Riviera',
        description: 'Monture neuve',
        category: 'Lunettes',
        color: 'Noir',
        includesLenses: true,
        condition: 'NEUF',
        price: 120,
        originalPrice: 150,
      },
      [{ buffer: png, mimetype: 'image/png' }],
    );

    expect(authorization.requireStorefrontProductPermission).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
    );
    const createInput = transaction.produitVitrine.create.mock.calls[0][0];
    expect(createInput.data).toMatchObject({
      magasin_id: 'store-id',
      cree_par_id: 'owner-id',
      titre: 'Lunettes Riviera',
      includes_lenses: true,
      etat: 'NEUF',
      devise: 'TND',
    });
    expect(createInput.data.publie_le).toBeInstanceOf(Date);
    expect(createInput.data.medias.create).toHaveLength(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'storefront_product.published',
        entityType: 'storefront_product',
      }),
    );
    expect(result).toMatchObject({
      id: 'product-id',
      title: 'Lunettes Riviera',
      price: '120',
      originalPrice: '150',
      includesLenses: true,
      media: [
        {
          id: 'media-id',
          url: 'stores/store-id/showcase-products/product-id/media/media-id',
        },
      ],
    });
    expect(Object.keys(result)).toEqual([
      'id',
      'storeId',
      'title',
      'description',
      'category',
      'color',
      'includesLenses',
      'condition',
      'price',
      'originalPrice',
      'currency',
      'publishedAt',
      'media',
    ]);
    expect(result).not.toHaveProperty('quantite_disponible');
    expect(result).not.toHaveProperty('prix_achat');
    expect(result).not.toHaveProperty('emplacement_id');
  });

  it('rejects an original price that is not greater than the sale price', async () => {
    await expect(
      service.create(
        'owner-id',
        'store-id',
        {
          title: 'Lunettes Riviera',
          description: 'Monture neuve',
          category: 'Lunettes',
          condition: 'NEUF',
          price: 120,
          originalPrice: 120,
        },
        [{ buffer: png, mimetype: 'image/png' }],
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.produitVitrine.create).not.toHaveBeenCalled();
  });

  it('updates a product after checking store management permission', async () => {
    prisma.produitVitrine.findFirst.mockResolvedValue({
      id: 'product-id',
      magasin_id: 'store-id',
      titre: 'Lunettes Riviera',
      description: 'Monture neuve',
      categorie: 'Lunettes',
      couleur: 'Noir',
      includes_lenses: false,
      etat: 'NEUF',
      prix: new Prisma.Decimal('120.000'),
      prix_initial: new Prisma.Decimal('150.000'),
      devise: 'TND',
      publie_le: new Date('2026-11-28T12:00:00.000Z'),
      medias: [{ id: 'media-id', mime_type: 'image/webp', ordre: 0 }],
    });

    await service.update('owner-id', 'store-id', 'product-id', {
      title: 'Riviera édition',
      price: 125,
      includesLenses: true,
    });

    expect(authorization.requireStorefrontProductPermission).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
    );
    expect(transaction.produitVitrine.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'product-id' },
        data: {
          titre: 'Riviera édition',
          includes_lenses: true,
          prix: new Prisma.Decimal(125),
        },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'storefront_product.updated' }),
    );
  });

  it('soft-deletes a product after permission is checked to preserve report history', async () => {
    prisma.produitVitrine.findFirst.mockResolvedValue({
      id: 'product-id',
      magasin_id: 'store-id',
      titre: 'Lunettes Riviera',
      description: 'Monture neuve',
      categorie: 'Lunettes',
      couleur: 'Noir',
      includes_lenses: false,
      etat: 'NEUF',
      prix: new Prisma.Decimal('120.000'),
      prix_initial: new Prisma.Decimal('150.000'),
      devise: 'TND',
      publie_le: new Date('2026-11-28T12:00:00.000Z'),
      medias: [{ id: 'media-id', mime_type: 'image/webp', ordre: 0 }],
    });

    await expect(
      service.remove('owner-id', 'store-id', 'product-id'),
    ).resolves.toEqual({ success: true });

    expect(authorization.requireStorefrontProductPermission).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
    );
    expect(transaction.produitVitrine.update).toHaveBeenCalledWith({
      where: { id: 'product-id' },
      data: { supprime_le: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'storefront_product.deleted' }),
    );
  });
});
