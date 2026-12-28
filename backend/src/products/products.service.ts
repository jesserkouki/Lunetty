import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CibleSignalementProduit,
  Prisma,
  StatutMagasin,
  StatutProduit,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PaginationDto,
  paginated,
} from '../common/dto/pagination.dto';
import { CreateProductReportDto } from './dto/create-product-report.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateProductVariantDto } from './dto/create-product-variant.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsCacheService } from './products-cache.service';
import {
  productListSelect,
  productSelect,
  toProductCard,
} from './product-card';

const variantSelect = {
  id: true,
  produit_id: true,
  variantName: true,
  reference_globale: true,
  code_barres: true,
  couleur: true,
  taille: true,
  materiau: true,
  url_image: true,
  attributs: true,
  est_actif: true,
} satisfies Prisma.VarianteProduitSelect;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: ProductsCacheService,
  ) {}

  async list(query: QueryProductsDto) {
    return this.cache.getList(
      {
        page: query.page,
        limit: query.limit,
        q: query.q ?? '',
        type: query.type ?? '',
      },
      async () => {
        const where: Prisma.ProduitWhereInput = {
          statut: StatutProduit.ACTIVE,
          supprime_le: null,
          ...(query.type ? { type: query.type } : {}),
          ...(query.q
            ? {
                OR: [
                  { nom: { contains: query.q, mode: 'insensitive' } },
                  { marque: { contains: query.q, mode: 'insensitive' } },
                  { categorie: { contains: query.q, mode: 'insensitive' } },
                ],
              }
            : {}),
        };
        const [data, total] = await this.prisma.$transaction([
          this.prisma.produit.findMany({
            where,
            select: productListSelect,
            orderBy: { cree_le: 'desc' },
            skip: query.skip,
            take: query.limit,
          }),
          this.prisma.produit.count({ where }),
        ]);
        return paginated(
          data.map((product) => ({ ...product, ...toProductCard(product) })),
          total,
          query.page,
          query.limit,
        );
      },
    );
  }

  async findPublicByIds(ids: string[]) {
    const products = await this.prisma.produit.findMany({
      where: {
        id: { in: [...new Set(ids)] },
        statut: StatutProduit.ACTIVE,
        supprime_le: null,
      },
      select: productListSelect,
    });
    const productsById = new Map(
      products.map((product) => [
        product.id,
        { ...product, ...toProductCard(product) },
      ]),
    );
    return [...new Set(ids)].flatMap((id) => {
      const product = productsById.get(id);
      return product ? [product] : [];
    });
  }

  async findPublic(id: string) {
    return this.cache.getItem(id, async () => {
      const product = await this.prisma.produit.findFirst({
        where: { id, statut: StatutProduit.ACTIVE, supprime_le: null },
        select: {
          ...productSelect,
          variantes: {
            where: { est_actif: true },
            select: {
              ...variantSelect,
              caracteristiques_monture: true,
              caracteristiques_verre: true,
              caracteristiques_lentille: true,
            },
          },
        },
      });
      if (!product) {
        throw new NotFoundException('Produit introuvable.');
      }
      return product;
    });
  }

  async reportProduct(
    productId: string,
    userId: string,
    input: CreateProductReportDto,
  ) {
    let reportTarget:
      | { produit_id: string; stock_id: null; produit_vitrine_id: null }
      | { produit_id: null; stock_id: string; produit_vitrine_id: null }
      | { produit_id: null; stock_id: null; produit_vitrine_id: string };
    if (input.target === CibleSignalementProduit.CATALOG) {
      const product = await this.prisma.produit.findFirst({
        where: {
          id: productId,
          statut: StatutProduit.ACTIVE,
          supprime_le: null,
        },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('Produit introuvable.');
      reportTarget = {
        produit_id: product.id,
        stock_id: null,
        produit_vitrine_id: null,
      };
    } else if (input.target === CibleSignalementProduit.STOCK) {
      const stock = await this.prisma.stock.findFirst({
        where: {
          OR: [
            { id: productId },
            { storeListingVariantId: productId },
          ],
          est_publie: true,
          location: {
            est_actif: true,
            magasin: {
              is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
            },
          },
        },
        select: { id: true },
      });
      if (!stock) throw new NotFoundException('Produit introuvable.');
      reportTarget = {
        produit_id: null,
        stock_id: stock.id,
        produit_vitrine_id: null,
      };
    } else {
      const storefrontProduct = await this.prisma.produitVitrine.findFirst({
        where: {
          id: productId,
          supprime_le: null,
          magasin: {
            is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
          },
        },
        select: { id: true },
      });
      if (!storefrontProduct) {
        throw new NotFoundException('Produit introuvable.');
      }
      reportTarget = {
        produit_id: null,
        stock_id: null,
        produit_vitrine_id: storefrontProduct.id,
      };
    }

    return this.prisma.signalementProduit.create({
      data: {
        ...reportTarget,
        cible: input.target,
        utilisateur_id: userId,
        type: input.type,
        details:
          input.type === 'OTHER' ? input.details?.trim() || null : null,
      },
      select: {
        id: true,
        type: true,
        cree_le: true,
      },
    });
  }

  async myReports(userId: string, pagination: PaginationDto) {
    const where: Prisma.SignalementProduitWhereInput = {
      utilisateur_id: userId,
    };
    const [reports, total] = await this.prisma.$transaction([
      this.prisma.signalementProduit.findMany({
        where,
        select: {
          id: true,
          cible: true,
          type: true,
          details: true,
          statut: true,
          reponse_publique: true,
          cree_le: true,
          modere_le: true,
          produit: { select: { nom: true } },
          stock: {
            select: {
              marque_reference: true,
              location: {
                select: { magasin: { select: { nom: true } } },
              },
            },
          },
          produit_vitrine: {
            select: {
              titre: true,
              magasin: { select: { nom: true } },
            },
          },
        },
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.signalementProduit.count({ where }),
    ]);

    return paginated(
      reports.map((report) => ({
        id: report.id,
        targetKind: report.cible,
        type: report.type,
        details: report.details,
        status: report.statut,
        response: report.reponse_publique,
        createdAt: report.cree_le,
        moderatedAt: report.modere_le,
        productTitle:
          report.produit?.nom ??
          report.stock?.marque_reference ??
          report.produit_vitrine?.titre ??
          'Produit signalé',
        storeName:
          report.stock?.location.magasin.nom ??
          report.produit_vitrine?.magasin.nom ??
          null,
      })),
      total,
      pagination.page,
      pagination.limit,
    );
  }

  async create(input: CreateProductDto) {
    try {
      const product = await this.prisma.produit.create({
        data: input,
        select: productSelect,
      });
      await this.cache.invalidateProduct(product.id);
      return product;
    } catch (error) {
      if (isUniqueConflict(error)) {
        throw new ConflictException('Cet identifiant d’URL de produit est déjà utilisé.');
      }
      throw error;
    }
  }

  async update(id: string, input: UpdateProductDto) {
    try {
      const product = await this.prisma.produit.update({
        where: { id, supprime_le: null },
        data: input,
        select: productSelect,
      });
      await this.cache.invalidateProduct(id);
      return product;
    } catch (error) {
      if (isNotFound(error)) {
        throw new NotFoundException('Produit introuvable.');
      }
      if (isUniqueConflict(error)) {
        throw new ConflictException('Cet identifiant d’URL de produit est déjà utilisé.');
      }
      throw error;
    }
  }

  async archive(id: string) {
    try {
      await this.prisma.produit.update({
        where: { id, supprime_le: null },
        data: { statut: StatutProduit.ARCHIVE, supprime_le: new Date() },
      });
      await this.cache.invalidateProduct(id);
    } catch (error) {
      if (isNotFound(error)) {
        throw new NotFoundException('Produit introuvable.');
      }
      throw error;
    }
    return { success: true };
  }

  async listVariants(productId: string) {
    await this.findPublic(productId);
    return this.prisma.varianteProduit.findMany({
      where: { produit_id: productId, est_actif: true },
      select: {
        ...variantSelect,
        caracteristiques_monture: true,
        caracteristiques_verre: true,
        caracteristiques_lentille: true,
      },
      orderBy: { id: 'asc' },
    });
  }

  async createVariant(productId: string, input: CreateProductVariantDto) {
    const product = await this.prisma.produit.findFirst({
      where: { id: productId, supprime_le: null },
      select: { id: true },
    });
    if (!product) {
      throw new NotFoundException('Produit introuvable.');
    }
    try {
      const variant = await this.prisma.varianteProduit.create({
        data: {
          produit_id: productId,
          variantName: input.variantName,
          reference_globale: input.reference_globale,
          code_barres: input.code_barres,
          couleur: input.couleur,
          taille: input.taille,
          materiau: input.materiau,
          url_image: input.url_image,
          attributs: input.attributs,
        },
        select: variantSelect,
      });
      await this.cache.invalidateProduct(productId);
      return variant;
    } catch (error) {
      if (isUniqueConflict(error)) {
        throw new ConflictException(
          'Cette référence ou ce code-barres de variante est déjà utilisé.',
        );
      }
      throw error;
    }
  }
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
}
