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
  PublicCible,
  StatutAnnonce,
  StatutCommande,
  StatutMagasin,
  StatutProduit,
  TraitementVerreStock,
  TypeMouvementStock,
  TypeArticleStock,
  TypeProduit,
  UniteStock,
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
import {
  buildMontureSearchText,
  parseReferenceMonture,
  normalizeMontureSearch,
  tokenizeMontureSearch,
} from './monture-identity';
import { StockSuggestionsQueryDto } from './dto/stock-suggestions-query.dto';
import { StockDuplicateQueryDto } from './dto/stock-duplicate-query.dto';

const stockIdentitySelect = {
  storeListingVariantId: true,
  catalogueProductId: true,
  catalogueVariantId: true,
  catalogueImageId: true,
  frameImageUploadId: true,
  type_article: true,
  unite_stock: true,
  contenance_boite: true,
  port_lentilles: true,
  duree_approvisionnement_lentilles_jours: true,
  conception_verre: true,
  traitement_verre: true,
  puissance_droite: true,
  puissance_gauche: true,
  marque_reference: true,
  marque: true,
  modele: true,
  reference: true,
  couleur: true,
  code_couleur: true,
  calibre_mm: true,
  pont_mm: true,
  branche_mm: true,
  code_barres: true,
  recherche_normalisee: true,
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
  marque: true,
  modele: true,
  reference: true,
  couleur: true,
  code_couleur: true,
  calibre_mm: true,
  pont_mm: true,
  branche_mm: true,
  code_barres: true,
  recherche_normalisee: true,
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

  async list(userId: string, storeId: string, query: InventoryQueryDto) {
    await this.authorize(userId, storeId, 'inventory.view');
    const store = await this.prisma.magasin.findFirst({
      where: { id: storeId, supprime_le: null },
      select: { devise: true },
    });
    if (!store) throw new NotFoundException('Boutique introuvable.');
    const locationId = query.emplacementId ?? query.locationId;
    const itemType = query.type ?? query.type_article;
    const searchText = query.q ?? query.recherche ?? '';
    const pageSize = query.taille ?? query.limit;
    const skip = (query.page - 1) * pageSize;
    const where: Prisma.StockWhereInput = {
      location: { magasin_id: storeId },
      ...(locationId ? { emplacement_id: locationId } : {}),
      ...(itemType ? { type_article: itemType } : {}),
    };
    const and: Prisma.StockWhereInput[] = [];
    if (query.marque?.trim()) {
      const brand = query.marque.trim();
      and.push({
        OR: [
          { marque: { contains: brand, mode: 'insensitive' } },
          { marque_reference: { contains: brand, mode: 'insensitive' } },
          {
            catalogueProduct: {
              is: { brand: { contains: brand, mode: 'insensitive' } },
            },
          },
        ],
      });
    }
    if (query.couleur?.trim()) {
      and.push({
        OR: [
          { couleur: { contains: query.couleur.trim(), mode: 'insensitive' } },
          {
            code_couleur: {
              contains: query.couleur.trim(),
              mode: 'insensitive',
            },
          },
        ],
      });
    }
    if (query.publicCible) {
      where.public_cible = query.publicCible;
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
          WHERE l."magasin_id" = ${storeId}::uuid AND ${statusPredicate}
        `,
      );
      and.push({ id: { in: matching.map(({ id }) => id) } });
    }
    if (and.length > 0) where.AND = and;
    const tokens = tokenizeMontureSearch(searchText);
    const sort = query.tri ?? (tokens.length > 0 ? 'pertinence' : 'date');
    const direction = query.ordre ?? (sort === 'date' ? 'desc' : 'asc');
    let matchingIds: string[] | null = null;
    let searchTotal: number | null = null;
    if (searchText.trim() && tokens.length === 0) {
      matchingIds = [];
      searchTotal = 0;
    }
    if (tokens.length > 0) {
      const filters: Prisma.Sql[] = [
        Prisma.sql`location."magasin_id" = ${storeId}::uuid`,
      ];
      if (locationId) {
        filters.push(
          Prisma.sql`s."location_id" = ${locationId}::uuid`,
        );
      }
      if (itemType) {
        const databaseType: Record<TypeArticleStock, string> = {
          [TypeArticleStock.MONTURE]: 'FRAME',
          [TypeArticleStock.VERRE_VUE]: 'PRESCRIPTION_GLASSES',
          [TypeArticleStock.VERRE_SOLEIL]: 'SUN_GLASSES',
          [TypeArticleStock.LENTILLE]: 'CONTACT_LENS',
        };
        filters.push(
          Prisma.sql`s."item_type"::text = ${databaseType[itemType]}`,
        );
      }
      if (query.marque?.trim()) {
        const brand = `%${normalizeMontureSearch(query.marque)}%`;
        filters.push(
          Prisma.sql`COALESCE(s."normalized_search", '') LIKE ${brand}`,
        );
      }
      if (query.couleur?.trim()) {
        const color = `%${normalizeMontureSearch(query.couleur)}%`;
        filters.push(
          Prisma.sql`COALESCE(s."normalized_search", '') LIKE ${color}`,
        );
      }
      if (query.publicCible) {
        const audience: Record<PublicCible, string> = {
          [PublicCible.FEMME]: 'WOMEN',
          [PublicCible.HOMME]: 'MEN',
          [PublicCible.MIXTE]: 'UNISEX',
          [PublicCible.ENFANT]: 'CHILDREN',
        };
        filters.push(
          Prisma.sql`s."target_audience"::text = ${audience[query.publicCible]}`,
        );
      }
      if (query.etat === 'RUPTURE') {
        filters.push(
          Prisma.sql`(s."quantity_on_hand" - s."quantity_reserved") <= 0`,
        );
      } else if (query.etat === 'STOCK_BAS') {
        filters.push(
          Prisma.sql`(s."quantity_on_hand" - s."quantity_reserved") > 0
            AND (s."quantity_on_hand" - s."quantity_reserved") <= s."reorder_level"`,
        );
      } else if (query.etat === 'OK') {
        filters.push(
          Prisma.sql`(s."quantity_on_hand" - s."quantity_reserved") > s."reorder_level"`,
        );
      }
      for (const token of tokens) {
        const exact = Prisma.sql`COALESCE(s."normalized_search", '') LIKE ${`%${token}%`}`;
        filters.push(
          token.length >= 3
            ? Prisma.sql`(${exact} OR COALESCE(s."normalized_search", '') %> ${token})`
            : exact,
        );
      }
      const rank = Prisma.join(
        tokens.map(
          (token) =>
            Prisma.sql`CASE
              WHEN POSITION(${token} IN COALESCE(s."normalized_search", '')) > 0 THEN 1.0
              ELSE word_similarity(${token}, COALESCE(s."normalized_search", ''))
            END`,
        ),
        ' + ',
      );
      const directionSql =
        direction === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
      const orderBy =
        sort === 'marque'
          ? Prisma.sql`s."brand" ${directionSql} NULLS LAST, s."model" ${directionSql} NULLS LAST`
          : sort === 'modele'
            ? Prisma.sql`s."model" ${directionSql} NULLS LAST, s."brand" ${directionSql} NULLS LAST`
            : sort === 'stock'
              ? Prisma.sql`s."quantity_on_hand" ${directionSql}`
              : sort === 'prix'
                ? Prisma.sql`s."selling_price" ${directionSql} NULLS LAST`
                : sort === 'date'
                  ? Prisma.sql`s."modifie_le" ${directionSql}`
                  : Prisma.sql`(${rank}) DESC, s."modifie_le" DESC`;
      const page = await this.prisma.$queryRaw<
        Array<{ id: string; total: bigint }>
      >(Prisma.sql`
        SELECT s."id", COUNT(*) OVER() AS "total"
        FROM "stocks" s
        JOIN "emplacements_stock" location ON location."id" = s."location_id"
        WHERE ${Prisma.join(filters, ' AND ')}
        ORDER BY ${orderBy}, s."id"
        OFFSET ${skip}
        LIMIT ${pageSize}
      `);
      matchingIds = page.map(({ id }) => id);
      if (page.length > 0) {
        searchTotal = Number(page[0].total);
      } else {
        const [count] = await this.prisma.$queryRaw<Array<{ total: bigint }>>(
          Prisma.sql`
            SELECT COUNT(*) AS total
            FROM "stocks" s
            JOIN "emplacements_stock" location ON location."id" = s."location_id"
            WHERE ${Prisma.join(filters, ' AND ')}
          `,
        );
        searchTotal = Number(count?.total ?? 0);
      }
    }

    const orderBy: Prisma.StockOrderByWithRelationInput[] =
      sort === 'marque'
        ? [{ marque: direction }, { modele: direction }]
        : sort === 'modele'
          ? [{ modele: direction }, { marque: direction }]
          : sort === 'stock'
            ? [{ quantite_disponible: direction }]
            : sort === 'prix'
              ? [{ prix_vente: direction }]
              : [{ modifie_le: direction }];
    const dataPromise = this.prisma.stock.findMany({
      where: matchingIds ? { ...where, id: { in: matchingIds } } : where,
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
        articles_commande: {
          where: {
            order: {
              magasin_id: storeId,
              statut: {
                in: [
                  StatutCommande.EN_ATTENTE_PAIEMENT,
                  StatutCommande.PAYE,
                  StatutCommande.CONFIRME,
                  StatutCommande.EN_TRAITEMENT,
                  StatutCommande.PRET_A_RETIRER,
                  StatutCommande.EXPEDIE,
                ],
              },
            },
          },
          select: {
            quantite: true,
            order: {
              select: {
                id: true,
                numero_commande: true,
                statut: true,
              },
            },
          },
        },
      },
      orderBy,
      ...(matchingIds ? {} : { skip, take: pageSize }),
    });
    const [loadedData, total, counters] = await Promise.all([
      dataPromise,
      searchTotal === null
        ? this.prisma.stock.count({ where })
        : Promise.resolve(searchTotal),
      this.prisma.$queryRaw<
        Array<{
          total: bigint;
          low: bigint;
          out: bigint;
          frames: bigint;
          prescription_glasses: bigint;
          sun_glasses: bigint;
          contacts: bigint;
        }>
      >(Prisma.sql`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (
            WHERE s."quantity_on_hand" - s."quantity_reserved" > 0
              AND s."quantity_on_hand" - s."quantity_reserved" <= s."reorder_level"
          ) AS low,
          COUNT(*) FILTER (
            WHERE s."quantity_on_hand" - s."quantity_reserved" <= 0
          ) AS out,
          COUNT(*) FILTER (WHERE s."item_type" = 'FRAME') AS frames,
          COUNT(*) FILTER (WHERE s."item_type" = 'PRESCRIPTION_GLASSES') AS prescription_glasses,
          COUNT(*) FILTER (WHERE s."item_type" = 'SUN_GLASSES') AS sun_glasses,
          COUNT(*) FILTER (WHERE s."item_type" = 'CONTACT_LENS') AS contacts
        FROM "stocks" s
        JOIN "emplacements_stock" location ON location."id" = s."location_id"
        WHERE location."magasin_id" = ${storeId}::uuid
          ${locationId ? Prisma.sql`AND s."location_id" = ${locationId}::uuid` : Prisma.empty}
      `),
    ]);
    const data =
      matchingIds === null
        ? loadedData
        : loadedData.sort(
            (left, right) =>
              matchingIds!.indexOf(left.id) - matchingIds!.indexOf(right.id),
          );
    const counter = counters[0];
    return {
      ...paginated(
        data.map((stock) => ({
          ...stock,
          disponible_reel: stock.quantite_disponible - stock.quantite_reservee,
          marge_unitaire:
            stock.prix_vente !== null && stock.prix_achat !== null
              ? stock.prix_vente.sub(stock.prix_achat).toString()
              : null,
        })),
        total,
        query.page,
        pageSize,
      ),
      compteurs: {
        tous: Number(counter?.total ?? 0),
        stock_bas: Number(counter?.low ?? 0),
        ruptures: Number(counter?.out ?? 0),
        par_type: {
          montures: Number(counter?.frames ?? 0),
          verres_vue: Number(counter?.prescription_glasses ?? 0),
          verres_soleil: Number(counter?.sun_glasses ?? 0),
          lentilles: Number(counter?.contacts ?? 0),
        },
      },
      currency: store.devise,
    };
  }

  async suggestions(
    userId: string,
    storeId: string,
    query: StockSuggestionsQueryDto,
  ) {
    await this.authorize(userId, storeId, 'inventory.view');
    const search = query.q?.trim();
    const normalizedBrand = query.marque
      ? normalizeMontureSearch(query.marque)
      : '';
    const normalizedReference = query.reference
      ? normalizeMontureSearch(query.reference)
      : '';

    if (query.champ === 'modele' && normalizedBrand && normalizedReference) {
      const catalogueProduct = await this.prisma.catalogueProduct.findFirst({
        where: {
          normalizedBrand: { equals: normalizedBrand, mode: 'insensitive' },
          normalizedReference: {
            equals: normalizedReference,
            mode: 'insensitive',
          },
          productType: TypeProduit.MONTURE,
          isActive: true,
        },
        select: {
          model: true,
          variants: {
            where: { isActive: true, deletedAt: null },
            select: { colorName: true, colorCode: true },
            orderBy: { updatedAt: 'desc' },
            take: 1,
          },
        },
      });
      if (catalogueProduct) {
        return {
          suggestions: [],
          propositionCatalogue: {
            modele: catalogueProduct.model,
            couleur: catalogueProduct.variants[0]?.colorName ?? null,
            code_couleur: catalogueProduct.variants[0]?.colorCode ?? null,
          },
        };
      }
    }

    const field =
      query.champ === 'marque'
        ? 'marque'
        : query.champ === 'modele'
          ? 'modele'
          : 'couleur';
    const where: Prisma.StockWhereInput = {
      type_article: TypeArticleStock.MONTURE,
      location: { magasin_id: storeId, est_actif: true },
      [field]: {
        not: null,
        ...(search ? { contains: search, mode: 'insensitive' as const } : {}),
      },
      ...(query.champ !== 'marque' && query.marque?.trim()
        ? { marque: { equals: query.marque.trim(), mode: 'insensitive' } }
        : {}),
    };
    const rows = await this.prisma.stock.findMany({
      where,
      select: { marque: true, modele: true, couleur: true },
      distinct: [field],
      orderBy: { [field]: 'asc' },
      take: 10,
    });
    return {
      suggestions: rows
        .map((row) => row[field])
        .filter((value): value is string => typeof value === 'string'),
      propositionCatalogue: null,
    };
  }

  async resume(userId: string, storeId: string) {
    await this.authorize(userId, storeId, 'inventory.view');
    const [store, [summary]] = await Promise.all([
      this.prisma.magasin.findFirst({
        where: {
          id: storeId,
          statut: StatutMagasin.ACTIVE,
          supprime_le: null,
        },
        select: { devise: true },
      }),
      this.prisma.$queryRaw<
        Array<{
          references: bigint;
          units: bigint;
          reserved_units: bigint;
          purchase_value: string | null;
          selling_value: string | null;
          low: bigint;
          out: bigint;
        }>
      >(Prisma.sql`
        SELECT
          COUNT(*) AS "references",
          COALESCE(SUM(s."quantity_on_hand"), 0) AS units,
          COALESCE(SUM(s."quantity_reserved"), 0) AS reserved_units,
          COALESCE(SUM(s."purchase_price" * s."quantity_on_hand"), 0)::text AS purchase_value,
          COALESCE(SUM(s."selling_price" * s."quantity_on_hand"), 0)::text AS selling_value,
          COUNT(*) FILTER (
            WHERE s."quantity_on_hand" - s."quantity_reserved" > 0
              AND s."quantity_on_hand" - s."quantity_reserved" <= s."reorder_level"
          ) AS low,
          COUNT(*) FILTER (
            WHERE s."quantity_on_hand" - s."quantity_reserved" <= 0
          ) AS out
        FROM "stocks" s
        JOIN "emplacements_stock" location ON location."id" = s."location_id"
        WHERE location."magasin_id" = ${storeId}::uuid
          AND location."is_active" = true
      `),
    ]);
    if (!store) throw new NotFoundException('Boutique introuvable.');
    return {
      references: Number(summary?.references ?? 0),
      unites: Number(summary?.units ?? 0),
      reservees: Number(summary?.reserved_units ?? 0),
      valeur_achat: summary?.purchase_value ?? '0',
      valeur_vente: summary?.selling_value ?? '0',
      stock_bas: Number(summary?.low ?? 0),
      ruptures: Number(summary?.out ?? 0),
      devise: store.devise,
    };
  }

  async findByBarcode(userId: string, storeId: string, ean: string) {
    await this.authorize(userId, storeId, 'inventory.view');
    const stock = await this.prisma.stock.findFirst({
      where: {
        location: { magasin_id: storeId, est_actif: true },
        OR: [
          { code_barres: ean },
          { catalogueVariant: { is: { ean } } },
          {
            variante_annonce: {
              is: {
                OR: [
                  { code_barres_magasin: ean },
                  { variante: { is: { code_barres: ean } } },
                ],
              },
            },
          },
        ],
      },
      select: {
        ...stockSelect,
        location: {
          select: { id: true, nom: true, type: true },
        },
      },
    });
    if (!stock)
      throw new NotFoundException('Aucun produit trouvé pour ce code-barres.');
    return stock;
  }

  async findDuplicate(
    userId: string,
    storeId: string,
    query: StockDuplicateQueryDto,
  ) {
    await this.authorize(userId, storeId, 'inventory.create');
    const normalizedBrand = normalizeMontureSearch(query.marque);
    const normalizedReference = normalizeMontureSearch(query.reference);
    const normalizedColor = normalizeMontureSearch(query.couleur ?? '');
    if (!normalizedBrand || !normalizedReference) {
      throw new BadRequestException(
        'Renseignez une marque et une référence valides pour vérifier le doublon.',
      );
    }
    const candidates = await this.prisma.stock.findMany({
      where: {
        type_article: TypeArticleStock.MONTURE,
        location: { magasin_id: storeId, est_actif: true },
        AND: [
          {
            recherche_normalisee: {
              contains: normalizedBrand,
              mode: 'insensitive',
            },
          },
          {
            recherche_normalisee: {
              contains: normalizedReference,
              mode: 'insensitive',
            },
          },
          ...(normalizedColor
            ? [
                {
                  recherche_normalisee: {
                    contains: normalizedColor,
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        marque: true,
        modele: true,
        reference: true,
        couleur: true,
        quantite_disponible: true,
        quantite_reservee: true,
        prix_achat: true,
        emplacement_id: true,
      },
    });
    const duplicate = candidates.find(
      (candidate) =>
        normalizeMontureSearch(candidate.marque ?? '') === normalizedBrand &&
        normalizeMontureSearch(candidate.reference ?? '') ===
          normalizedReference &&
        normalizeMontureSearch(candidate.couleur ?? '') === normalizedColor,
    );
    return duplicate ?? null;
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
      storeListingVariantId: { not: null },
      variante_annonce: {
        is: {
          prix: { gt: new Prisma.Decimal(0) },
          annonce: {
            is: {
              magasin_id: storeId,
              statut: StatutAnnonce.ACTIVE,
              supprime_le: null,
              produit: {
                is: {
                  statut: StatutProduit.ACTIVE,
                  supprime_le: null,
                },
              },
            },
          },
          variante: { is: { est_actif: true } },
        },
      },
      location: {
        magasin_id: storeId,
        est_actif: true,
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
        storeListingVariantId: true,
        marque_reference: true,
        quantite_disponible: true,
        quantite_reservee: true,
        cree_le: true,
        variante_annonce: {
          select: {
            id: true,
            prix: true,
            devise: true,
            est_disponible: true,
          },
        },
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

    const productsByListingVariant = new Map<
      string,
      {
        listingVariantId: string;
        name: string;
        brand: string;
        reference: string;
        color: string | null;
        price: string;
        currency: string;
        imageUrl: string | null;
        availability: 'DISPONIBLE' | 'RUPTURE';
        createdAt: string;
      }
    >();
    for (const stock of stocks) {
      const listingVariant = stock.variante_annonce;
      const listingVariantId = stock.storeListingVariantId;
      if (!listingVariant || !listingVariantId) continue;

      const available =
        listingVariant.est_disponible &&
        stock.quantite_disponible > stock.quantite_reservee;
      const existing = productsByListingVariant.get(listingVariantId);
      if (existing) {
        if (available) existing.availability = 'DISPONIBLE';
        continue;
      }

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
      productsByListingVariant.set(listingVariantId, {
        listingVariantId,
        name,
        brand,
        reference,
        color: stock.catalogueVariant?.colorName ?? null,
        price: listingVariant.prix.toString(),
        currency: listingVariant.devise,
        imageUrl: image,
        availability: available ? 'DISPONIBLE' : 'RUPTURE',
        createdAt: stock.cree_le.toISOString(),
      });
    }

    const products = [...productsByListingVariant.values()];
    const data = products.slice(
      pagination.skip,
      pagination.skip + pagination.limit,
    );

    return paginated(
      data,
      products.length,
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
    const expectedUnit =
      input.type_article === TypeArticleStock.VERRE_VUE
        ? UniteStock.PAIRE
        : input.type_article === TypeArticleStock.LENTILLE
          ? UniteStock.BOITE
          : UniteStock.PIECE;
    if (input.unite_stock && input.unite_stock !== expectedUnit) {
      throw new BadRequestException(
        'L’unité de stock ne correspond pas au type d’article.',
      );
    }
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
              select: { id: true, brand: true, reference: true, model: true },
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
              select: {
                id: true,
                catalogueProductId: true,
                colorCode: true,
                colorName: true,
                ean: true,
                product: {
                  select: {
                    id: true,
                    brand: true,
                    reference: true,
                    model: true,
                  },
                },
              },
            })
          : Promise.resolve(null),
      ]);
    if ((input.storeListingVariantId && !listingVariant) || !location) {
      throw new BadRequestException(
        'Le produit et l’emplacement actif doivent appartenir à cette boutique.',
      );
    }
    if (input.catalogueProductId && !catalogueProduct) {
      throw new BadRequestException(
        'Le produit du catalogue est indisponible.',
      );
    }
    if (input.catalogueVariantId && !catalogueVariant) {
      throw new BadRequestException(
        'La variante du catalogue est indisponible.',
      );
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
            ? [{ variantId: null }, { variantId: input.catalogueVariantId }]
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

    const parsedReference =
      input.type_article === TypeArticleStock.MONTURE
        ? parseReferenceMonture(input.marque_reference ?? '')
        : null;
    const selectedCatalogueProduct =
      catalogueProduct ?? catalogueVariant?.product ?? null;
    const identity = {
      marque: cleanOptional(input.marque ?? selectedCatalogueProduct?.brand),
      modele: cleanOptional(input.modele ?? selectedCatalogueProduct?.model),
      reference: cleanOptional(
        input.reference ??
          parsedReference?.reference ??
          selectedCatalogueProduct?.reference,
      ),
      couleur: cleanOptional(input.couleur ?? catalogueVariant?.colorName),
      code_couleur: cleanOptional(
        input.code_couleur ??
          parsedReference?.codeCouleur ??
          catalogueVariant?.colorCode,
      ),
      calibre_mm: input.calibre_mm ?? parsedReference?.calibre ?? null,
      pont_mm: input.pont_mm ?? parsedReference?.pont ?? null,
      branche_mm: input.branche_mm ?? parsedReference?.branche ?? null,
      code_barres: cleanOptional(input.code_barres ?? catalogueVariant?.ean),
    };
    const normalizedSearch = buildMontureSearchText([
      identity.marque,
      identity.modele,
      identity.reference,
      identity.couleur,
      identity.code_couleur,
      identity.code_barres,
      identity.calibre_mm,
      identity.pont_mm,
      identity.branche_mm,
      input.taille_monture,
      input.marque_reference,
    ]);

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
            unite_stock: expectedUnit,
            ...(input.contenance_boite !== undefined
              ? { contenance_boite: input.contenance_boite }
              : {}),
            ...(input.port_lentilles
              ? { port_lentilles: input.port_lentilles }
              : {}),
            ...(input.duree_approvisionnement_lentilles_jours !== undefined
              ? {
                  duree_approvisionnement_lentilles_jours:
                    input.duree_approvisionnement_lentilles_jours,
                }
              : {}),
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
            ...identity,
            recherche_normalisee: normalizedSearch,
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
          throw new NotFoundException(
            'Le stock créé est introuvable dans cette boutique.',
          );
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
        duree_approvisionnement_lentilles_jours: true,
        prix_vente: true,
        est_publie: true,
        quantite_disponible: true,
        quantite_reservee: true,
        marque: true,
        modele: true,
        reference: true,
        couleur: true,
        code_couleur: true,
        calibre_mm: true,
        pont_mm: true,
        branche_mm: true,
        code_barres: true,
        recherche_normalisee: true,
        marque_reference: true,
        taille_monture: true,
        catalogueProductId: true,
        catalogueVariantId: true,
        catalogueImageId: true,
        frameImageUploadId: true,
      },
    });
    if (!current)
      throw new NotFoundException('Enregistrement de stock introuvable.');
    if (
      input.duree_approvisionnement_lentilles_jours !== undefined &&
      current.type_article !== TypeArticleStock.LENTILLE
    ) {
      throw new BadRequestException(
        'La durée d’approvisionnement ne concerne que les lentilles.',
      );
    }
    if (Object.keys(input).length === 0) {
      throw new BadRequestException(
        'Au moins un champ du stock doit être renseigné.',
      );
    }
    const identityFields: Array<keyof UpdateStockDto> = [
      'marque',
      'modele',
      'reference',
      'couleur',
      'code_couleur',
      'calibre_mm',
      'pont_mm',
      'branche_mm',
      'code_barres',
    ];
    const identityChanged = identityFields.some(
      (field) => input[field] !== undefined,
    );
    const identity = {
      marque: normalizedOptional(input.marque, current.marque),
      modele: normalizedOptional(input.modele, current.modele),
      reference: normalizedOptional(input.reference, current.reference),
      couleur: normalizedOptional(input.couleur, current.couleur),
      code_couleur: normalizedOptional(
        input.code_couleur,
        current.code_couleur,
      ),
      calibre_mm:
        input.calibre_mm === undefined ? current.calibre_mm : input.calibre_mm,
      pont_mm: input.pont_mm === undefined ? current.pont_mm : input.pont_mm,
      branche_mm:
        input.branche_mm === undefined ? current.branche_mm : input.branche_mm,
      code_barres: normalizedOptional(input.code_barres, current.code_barres),
    };
    const normalizedSearch = buildMontureSearchText([
      identity.marque,
      identity.modele,
      identity.reference,
      identity.couleur,
      identity.code_couleur,
      identity.code_barres,
      identity.calibre_mm,
      identity.pont_mm,
      identity.branche_mm,
      current.taille_monture,
      current.marque_reference,
    ]);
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

    if (
      input.catalogueProductId === null &&
      input.catalogueVariantId === undefined
    ) {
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
        throw new BadRequestException(
          'La variante du catalogue est indisponible.',
        );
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
        throw new BadRequestException(
          'Le produit du catalogue est indisponible.',
        );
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
    if (resolvedCatalogueImageId && resolvedFrameImageUploadId) {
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
          duree_approvisionnement_lentilles_jours:
            current.duree_approvisionnement_lentilles_jours,
          prix_vente: current.prix_vente,
          est_publie: current.est_publie,
          catalogueProductId: current.catalogueProductId,
          catalogueVariantId: current.catalogueVariantId,
          catalogueImageId: current.catalogueImageId,
          frameImageUploadId: current.frameImageUploadId,
          marque: current.marque,
          modele: current.modele,
          reference: current.reference,
          couleur: current.couleur,
          code_couleur: current.code_couleur,
          calibre_mm: current.calibre_mm,
          pont_mm: current.pont_mm,
          branche_mm: current.branche_mm,
          code_barres: current.code_barres,
        },
        data: {
          ...identity,
          recherche_normalisee: normalizedSearch,
          ...(input.seuil_reapprovisionnement !== undefined
            ? { seuil_reapprovisionnement: input.seuil_reapprovisionnement }
            : {}),
          ...(input.duree_approvisionnement_lentilles_jours !== undefined
            ? {
                duree_approvisionnement_lentilles_jours:
                  input.duree_approvisionnement_lentilles_jours,
              }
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
          : input.duree_approvisionnement_lentilles_jours !== undefined
            ? 'inventory.contact_lens_supply_duration_updated'
          : identityChanged
            ? 'inventory.stock_identity_updated'
            : input.prix_vente !== undefined
              ? 'inventory.stock_price_updated'
              : input.est_publie !== undefined
                ? 'inventory.stock_publication_updated'
                : 'inventory.reorder_threshold_changed',
        entityType: 'stock',
        entityId: stockId,
        description: imageChanged
          ? 'Image de la monture en stock mise à jour'
          : input.duree_approvisionnement_lentilles_jours !== undefined
            ? 'Durée d’approvisionnement des lentilles modifiée'
          : identityChanged
            ? 'Identité de la monture en stock modifiée'
            : input.prix_vente !== undefined
              ? 'Prix de vente du stock modifié'
              : input.est_publie !== undefined
                ? 'Publication de la monture en stock modifiée'
                : 'Seuil de réapprovisionnement du stock modifié',
        before: {
          reorderThreshold: current.seuil_reapprovisionnement,
          contactLensSupplyDays:
            current.duree_approvisionnement_lentilles_jours,
          catalogueImageId: current.catalogueImageId,
          frameImageUploadId: current.frameImageUploadId,
          sellingPrice: current.prix_vente?.toString() ?? null,
          published: current.est_publie,
          brand: current.marque,
          model: current.modele,
          reference: current.reference,
          color: current.couleur,
          colorCode: current.code_couleur,
          barcode: current.code_barres,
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
          ...identity,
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
        throw new BadRequestException(
          'La quantité transférée doit être positive.',
        );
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
        throw new BadRequestException(
          'Le stock de destination doit représenter le même article.',
        );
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
      throw new BadRequestException(
        'La quantité du mouvement doit être positive.',
      );
    }
    if (input.type === TypeMouvementStock.AJUSTEMENT && !input.note?.trim()) {
      throw new BadRequestException(
        'Un motif est obligatoire pour ajuster le stock.',
      );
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
      throw new BadRequestException(
        'Type de mouvement de stock non pris en charge.',
      );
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
        throw new BadRequestException(
          'Type de mouvement de stock non pris en charge.',
        );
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

function cleanOptional(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

function normalizedOptional(
  value: string | null | undefined,
  current: string | null,
): string | null {
  return value === undefined ? current : cleanOptional(value);
}

function sameStockItem(
  source: Prisma.StockGetPayload<{ select: typeof stockIdentitySelect }>,
  destination: Prisma.StockGetPayload<{
    select: typeof stockIdentitySelect;
  }> & {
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
    source.puissance_droite?.equals(destination.puissance_droite ?? 0) !==
      false &&
    source.puissance_gauche?.equals(destination.puissance_gauche ?? 0) !==
      false &&
    source.marque_reference === destination.marque_reference &&
    source.marque === destination.marque &&
    source.modele === destination.modele &&
    source.reference === destination.reference &&
    source.couleur === destination.couleur &&
    source.code_couleur === destination.code_couleur &&
    source.calibre_mm === destination.calibre_mm &&
    source.pont_mm === destination.pont_mm &&
    source.branche_mm === destination.branche_mm &&
    source.code_barres === destination.code_barres &&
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
    input.duree_approvisionnement_lentilles_jours !== undefined &&
    input.type_article !== TypeArticleStock.LENTILLE
  ) {
    throw new BadRequestException(
      'La durée d’approvisionnement ne concerne que les lentilles.',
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
