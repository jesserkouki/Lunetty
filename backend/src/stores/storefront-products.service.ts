import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StatutMagasin } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service';
import { PaginationDto, paginated } from '../common/dto/pagination.dto';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateStorefrontProductDto } from './dto/create-storefront-product.dto';
import { UpdateStorefrontProductDto } from './dto/update-storefront-product.dto';

export interface StorefrontProductFile {
  buffer: Buffer;
  mimetype: string;
}

const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_VIDEO_SIZE = 5 * 1024 * 1024;

const productSelect = {
  id: true,
  magasin_id: true,
  titre: true,
  description: true,
  categorie: true,
  couleur: true,
  etat: true,
  prix: true,
  prix_initial: true,
  devise: true,
  publie_le: true,
  medias: {
    select: { id: true, mime_type: true, ordre: true },
    orderBy: { ordre: 'asc' as const },
  },
} satisfies Prisma.ProduitVitrineSelect;

type SelectedProduct = Prisma.ProduitVitrineGetPayload<{
  select: typeof productSelect;
}>;

@Injectable()
export class StorefrontProductsService {
  private readonly uploadsDirectory = resolve(process.cwd(), 'uploads');

  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: StoreAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async listPublic(storeId: string, pagination: PaginationDto) {
    const where: Prisma.ProduitVitrineWhereInput = {
      magasin_id: storeId,
      magasin: {
        is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
      },
    };
    const [products, total] = await this.prisma.$transaction([
      this.prisma.produitVitrine.findMany({
        where,
        select: productSelect,
        orderBy: { publie_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.produitVitrine.count({ where }),
    ]);
    return paginated(
      products.map((product) => this.serialize(product)),
      total,
      pagination.page,
      pagination.limit,
    );
  }

  async create(
    userId: string,
    storeId: string,
    input: CreateStorefrontProductDto,
    images: StorefrontProductFile[],
    video?: StorefrontProductFile,
  ) {
    await this.authorization.requirePermission(
      userId,
      storeId,
      'shop.manage_products',
    );
    if (images.length < 1 || images.length > 6) {
      throw new BadRequestException(
        'Ajoutez entre 1 et 6 photos du produit.',
      );
    }
    if (
      input.title.trim().length < 2 ||
      input.description.trim().length < 2 ||
      input.category.trim().length < 2
    ) {
      throw new BadRequestException(
        'Le nom, la description et la catégorie doivent contenir du texte.',
      );
    }
    if (
      input.originalPrice !== undefined &&
      input.originalPrice <= input.price
    ) {
      throw new BadRequestException(
        'Le prix d’origine doit être supérieur au prix de vente.',
      );
    }

    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        statut: StatutMagasin.ACTIVE,
        supprime_le: null,
      },
      select: { devise: true },
    });
    if (!store) throw new NotFoundException('Boutique active introuvable.');

    const preparedImages = await Promise.all(images.map(prepareImage));
    const preparedVideo = video ? prepareVideo(video) : undefined;
    const productId = randomUUID();
    const media = [
      ...preparedImages.map((image) => ({
        id: randomUUID(),
        mimeType: 'image/webp',
        extension: 'webp',
        buffer: image,
      })),
      ...(preparedVideo ? [preparedVideo] : []),
    ];
    const folder = `produits-vitrine/${storeId}/${productId}`;
    const writtenPaths: string[] = [];

    try {
      const mediaData: Array<{
        id: string;
        mime_type: string;
        ordre: number;
        storage_key: string;
      }> = [];
      for (const [order, item] of media.entries()) {
        const storageKey = `${folder}/${item.id}.${item.extension}`;
        const path = this.resolveStoragePath(storageKey);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, item.buffer, { flag: 'wx' });
        writtenPaths.push(path);
        mediaData.push({
          id: item.id,
          mime_type: item.mimeType,
          ordre: order,
          storage_key: storageKey,
        });
      }

      const product = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.produitVitrine.create({
          data: {
            id: productId,
            magasin_id: storeId,
            cree_par_id: userId,
            titre: input.title.trim(),
            description: input.description.trim(),
            categorie: input.category.trim(),
            couleur: input.color?.trim() || null,
            etat: input.condition,
            prix: new Prisma.Decimal(input.price),
            prix_initial:
              input.originalPrice === undefined
                ? null
                : new Prisma.Decimal(input.originalPrice),
            devise: store.devise,
            publie_le: new Date(),
            medias: { create: mediaData },
          },
          select: productSelect,
        });
        await this.audit.record(transaction, {
          storeId,
          actorId: userId,
          action: 'storefront_product.published',
          entityType: 'storefront_product',
          entityId: created.id,
          description: 'Produit publié directement dans la boutique',
          after: {
            title: created.titre,
            category: created.categorie,
            price: created.prix.toString(),
          },
        });
        return created;
      });
      return this.serialize(product);
    } catch (error) {
      const cleanup = await Promise.allSettled(
        writtenPaths.map((path) => rm(path, { force: true })),
      );
      const cleanupError = cleanup.find(
        (result): result is PromiseRejectedResult =>
          result.status === 'rejected',
      );
      if (cleanupError) {
        throw new AggregateError(
          [error, cleanupError.reason],
          'La création du produit a échoué et certains fichiers importés n’ont pas pu être supprimés.',
        );
      }
      throw error;
    }
  }

  async update(
    userId: string,
    storeId: string,
    productId: string,
    input: UpdateStorefrontProductDto,
  ) {
    await this.authorization.requirePermission(
      userId,
      storeId,
      'shop.manage_products',
    );
    const existing = await this.prisma.produitVitrine.findFirst({
      where: { id: productId, magasin_id: storeId },
      select: productSelect,
    });
    if (!existing) throw new NotFoundException('Produit de la boutique introuvable.');

    const data: Prisma.ProduitVitrineUpdateInput = {};
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (title.length < 2) {
        throw new BadRequestException('Le nom du produit doit contenir du texte.');
      }
      data.titre = title;
    }
    if (input.description !== undefined) {
      const description = input.description.trim();
      if (description.length < 2) {
        throw new BadRequestException(
          'La description du produit doit contenir du texte.',
        );
      }
      data.description = description;
    }
    if (input.category !== undefined) {
      const category = input.category.trim();
      if (category.length < 2) {
        throw new BadRequestException('La catégorie du produit doit contenir du texte.');
      }
      data.categorie = category;
    }
    if (input.color !== undefined) {
      data.couleur = input.color?.trim() || null;
    }
    if (input.condition !== undefined) data.etat = input.condition;
    if (input.price !== undefined) {
      data.prix = new Prisma.Decimal(input.price);
    }
    if (input.originalPrice !== undefined) {
      data.prix_initial =
        input.originalPrice === null
          ? null
          : new Prisma.Decimal(input.originalPrice);
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException('Renseignez au moins un champ du produit.');
    }

    const nextPrice = input.price ?? Number(existing.prix);
    const nextOriginalPrice =
      input.originalPrice === undefined
        ? (existing.prix_initial?.toNumber() ?? null)
        : input.originalPrice;
    if (nextOriginalPrice !== null && nextOriginalPrice <= nextPrice) {
      throw new BadRequestException(
        'Le prix d’origine doit être supérieur au prix de vente.',
      );
    }

    const updated = await this.prisma.$transaction(async (transaction) => {
      const product = await transaction.produitVitrine.update({
        where: { id: productId },
        data,
        select: productSelect,
      });
      await this.audit.record(transaction, {
        storeId,
        actorId: userId,
        action: 'storefront_product.updated',
        entityType: 'storefront_product',
        entityId: product.id,
        description: 'Produit de la boutique modifié',
        before: {
          title: existing.titre,
          category: existing.categorie,
          price: existing.prix.toString(),
        },
        after: {
          title: product.titre,
          category: product.categorie,
          price: product.prix.toString(),
        },
      });
      return product;
    });
    return this.serialize(updated);
  }

  async remove(userId: string, storeId: string, productId: string) {
    await this.authorization.requirePermission(
      userId,
      storeId,
      'shop.manage_products',
    );
    const product = await this.prisma.produitVitrine.findFirst({
      where: { id: productId, magasin_id: storeId },
      select: {
        ...productSelect,
        medias: { select: { storage_key: true } },
      },
    });
    if (!product) throw new NotFoundException('Produit de la boutique introuvable.');

    await this.prisma.$transaction(async (transaction) => {
      await transaction.produitVitrine.delete({ where: { id: productId } });
      await this.audit.record(transaction, {
        storeId,
        actorId: userId,
        action: 'storefront_product.deleted',
        entityType: 'storefront_product',
        entityId: productId,
        description: 'Produit de la boutique supprimé',
        before: {
          title: product.titre,
          category: product.categorie,
          price: product.prix.toString(),
        },
      });
    });

    const cleanup = await Promise.allSettled(
      product.medias.map((media) =>
        rm(this.resolveStoragePath(media.storage_key), { force: true }),
      ),
    );
    if (cleanup.some((result) => result.status === 'rejected')) {
      throw new InternalServerErrorException(
        'Le produit a été supprimé, mais certains fichiers associés n’ont pas pu être supprimés.',
      );
    }
    return { success: true };
  }

  async readPublicMedia(storeId: string, productId: string, mediaId: string) {
    const media = await this.prisma.produitVitrineMedia.findFirst({
      where: {
        id: mediaId,
        produit_id: productId,
        produit: {
          is: {
            magasin_id: storeId,
            magasin: {
              is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
            },
          },
        },
      },
      select: { storage_key: true, mime_type: true },
    });
    if (!media) throw new NotFoundException('Média du produit introuvable.');
    return {
      buffer: await readStoredFile(this.resolveStoragePath(media.storage_key)),
      contentType: media.mime_type,
    };
  }

  private serialize(product: SelectedProduct) {
    return {
      id: product.id,
      storeId: product.magasin_id,
      title: product.titre,
      description: product.description,
      category: product.categorie,
      color: product.couleur,
      condition: product.etat,
      price: product.prix.toString(),
      originalPrice: product.prix_initial?.toString() ?? null,
      currency: product.devise,
      publishedAt: product.publie_le.toISOString(),
      media: product.medias.map((item) => ({
        id: item.id,
        mimeType: item.mime_type,
        url: `stores/${product.magasin_id}/showcase-products/${product.id}/media/${item.id}`,
        order: item.ordre,
      })),
    };
  }

  private resolveStoragePath(storageKey: string) {
    const path = resolve(this.uploadsDirectory, ...storageKey.split('/'));
    if (!path.startsWith(`${this.uploadsDirectory}${sep}`)) {
      throw new ForbiddenException('Chemin de stockage du média invalide.');
    }
    return path;
  }
}

