import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConceptionVerreStock,
  FrameImageReviewStatus,
  Prisma,
  StatutMagasin,
  TraitementVerreStock,
  TypeMouvementStock,
  TypeArticleStock,
  TypeProduit,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { StorePermissionCode } from '../common/guards/store-permissions';
import { PaginationDto, paginated } from '../common/dto/pagination.dto';
import { CreateStockDto } from './dto/create-stock.dto';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { UpdateStockDto } from './dto/update-stock.dto';
import { StockService } from './stock.service';

const stockIdentitySelect = {
  storeListingVariantId: true,
  catalogueProductId: true,
  catalogueVariantId: true,
  catalogueImageId: true,
  frameImageUploadId: true,
  type_article: true,
  conception_verre: true,
  traitement_verre: true,
  puissance_droite: true,
  puissance_gauche: true,
  marque_reference: true,
  age_monture: true,
  public_cible: true,
  taille_monture: true,
} satisfies Prisma.StockSelect;

const stockSelect = {
  id: true,
  storeListingVariantId: true,
  catalogueProductId: true,
  catalogueVariantId: true,
  catalogueImage: {
    select: {
      id: true,
      imageUrl: true,
      imageSource: true,
      sourceUrl: true,
      licenseInformation: true,
      isVerified: true,
      product: { select: { brand: true, reference: true, model: true } },
      variant: { select: { colorCode: true, colorName: true } },
    },
  },
  frameImageUpload: {
    select: {
      id: true,
      imageUrl: true,
      brand: true,
      reference: true,
      model: true,
      color: true,
      visibility: true,
      reviewStatus: true,
    },
  },
  emplacement_id: true,
  age_monture: true,
  type_article: true,
  frameImageUploadId: true,
  catalogueImageId: true,
  catalogueProduct: {
    select: { id: true, brand: true, reference: true, model: true },
  },
  catalogueVariant: {
    select: { id: true, colorCode: true, colorName: true, ean: true },
  },
  conception_verre: true,
  traitement_verre: true,
  puissance_droite: true,
  puissance_gauche: true,
  marque_reference: true,
  public_cible: true,
  taille_monture: true,
  quantite_disponible: true,
  quantite_reservee: true,
  seuil_reapprovisionnement: true,
  prix_vente: true,
  prix_achat: true,
  est_publie: true,
  modifie_le: true,
} satisfies Prisma.StockSelect;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
    private readonly stockService: StockService,
  ) {}

  async list(
    userId: string,
    storeId: string,
    query: InventoryQueryDto,
  ) {
    await this.authorize(userId, storeId, 'inventory.view');
    const store = await this.prisma.magasin.findFirst({
      where: { id: storeId, supprime_le: null },
      select: { devise: true },
    });
    if (!store) throw new NotFoundException('Boutique introuvable.');
    const where: Prisma.StockWhereInput = {
      location: { magasin_id: storeId },
      ...(query.locationId ? { emplacement_id: query.locationId } : {}),
      ...(query.type_article ? { type_article: query.type_article } : {}),
    };
    const and: Prisma.StockWhereInput[] = [];
    if (query.marque?.trim()) {
      const brand = query.marque.trim();
      and.push({
        OR: [
          { marque_reference: { contains: brand, mode: 'insensitive' } },
          {
            catalogueProduct: {
              is: { brand: { contains: brand, mode: 'insensitive' } },
            },
          },
        ],
      });
    }
    if (query.recherche?.trim()) {
      const search = query.recherche.trim();
      and.push({
        OR: [
          { marque_reference: { contains: search, mode: 'insensitive' } },
          {
            catalogueProduct: {
              is: {
                OR: [
                  { brand: { contains: search, mode: 'insensitive' } },
                  { reference: { contains: search, mode: 'insensitive' } },
                  { model: { contains: search, mode: 'insensitive' } },
                ],
              },
            },
          },
          {
            catalogueVariant: {
              is: { ean: { contains: search, mode: 'insensitive' } },
            },
          },
          {
            variante_annonce: {
              is: {
                OR: [
                  { reference_magasin: { contains: search, mode: 'insensitive' } },
                  { code_barres_magasin: { contains: search, mode: 'insensitive' } },
                  {
                    variante: {
                      is: {
                        OR: [
                          { code_barres: { contains: search, mode: 'insensitive' } },
                          { reference_globale: { contains: search, mode: 'insensitive' } },
                        ],
                      },
                    },
                  },
                ],
              },
            },
          },
        ],
      });
    }
    if (query.etat) {
      const statusPredicate =
        query.etat === 'RUPTURE'
          ? Prisma.sql`(s."quantity_on_hand" - s."quantity_reserved") <= 0`
          : query.etat === 'STOCK_BAS'
            ? Prisma.sql`(s."quantity_on_hand" - s."quantity_reserved") > 0
                AND (s."quantity_on_hand" - s."quantity_reserved") <= s."reorder_level"`
            : Prisma.sql`(s."quantity_on_hand" - s."quantity_reserved") > s."reorder_level"`;
      const matching = await this.prisma.$queryRaw<{ id: string }[]>(
        Prisma.sql`
          SELECT s."id"
          FROM "stocks" s
          JOIN "emplacements_stock" l ON l."id" = s."location_id"
          WHERE l."magasin_id" = ${storeId} AND ${statusPredicate}
        `,
      );
      and.push({ id: { in: matching.map(({ id }) => id) } });
    }
    if (and.length > 0) where.AND = and;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stock.findMany({
        where,
        select: {
          ...stockSelect,
          variante_annonce: {
            select: {
              id: true,
              reference_magasin: true,
              prix: true,
              annonce: {
                select: {
                  id: true,
                  titre_personnalise: true,
                  produit: { select: { id: true, nom: true } },
                },
              },
              variante: {
                select: {
                  id: true,
                  variantName: true,
                  code_barres: true,
                  couleur: true,
                  taille: true,
                },
              },
            },
          },
          location: {
            select: {
              id: true,
              nom: true,
              type: true,
              type_personnalise: { select: { id: true, nom: true } },
            },
          },
        },
        orderBy: { modifie_le: 'desc' },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.stock.count({ where }),
    ]);
    return {
      ...paginated(
        data.map((stock) => ({
          ...stock,
          disponible_reel:
            stock.quantite_disponible - stock.quantite_reservee,
          marge_unitaire:
            stock.prix_vente !== null && stock.prix_achat !== null
              ? stock.prix_vente.sub(stock.prix_achat).toString()
              : null,
        })),
        total,
        query.page,
        query.limit,
      ),
      currency: store.devise,
    };
  }

  async listPublishedFrames(storeId: string, pagination: PaginationDto) {
    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        statut: StatutMagasin.ACTIVE,
        supprime_le: null,
      },
      select: { devise: true },
    });
    if (!store) throw new NotFoundException('Boutique introuvable.');

    const where: Prisma.StockWhereInput = {
      type_article: TypeArticleStock.MONTURE,
      est_publie: true,
      prix_vente: { gt: new Prisma.Decimal(0) },
      quantite_disponible: { gt: 0 },
      location: {
        magasin_id: storeId,
        magasin: { is: { statut: StatutMagasin.ACTIVE, supprime_le: null } },
      },
      AND: [
        {
          OR: [
            { catalogueProductId: null },
            { catalogueProduct: { is: { isActive: true } } },
          ],
        },
        {
          OR: [
            { catalogueVariantId: null },
            {
              catalogueVariant: {
                is: { isActive: true, deletedAt: null },
              },
            },
          ],
        },
      ],
    };
    const stocks = await this.prisma.stock.findMany({
        where,
        select: {
          id: true,
          marque_reference: true,
          prix_vente: true,
          quantite_disponible: true,
          quantite_reservee: true,
          cree_le: true,
          catalogueProduct: {
            select: { brand: true, reference: true, model: true },
          },
          catalogueVariant: { select: { colorName: true } },
          catalogueImage: {
            select: {
              imageUrl: true,
              isVerified: true,
              product: { select: { isActive: true } },
            },
          },
        },
        orderBy: { cree_le: 'desc' },
      });

    const availableStocks = stocks.filter(
      (stock) =>
        stock.prix_vente !== null &&
        stock.prix_vente.gt(0) &&
        stock.quantite_disponible > stock.quantite_reservee,
    );
    const data = availableStocks
      .slice(pagination.skip, pagination.skip + pagination.limit)
      .map((stock) => {
      const product = stock.catalogueProduct;
      const brand = product?.brand ?? '';
      const reference = product?.reference ?? stock.marque_reference ?? '';
      const fallbackName =
        [brand, reference].filter(Boolean).join(' ') ||
        stock.marque_reference ||
        'Monture';
      const name = product?.model || fallbackName;
      const image =
        stock.catalogueImage?.isVerified &&
        stock.catalogueImage.product.isActive
          ? stock.catalogueImage.imageUrl
          : null;
      return {
        id: stock.id,
        name,
        brand,
        reference,
        color: stock.catalogueVariant?.colorName ?? null,
        price: stock.prix_vente!.toString(),
        currency: store.devise,
        imageUrl: image,
        available: true,
        createdAt: stock.cree_le.toISOString(),
      };
    });

    return paginated(
      data,
      availableStocks.length,
      pagination.page,
      pagination.limit,
    );
  }

  async authorizeReferenceScan(userId: string, storeId: string) {
    await this.authorize(userId, storeId, 'inventory.create');
  }

  async create(userId: string, storeId: string, input: CreateStockDto) {
    await this.authorize(userId, storeId, 'inventory.create');
    validateStockItem(input);
    if (
      input.type_article !== TypeArticleStock.MONTURE &&
      (input.catalogueProductId ||
        input.catalogueVariantId ||
        input.catalogueImageId ||
        input.frameImageUploadId)
    ) {
      throw new BadRequestException(
        'La sélection d’images du catalogue est réservée aux montures.',
      );
    }

    if (input.creationRequestId) {
      const existing = await this.findCreatedRequest(
        storeId,
        input.creationRequestId,
      );
      if (existing) return existing;
    }

    const hasCatalogueSelection = Boolean(
      input.catalogueProductId ||
        input.catalogueVariantId ||
        input.catalogueImageId,
    );
    if (hasCatalogueSelection && input.frameImageUploadId) {
      throw new BadRequestException(
        'Sélectionnez une image du catalogue ou une image de monture téléversée.',
      );
    }
    if (
      hasCatalogueSelection &&
      (!input.catalogueProductId || !input.catalogueImageId)
    ) {
      throw new BadRequestException(
        'Un produit du catalogue et une image vérifiée sont obligatoires pour sélectionner une image.',
      );
    }

    const [listingVariant, location, catalogueProduct, catalogueVariant] =
      await Promise.all([
        input.storeListingVariantId
          ? this.prisma.varianteAnnonceMagasin.findFirst({
              where: {
                id: input.storeListingVariantId,
                annonce: { magasin_id: storeId, supprime_le: null },
              },
              select: { id: true },
            })
          : Promise.resolve(null),
        this.prisma.emplacementMagasin.findFirst({
          where: {
            id: input.emplacement_id,
            magasin_id: storeId,
            est_actif: true,
          },
          select: { id: true },
        }),
        input.catalogueProductId
          ? this.prisma.catalogueProduct.findFirst({
              where: {
                id: input.catalogueProductId,
                isActive: true,
                productType: TypeProduit.MONTURE,
              },
              select: { id: true },
            })
          : Promise.resolve(null),
        input.catalogueVariantId
          ? this.prisma.catalogueProductVariant.findFirst({
              where: {
                id: input.catalogueVariantId,
                isActive: true,
                deletedAt: null,
                product: {
                  is: {
                    isActive: true,
                    productType: TypeProduit.MONTURE,
                  },
                },
              },
              select: { id: true, catalogueProductId: true },
            })
          : Promise.resolve(null),
      ]);
    if ((input.storeListingVariantId && !listingVariant) || !location) {
      throw new BadRequestException(
        'Le produit et l’emplacement actif doivent appartenir à cette boutique.',
      );
    }
    if (input.catalogueProductId && !catalogueProduct) {
      throw new BadRequestException('Le produit du catalogue est indisponible.');
    }
    if (input.catalogueVariantId && !catalogueVariant) {
      throw new BadRequestException('La variante du catalogue est indisponible.');
    }
    if (
      catalogueVariant &&
      input.catalogueProductId &&
      catalogueVariant.catalogueProductId !== input.catalogueProductId
    ) {
      throw new BadRequestException(
        'La variante n’appartient pas au produit du catalogue.',
      );
    }
    const resolvedCatalogueProductId =
      input.catalogueProductId ?? catalogueVariant?.catalogueProductId ?? null;
    if (hasCatalogueSelection) {
      const image = await this.prisma.catalogueProductImage.findFirst({
        where: {
          id: input.catalogueImageId,
          catalogueProductId: resolvedCatalogueProductId!,
          isVerified: true,
          OR: input.catalogueVariantId
            ? [
                { variantId: null },
                { variantId: input.catalogueVariantId },
              ]
            : [{ variantId: null }],
          product: {
            is: {
              isActive: true,
              productType: TypeProduit.MONTURE,
            },
          },
        },
        select: { id: true },
      });
      if (!image) {
        throw new BadRequestException(
          'L’image du catalogue sélectionnée est indisponible ou ne correspond pas à la variante choisie.',
        );
      }
    }
    if (input.frameImageUploadId) {
      const frameImage = await this.prisma.frameImageUpload.findFirst({
        where: {
          id: input.frameImageUploadId,
          storeId,
          reviewStatus: { not: FrameImageReviewStatus.REJECTED },
        },
        select: { id: true },
      });
      if (!frameImage) {
        throw new BadRequestException(
          'L’image de monture téléversée n’est pas disponible pour cette boutique.',
        );
      }
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const stock = await tx.stock.create({
          data: {
            ...(input.creationRequestId
              ? { creationRequestId: input.creationRequestId }
              : {}),
            ...(input.storeListingVariantId
              ? { storeListingVariantId: input.storeListingVariantId }
              : {}),
            ...(resolvedCatalogueProductId
              ? { catalogueProductId: resolvedCatalogueProductId }
              : {}),
            ...(input.catalogueVariantId
              ? { catalogueVariantId: input.catalogueVariantId }
              : {}),
            ...(input.frameImageUploadId
              ? { frameImageUploadId: input.frameImageUploadId }
              : {}),
            ...(input.catalogueImageId
              ? { catalogueImageId: input.catalogueImageId }
              : {}),
            emplacement_id: input.emplacement_id,
            type_article: input.type_article,
            ...(input.conception_verre
              ? { conception_verre: input.conception_verre }
              : {}),
            ...(input.traitement_verre
              ? { traitement_verre: input.traitement_verre }
              : {}),
            ...(input.puissance_droite !== undefined
              ? { puissance_droite: input.puissance_droite }
              : {}),
            ...(input.puissance_gauche !== undefined
              ? { puissance_gauche: input.puissance_gauche }
              : {}),
            ...(input.marque_reference
              ? { marque_reference: input.marque_reference.trim() }
              : {}),
            ...(input.age_monture ? { age_monture: input.age_monture } : {}),
            ...(input.public_cible ? { public_cible: input.public_cible } : {}),
            ...(input.taille_monture
              ? { taille_monture: input.taille_monture.trim() }
              : {}),
            seuil_reapprovisionnement: input.seuil_reapprovisionnement,
            prix_vente: new Prisma.Decimal(input.prix_vente),
            ...(input.prix_achat !== undefined
              ? { prix_achat: new Prisma.Decimal(input.prix_achat) }
              : {}),
          },
          select: stockSelect,
        });
        if (input.quantite_disponible > 0) {
          await this.stockService.recevoirDansTransaction(tx, {
            userId,
            storeId,
            stockId: stock.id,
            quantity: input.quantite_disponible,
            unitCost: input.prix_achat,
            note: 'Stock initial',
          });
        }
        const createdStock = await tx.stock.findFirst({
          where: {
            id: stock.id,
            location: { magasin_id: storeId },
          },
          select: stockSelect,
        });
        if (!createdStock) {
          throw new NotFoundException('Le stock créé est introuvable dans cette boutique.');
        }
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'inventory.stock_created',
          entityType: 'stock',
          entityId: stock.id,
          description: 'Enregistrement de stock créé',
          before: { quantityOnHand: 0, quantityReserved: 0 },
          after: {
            quantityOnHand: createdStock.quantite_disponible,
            quantityReserved: createdStock.quantite_reservee,
            reorderThreshold: createdStock.seuil_reapprovisionnement,
            sellingPrice: createdStock.prix_vente?.toString(),
            purchasePrice: createdStock.prix_achat?.toString() ?? null,
            published: createdStock.est_publie,
          },
        });
        return createdStock;
      });
    } catch (error) {
      if (input.creationRequestId && isUniqueConflict(error)) {
        const existing = await this.findCreatedRequest(
          storeId,
          input.creationRequestId,
        );
        if (existing) return existing;
        throw new ConflictException(
          'Cette demande de création de stock a déjà été utilisée par une autre boutique.',
        );
      }
      if (isUniqueConflict(error) && input.storeListingVariantId) {
        throw new ConflictException(
          'Un stock existe déjà pour ce produit et cet emplacement.',
        );
      }
      throw error;
    }
  }

  async find(userId: string, storeId: string, stockId: string) {
    await this.authorize(userId, storeId, 'inventory.view');
    const stock = await this.prisma.stock.findFirst({
      where: { id: stockId, location: { magasin_id: storeId } },
      select: {
        ...stockSelect,
        variante_annonce: {
          select: {
            id: true,
            reference_magasin: true,
            prix: true,
            annonce: {
              select: {
                id: true,
                titre_personnalise: true,
                produit: { select: { id: true, nom: true } },
              },
            },
            variante: {
              select: {
                id: true,
                variantName: true,
                code_barres: true,
                couleur: true,
                taille: true,
              },
            },
          },
        },
        location: {
          select: {
            id: true,
            nom: true,
            type: true,
            type_personnalise: { select: { id: true, nom: true } },
          },
        },
      },
    });
    if (!stock) {
      throw new NotFoundException('Enregistrement de stock introuvable.');
    }
    return stock;
  }

  async update(
    userId: string,
    storeId: string,
    stockId: string,
    input: UpdateStockDto,
  ) {
    await this.authorize(userId, storeId, 'inventory.update');
    const current = await this.prisma.stock.findFirst({
      where: { id: stockId, location: { magasin_id: storeId } },
      select: {
        id: true,
        type_article: true,
        seuil_reapprovisionnement: true,
        prix_vente: true,
        est_publie: true,
        quantite_disponible: true,
        quantite_reservee: true,
        catalogueProductId: true,
        catalogueVariantId: true,
        catalogueImageId: true,
        frameImageUploadId: true,
      },
    });
    if (!current) throw new NotFoundException('Enregistrement de stock introuvable.');
    if (Object.keys(input).length === 0) {
      throw new BadRequestException('Au moins un champ du stock doit être renseigné.');
    }
    if (
      input.prix_vente !== undefined &&
      !isValidSellingPrice(input.prix_vente)
    ) {
      throw new BadRequestException(
        'Le prix de vente doit être positif et comporter au maximum trois décimales.',
      );
    }
    if (input.est_publie === true) {
      if (current.type_article !== TypeArticleStock.MONTURE) {
        throw new BadRequestException(
          'Seuls les stocks de montures peuvent être publiés dans la boutique publique.',
        );
      }
      const price =
        input.prix_vente !== undefined
          ? new Prisma.Decimal(input.prix_vente)
          : current.prix_vente;
      if (
        price === null ||
        price === undefined ||
        !price.gt(0) ||
        price.gt('999999999.999')
      ) {
        throw new BadRequestException(
          'Définissez un prix de vente valide avant de publier cette monture.',
        );
      }
    }

    if (input.catalogueProductId === null && input.catalogueVariantId === undefined) {
      throw new BadRequestException(
        'Supprimez la variante du catalogue avant de supprimer le produit associé.',
      );
    }
    let resolvedCatalogueProductId =
      input.catalogueProductId === undefined
        ? current.catalogueProductId
        : input.catalogueProductId;
    let resolvedCatalogueVariantId =
      input.catalogueVariantId === undefined
        ? current.catalogueVariantId
        : input.catalogueVariantId;
    if (resolvedCatalogueVariantId) {
      const variant = await this.prisma.catalogueProductVariant.findFirst({
        where: {
          id: resolvedCatalogueVariantId,
          isActive: true,
          deletedAt: null,
          product: {
            is: {
              isActive: true,
              productType: TypeProduit.MONTURE,
            },
          },
        },
        select: { id: true, catalogueProductId: true },
      });
      if (!variant) {
        throw new BadRequestException('La variante du catalogue est indisponible.');
      }
      if (
        resolvedCatalogueProductId !== null &&
        resolvedCatalogueProductId !== variant.catalogueProductId
      ) {
        throw new BadRequestException(
          'La variante n’appartient pas au produit du catalogue.',
        );
      }
      resolvedCatalogueProductId =
        resolvedCatalogueProductId ?? variant.catalogueProductId;
    }
    if (resolvedCatalogueProductId) {
      const product = await this.prisma.catalogueProduct.findFirst({
        where: {
          id: resolvedCatalogueProductId,
          isActive: true,
          productType: TypeProduit.MONTURE,
        },
        select: { id: true },
      });
      if (!product) {
        throw new BadRequestException('Le produit du catalogue est indisponible.');
      }
    }

    let resolvedCatalogueImageId =
      input.catalogueImageId === undefined
        ? current.catalogueImageId
        : input.catalogueImageId;
    let resolvedFrameImageUploadId =
      input.frameImageUploadId === undefined
        ? current.frameImageUploadId
        : input.frameImageUploadId;
    if (input.catalogueImageId) resolvedFrameImageUploadId = null;
    if (input.frameImageUploadId) resolvedCatalogueImageId = null;
    if (
      resolvedCatalogueImageId &&
      resolvedFrameImageUploadId
    ) {
      throw new BadRequestException(
        'Sélectionnez une image du catalogue ou une image de monture téléversée.',
      );
    }

    const imageChanged =
      input.catalogueImageId !== undefined ||
      input.frameImageUploadId !== undefined;
    if (
      current.type_article !== TypeArticleStock.MONTURE &&
      (resolvedCatalogueImageId || resolvedFrameImageUploadId)
    ) {
      throw new BadRequestException(
        'La sélection d’images du catalogue est réservée aux montures.',
      );
    }
    if (
      resolvedCatalogueImageId &&
      (imageChanged ||
        input.catalogueProductId !== undefined ||
        input.catalogueVariantId !== undefined)
    ) {
      if (!resolvedCatalogueProductId) {
        throw new BadRequestException(
          'Un produit du catalogue est obligatoire pour utiliser une image du catalogue.',
        );
      }
      const image = await this.prisma.catalogueProductImage.findFirst({
        where: {
          id: resolvedCatalogueImageId,
          catalogueProductId: resolvedCatalogueProductId,
          isVerified: true,
          OR: resolvedCatalogueVariantId
            ? [{ variantId: null }, { variantId: resolvedCatalogueVariantId }]
            : [{ variantId: null }],
          product: {
            is: {
              isActive: true,
              productType: TypeProduit.MONTURE,
            },
          },
        },
        select: { id: true },
      });
      if (!image) {
        throw new BadRequestException(
          'L’image du catalogue sélectionnée est indisponible ou ne correspond pas à la variante choisie.',
        );
      }
    }
    if (resolvedFrameImageUploadId && imageChanged) {
      const image = await this.prisma.frameImageUpload.findFirst({
        where: {
          id: resolvedFrameImageUploadId,
          storeId,
          reviewStatus: { not: FrameImageReviewStatus.REJECTED },
        },
        select: { id: true },
      });
      if (!image) {
        throw new BadRequestException(
          'L’image de monture téléversée n’est pas disponible pour cette boutique.',
        );
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.stock.updateMany({
        where: {
          id: stockId,
          location: { magasin_id: storeId },
          type_article: current.type_article,
          seuil_reapprovisionnement: current.seuil_reapprovisionnement,
          prix_vente: current.prix_vente,
          est_publie: current.est_publie,
          catalogueProductId: current.catalogueProductId,
          catalogueVariantId: current.catalogueVariantId,
          catalogueImageId: current.catalogueImageId,
          frameImageUploadId: current.frameImageUploadId,
        },
        data: {
          ...(input.seuil_reapprovisionnement !== undefined
            ? { seuil_reapprovisionnement: input.seuil_reapprovisionnement }
            : {}),
          ...(input.prix_vente !== undefined
            ? { prix_vente: new Prisma.Decimal(input.prix_vente) }
            : {}),
          ...(input.est_publie !== undefined
            ? { est_publie: input.est_publie }
            : {}),
          ...(input.catalogueProductId !== undefined ||
          input.catalogueVariantId !== undefined
            ? {
                catalogueProductId: resolvedCatalogueProductId,
                catalogueVariantId: resolvedCatalogueVariantId,
              }
            : {}),
          ...(imageChanged
            ? {
                catalogueImageId: resolvedCatalogueImageId,
                frameImageUploadId: resolvedFrameImageUploadId,
              }
            : {}),
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'Le stock a été modifié entre-temps. Rechargez la page et réessayez.',
        );
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: imageChanged
          ? 'inventory.stock_image_updated'
          : input.prix_vente !== undefined
            ? 'inventory.stock_price_updated'
            : input.est_publie !== undefined
              ? 'inventory.stock_publication_updated'
              : 'inventory.reorder_threshold_changed',
        entityType: 'stock',
        entityId: stockId,
        description: imageChanged
          ? 'Image de la monture en stock mise à jour'
          : input.prix_vente !== undefined
            ? 'Prix de vente du stock modifié'
            : input.est_publie !== undefined
              ? 'Publication de la monture en stock modifiée'
              : 'Seuil de réapprovisionnement du stock modifié',
        before: {
          reorderThreshold: current.seuil_reapprovisionnement,
          catalogueImageId: current.catalogueImageId,
          frameImageUploadId: current.frameImageUploadId,
          sellingPrice: current.prix_vente?.toString() ?? null,
          published: current.est_publie,
        },
        after: {
          reorderThreshold:
            input.seuil_reapprovisionnement ??
            current.seuil_reapprovisionnement,
          sellingPrice:
            input.prix_vente?.toString() ??
            current.prix_vente?.toString() ??
            null,
          published: input.est_publie ?? current.est_publie,
          catalogueImageId: resolvedCatalogueImageId,
          frameImageUploadId: resolvedFrameImageUploadId,
        },
      });
      return updated;
    });
    if (result.count === 0)
      throw new NotFoundException('Enregistrement de stock introuvable.');
    return this.find(userId, storeId, stockId);
  }

  async movements(
    userId: string,
    storeId: string,
    stockId: string,
    pagination: PaginationDto,
  ) {
    await this.authorize(userId, storeId, 'inventory.view_history');
    const stock = await this.prisma.stock.findFirst({
      where: { id: stockId, location: { magasin_id: storeId } },
      select: { id: true },
    });
    if (!stock) {
      throw new NotFoundException('Enregistrement de stock introuvable.');
    }
    const where = {
      stock_id: stockId,
      inventory: { location: { magasin_id: storeId } },
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.mouvementStock.findMany({
        where,
        select: {
          id: true,
          type: true,
          quantite: true,
          quantite_precedente: true,
          quantite_suivante: true,
          reserve_precedente: true,
          reserve_suivante: true,
          cout_unitaire: true,
          reference: true,
          note: true,
          acteur_id: true,
          cree_le: true,
        },
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.mouvementStock.count({ where }),
    ]);
    return paginated(data, total, pagination.page, pagination.limit);
  }

  async createMovement(
    userId: string,
    storeId: string,
    stockId: string,
    input: CreateStockMovementDto,
    expectedQuantityOnHand?: number,
  ) {
    if (
      input.type === TypeMouvementStock.TRANSFERT_ENTRANT ||
      input.type === TypeMouvementStock.TRANSFERT_SORTANT
    ) {
      if (
        !input.destination_stock_id ||
        input.destination_stock_id === stockId
      ) {
        throw new BadRequestException(
          'Le stock de destination d’un transfert doit être différent du stock source.',
        );
      }
      if (input.type !== TypeMouvementStock.TRANSFERT_SORTANT) {
        throw new BadRequestException(
          'Utilisez TRANSFERT_SORTANT pour créer un transfert associé.',
        );
      }
      if (input.quantite < 1) {
        throw new BadRequestException('La quantité transférée doit être positive.');
      }
      const [source, destination] = await Promise.all([
        this.prisma.stock.findFirst({
          where: { id: stockId, location: { magasin_id: storeId } },
          select: stockIdentitySelect,
        }),
        this.prisma.stock.findFirst({
          where: {
            id: input.destination_stock_id,
            location: { magasin_id: storeId },
          },
          select: { ...stockIdentitySelect, emplacement_id: true },
        }),
      ]);
      if (!source || !destination) {
        throw new NotFoundException('Stock source ou destination introuvable.');
      }
      if (!sameStockItem(source, destination)) {
        throw new BadRequestException('Le stock de destination doit représenter le même article.');
      }
      return this.stockService.transferer(
        userId,
        storeId,
        stockId,
        destination.emplacement_id,
        input.quantite,
      );
    }
    if (input.type !== TypeMouvementStock.AJUSTEMENT && input.quantite < 1) {
      throw new BadRequestException('La quantité du mouvement doit être positive.');
    }
    if (input.type === TypeMouvementStock.AJUSTEMENT && !input.note?.trim()) {
      throw new BadRequestException('Un motif est obligatoire pour ajuster le stock.');
    }
    if (
      ![
        TypeMouvementStock.RECEPTION,
        TypeMouvementStock.VENTE,
        TypeMouvementStock.RETOUR,
        TypeMouvementStock.AJUSTEMENT,
        TypeMouvementStock.ENDOMMAGE,
        TypeMouvementStock.RESERVE,
        TypeMouvementStock.LIBERE,
      ].includes(input.type)
    ) {
      throw new BadRequestException('Type de mouvement de stock non pris en charge.');
    }

    switch (input.type) {
      case TypeMouvementStock.RECEPTION:
        return this.stockService.recevoir(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.cout_unitaire,
          input.reference,
          input.note,
        );
      case TypeMouvementStock.VENTE:
        return this.stockService.vendre(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.reference ?? '',
          input.note,
        );
      case TypeMouvementStock.RETOUR:
        return this.stockService.retourner(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.reference,
          input.note,
        );
      case TypeMouvementStock.AJUSTEMENT:
        return this.stockService.ajusterDelta(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.note!,
          expectedQuantityOnHand,
        );
      case TypeMouvementStock.ENDOMMAGE:
        return this.stockService.endommager(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.note ?? '',
          input.reference,
        );
      case TypeMouvementStock.RESERVE:
        return this.stockService.reserver(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.reference ?? '',
        );
      case TypeMouvementStock.LIBERE:
        return this.stockService.liberer(
          userId,
          storeId,
          stockId,
          input.quantite,
          input.reference ?? '',
          input.note,
        );
      default:
        throw new BadRequestException('Type de mouvement de stock non pris en charge.');
    }
  }

  private authorize(
    userId: string,
    storeId: string,
    permission: StorePermissionCode,
  ) {
    return this.storeAuthorization.requirePermission(
      userId,
      storeId,
      permission,
    );
  }

  private findCreatedRequest(storeId: string, creationRequestId: string) {
    return this.prisma.stock.findFirst({
      where: {
        creationRequestId,
        location: { magasin_id: storeId },
      },
      select: stockSelect,
    });
  }
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function sameStockItem(
  source: Prisma.StockGetPayload<{ select: typeof stockIdentitySelect }>,
  destination: Prisma.StockGetPayload<{ select: typeof stockIdentitySelect }> & {
    emplacement_id: string;
  },
): boolean {
  if (source.storeListingVariantId) {
    return source.storeListingVariantId === destination.storeListingVariantId;
  }
  return (
    source.catalogueProductId === destination.catalogueProductId &&
    source.catalogueVariantId === destination.catalogueVariantId &&
    source.catalogueImageId === destination.catalogueImageId &&
    source.frameImageUploadId === destination.frameImageUploadId &&
    source.type_article === destination.type_article &&
    source.conception_verre === destination.conception_verre &&
    source.traitement_verre === destination.traitement_verre &&
    source.puissance_droite?.equals(destination.puissance_droite ?? 0) !== false &&
    source.puissance_gauche?.equals(destination.puissance_gauche ?? 0) !== false &&
    source.marque_reference === destination.marque_reference &&
    source.age_monture === destination.age_monture &&
    source.public_cible === destination.public_cible &&
    source.taille_monture === destination.taille_monture
  );
}

export function validateStockItem(input: CreateStockDto): void {
  if (!isValidSellingPrice(input.prix_vente)) {
    throw new BadRequestException(
      'Le prix de vente doit être positif et comporter au maximum trois décimales.',
    );
  }

  if (
    input.type_article === TypeArticleStock.VERRE_VUE ||
    input.type_article === TypeArticleStock.VERRE_SOLEIL
  ) {
    if (
      !input.conception_verre ||
      !input.traitement_verre ||
      input.puissance_droite === undefined ||
      input.puissance_gauche === undefined
    ) {
      throw new BadRequestException(
        'Pour enregistrer des verres, indiquez leur type, leur conception et les puissances droite et gauche.',
      );
    }
    if (
      !Object.values(ConceptionVerreStock).includes(input.conception_verre) ||
      !Object.values(TraitementVerreStock).includes(input.traitement_verre)
    ) {
      throw new BadRequestException(
        'Le type de verre sélectionné est invalide.',
      );
    }
    return;
  }

  if (input.type_article === TypeArticleStock.MONTURE) {
    if (
      !input.marque_reference?.trim() ||
      !input.age_monture ||
      !input.public_cible ||
      !input.taille_monture?.trim()
    ) {
      throw new BadRequestException(
        'Pour enregistrer une monture, indiquez sa marque ou référence, son âge, son sexe et sa taille.',
      );
    }
    return;
  }

  if (
    input.type_article === TypeArticleStock.LENTILLE &&
    !input.marque_reference?.trim()
  ) {
    throw new BadRequestException(
      'Pour enregistrer une lentille, indiquez sa marque ou sa référence.',
    );
  }
}

export function isValidSellingPrice(value: string): boolean {
  if (!/^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/.test(value)) {
    return false;
  }
  const price = new Prisma.Decimal(value);
  return price.gt(0) && price.lte('999999999.999');
}
