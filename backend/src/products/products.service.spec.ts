import { NotFoundException } from '@nestjs/common';
import {
  CibleSignalementProduit,
  TypeSignalementProduit,
} from '@prisma/client';
import Redis from 'ioredis';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductReportDto } from './dto/create-product-report.dto';
import { ProductsCacheService } from './products-cache.service';
import { ProductsService } from './products.service';

describe('ProductsService product reports', () => {
  const productId = 'c0d8cde7-82a6-4677-98e6-68ebdb387311';
  const userId = '327c0370-7081-45f1-bdb8-e88e0578f77f';
  const findProduct = jest.fn();
  const findStock = jest.fn();
  const findStorefrontProduct = jest.fn();
  const createReport = jest.fn();
  const prisma = {
    produit: { findFirst: findProduct },
    stock: { findFirst: findStock },
    produitVitrine: { findFirst: findStorefrontProduct },
    signalementProduit: { create: createReport },
  } as unknown as PrismaService;
  const redis = {
    on: jest.fn(),
    disconnect: jest.fn(),
  };
  const cache = new ProductsCacheService(redis as unknown as Redis);
  const service = new ProductsService(prisma, cache);

  beforeEach(() => {
    findProduct.mockReset();
    findStock.mockReset();
    findStorefrontProduct.mockReset();
    createReport.mockReset();
  });

  it('stores the authenticated user’s report and trims custom details', async () => {
    findProduct.mockResolvedValue({ id: productId });
    const report = {
      id: 'report-id',
      type: TypeSignalementProduit.OTHER,
      cree_le: new Date('2026-12-14T18:00:00.000Z'),
    };
    createReport.mockResolvedValue(report);
    const input: CreateProductReportDto = {
      target: CibleSignalementProduit.CATALOG,
      type: TypeSignalementProduit.OTHER,
      details: '  Description personnalisée  ',
    };

    await expect(
      service.reportProduct(productId, userId, input),
    ).resolves.toEqual(report);
    expect(findProduct).toHaveBeenCalledWith({
      where: {
        id: productId,
        statut: 'ACTIVE',
        supprime_le: null,
      },
      select: { id: true },
    });
    expect(createReport).toHaveBeenCalledWith({
      data: {
        produit_id: productId,
        stock_id: null,
        produit_vitrine_id: null,
        cible: CibleSignalementProduit.CATALOG,
        utilisateur_id: userId,
        type: TypeSignalementProduit.OTHER,
        details: 'Description personnalisée',
      },
      select: { id: true, type: true, cree_le: true },
    });
  });

  it('stores a report against a published stock item', async () => {
    findStock.mockResolvedValue({ id: productId });
    createReport.mockResolvedValue({ id: 'report-id' });

    await service.reportProduct(productId, userId, {
      target: CibleSignalementProduit.STOCK,
      type: TypeSignalementProduit.SPAM,
    });

    expect(createReport).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cible: CibleSignalementProduit.STOCK,
          produit_id: null,
          stock_id: productId,
          produit_vitrine_id: null,
        }),
      }),
    );
  });

  it('resolves a public listing variant when reporting its linked stock', async () => {
    findStock.mockResolvedValue({ id: 'private-stock-id' });
    createReport.mockResolvedValue({ id: 'report-id' });

    await service.reportProduct(productId, userId, {
      target: CibleSignalementProduit.STOCK,
      type: TypeSignalementProduit.SPAM,
    });

    expect(findStock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { id: productId },
            { storeListingVariantId: productId },
          ],
        }),
      }),
    );
    expect(createReport).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stock_id: 'private-stock-id' }),
      }),
    );
  });

  it('stores a report against a published storefront product', async () => {
    findStorefrontProduct.mockResolvedValue({ id: productId });
    createReport.mockResolvedValue({ id: 'report-id' });

    await service.reportProduct(productId, userId, {
      target: CibleSignalementProduit.STOREFRONT,
      type: TypeSignalementProduit.SPAM,
    });

    expect(createReport).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cible: CibleSignalementProduit.STOREFRONT,
          produit_id: null,
          stock_id: null,
          produit_vitrine_id: productId,
        }),
      }),
    );
  });

  it('rejects reports for products that are not active', async () => {
    findProduct.mockResolvedValue(null);

    await expect(
      service.reportProduct(productId, userId, {
        target: CibleSignalementProduit.CATALOG,
        type: TypeSignalementProduit.SPAM,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(createReport).not.toHaveBeenCalled();
  });

  it('returns only the current user’s reports and the public admin response', async () => {
    const report = {
      id: 'report-id',
      cible: CibleSignalementProduit.CATALOG,
      type: TypeSignalementProduit.SPAM,
      details: 'Détails du signalement',
      statut: 'RESOLVED',
      reponse_publique: 'Votre signalement a été traité.',
      cree_le: new Date('2026-12-14T18:00:00.000Z'),
      modere_le: new Date('2026-12-14T18:30:00.000Z'),
      produit: { nom: 'Monture Lunetty' },
      stock: null,
      produit_vitrine: null,
    };
    const findMany = jest.fn().mockResolvedValue([report]);
    const count = jest.fn().mockResolvedValue(1);
    const transaction = jest
      .fn()
      .mockResolvedValue([[report], 1]);
    const ownReportsService = new ProductsService(
      {
        signalementProduit: { findMany, count },
        $transaction: transaction,
      } as unknown as PrismaService,
      cache,
    );

    await expect(
      ownReportsService.myReports(userId, new PaginationDto()),
    ).resolves.toEqual({
      data: [
        {
          id: 'report-id',
          targetKind: CibleSignalementProduit.CATALOG,
          type: TypeSignalementProduit.SPAM,
          details: 'Détails du signalement',
          status: 'RESOLVED',
          response: 'Votre signalement a été traité.',
          createdAt: report.cree_le,
          moderatedAt: report.modere_le,
          productTitle: 'Monture Lunetty',
          storeName: null,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { utilisateur_id: userId } }),
    );
  });
});