async function prepareImage(file: StorefrontProductFile): Promise<Buffer> {
  if (!file?.buffer?.length || file.buffer.length > MAX_IMAGE_SIZE) {
    throw new BadRequestException(
      'Chaque photo du produit doit peser moins de 5 Mo.',
    );
  }
  const expectedFormat = IMAGE_TYPES[file.mimetype];
  if (!expectedFormat) {
    throw new BadRequestException(
      'Utilisez une photo du produit au format JPEG, PNG ou WebP.',
    );
  }
  try {
    const image = sharp(file.buffer, {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    });
    const metadata = await image.metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.format !== expectedFormat
    ) {
      throw new BadRequestException(
        'Le contenu de l’image ne correspond pas au format annoncé.',
      );
    }
    return await sharp(file.buffer, {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize(1800, 1800, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException(
      'La photo du produit n’a pas pu être traitée.',
    );
  }
}

function prepareVideo(file: StorefrontProductFile) {
  if (!file?.buffer?.length || file.buffer.length > MAX_VIDEO_SIZE) {
    throw new BadRequestException(
      'La vidéo du produit doit peser moins de 5 Mo.',
    );
  }
  const isMp4 =
    file.mimetype === 'video/mp4' &&
    file.buffer.length >= 12 &&
    file.buffer.toString('ascii', 4, 8) === 'ftyp';
  const isWebm =
    file.mimetype === 'video/webm' &&
    file.buffer.length >= 4 &&
    file.buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (!isMp4 && !isWebm) {
    throw new BadRequestException(
      'Le contenu de la vidéo ne correspond pas au format MP4 ou WebM.',
    );
  }
  return {
    id: randomUUID(),
    mimeType: file.mimetype,
    extension: isMp4 ? 'mp4' : 'webm',
    buffer: file.buffer,
  };
}

async function readStoredFile(path: string): Promise<Buffer> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new NotFoundException('Le fichier média du produit est introuvable.');
    }
    throw error;
  }
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
