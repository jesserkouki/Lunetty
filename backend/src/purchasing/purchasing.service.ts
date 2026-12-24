import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CanalVenteCommande,
  Prisma,
  StatutCommande,
  StatutCommandeAchat,
  StatutMagasin,
  TypeArticleStock,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { paginated } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../inventory/stock.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PurchaseOrdersQueryDto } from './dto/purchase-orders-query.dto';
import { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import {
  PurchaseLensSnapshotDto,
  PurchaseLensTechnicalOptionsDto,
} from './dto/purchase-order-line.dto';

const supplierSelect = {
  id: true,
  nom: true,
  telephone: true,
  email: true,
  adresse: true,
  notes: true,
  est_actif: true,
  cree_le: true,
  modifie_le: true,
} satisfies Prisma.FournisseurMagasinSelect;

const purchaseOrderSelect = {
  id: true,
  numero: true,
  statut: true,
  devise: true,
  date_prevue: true,
  envoyee_le: true,
  recue_le: true,
  note: true,
  cree_le: true,
  modifie_le: true,
  fournisseur: { select: supplierSelect },
  lignes: {
    select: {
      id: true,
      stock_id: true,
      article_commande_id: true,
      caracteristiques_verre: true,
      options_techniques_verre: true,
      commande_client_annulee_le: true,
      quantite_commandee: true,
      quantite_recue: true,
      prix_achat_unitaire: true,
      stock: {
        select: {
          id: true,
          type_article: true,
          conception_verre: true,
          traitement_verre: true,
          unite_stock: true,
          marque_reference: true,
          marque: true,
          modele: true,
          reference: true,
          couleur: true,
          location: { select: { id: true, nom: true } },
        },
      },
      article_commande: {
        select: {
          id: true,
          quantite: true,
          quantite_a_approvisionner: true,
        },
      },
    },
    orderBy: { cree_le: 'asc' },
  },
} satisfies Prisma.CommandeAchatSelect;

type PurchaseOrderRecord = Prisma.CommandeAchatGetPayload<{
  select: typeof purchaseOrderSelect;
}>;

type LensEyeCharacteristics = {
  cote: string;
  sphere?: string | number;
  cylindre?: string | number;
  axe?: number;
  addition?: string | number;
  prisme?: string | number;
  base?: string;
  ecart_pupillaire?: string | number;
};

type LensSnapshotData = {
  conception_verre?: string;
  traitement_verre?: string;
  yeux: LensEyeCharacteristics[];
};

type LensTechnicalEye = {
  cote: string;
  conception_verre?: string;
  traitement_verre?: string;
  materiau?: string;
  indice_refraction?: string | number;
};

type LensTechnicalOptions = {
  yeux: LensTechnicalEye[];
};

const lensEyeSides = ['DROIT', 'GAUCHE'] as const;

function isJsonObject(value: Prisma.JsonValue): value is Prisma.JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lensSnapshotFromStored(
  value: Prisma.JsonValue | null,
): LensSnapshotData | undefined {
  if (value === null) return undefined;
  if (!isJsonObject(value) || !Array.isArray(value.yeux)) {
    throw new ConflictException(
      'L’instantané des verres de la commande client est invalide.',
    );
  }
  const eyes: LensEyeCharacteristics[] = value.yeux.map((entry) => {
    if (!isJsonObject(entry) || typeof entry.cote !== 'string') {
      throw new ConflictException(
        'L’instantané des verres de la commande client est invalide.',
      );
    }
    const eye: LensEyeCharacteristics = { cote: entry.cote };
    for (const key of [
      'sphere',
      'cylindre',
      'addition',
      'prisme',
      'ecart_pupillaire',
    ] as const) {
      const field = entry[key];
      if (typeof field === 'string' || typeof field === 'number') {
        eye[key] = field;
      } else if (field !== undefined) {
        throw new ConflictException(
          'L’instantané des verres de la commande client est invalide.',
        );
      }
    }
    if (typeof entry.axe === 'number') eye.axe = entry.axe;
    else if (entry.axe !== undefined) {
      throw new ConflictException(
        'L’instantané des verres de la commande client est invalide.',
      );
    }
    if (typeof entry.base === 'string') eye.base = entry.base;
    else if (entry.base !== undefined) {
      throw new ConflictException(
        'L’instantané des verres de la commande client est invalide.',
      );
    }
    return eye;
  });
  if (eyes.length === 0) {
    throw new ConflictException(
      'L’instantané des verres de la commande client est invalide.',
    );
  }
  return {
    ...(typeof value.conception_verre === 'string'
      ? { conception_verre: value.conception_verre }
      : {}),
    ...(typeof value.traitement_verre === 'string'
      ? { traitement_verre: value.traitement_verre }
      : {}),
    yeux: eyes,
  };
}

function withoutPrescriptionData(order: PurchaseOrderRecord) {
  const { lignes, ...orderFields } = order;
  return {
    ...orderFields,
    lignes: lignes.map(({ caracteristiques_verre: _snapshot, ...line }) => line),
  };
}

function lensSnapshotFromDto(
  snapshot: PurchaseLensSnapshotDto,
): LensSnapshotData {
  return {
    yeux: snapshot.yeux.map((eye) => ({
      cote: eye.cote,
      ...(eye.sphere !== undefined ? { sphere: eye.sphere } : {}),
      ...(eye.cylindre !== undefined ? { cylindre: eye.cylindre } : {}),
      ...(eye.axe !== undefined ? { axe: eye.axe } : {}),
      ...(eye.addition !== undefined ? { addition: eye.addition } : {}),
      ...(eye.prisme !== undefined ? { prisme: eye.prisme } : {}),
      ...(eye.base !== undefined ? { base: eye.base } : {}),
      ...(eye.ecart_pupillaire !== undefined
        ? { ecart_pupillaire: eye.ecart_pupillaire }
        : {}),
    })),
  };
}

function technicalOptionsFromStored(
  value: Prisma.JsonValue | null,
): LensTechnicalOptions | undefined {
  if (value === null) return undefined;
  if (!isJsonObject(value) || !Array.isArray(value.yeux)) {
    throw new ConflictException(
      'Les options techniques de la commande sont invalides.',
    );
  }
  const eyes: LensTechnicalEye[] = value.yeux.map((entry) => {
    if (
      !isJsonObject(entry) ||
      (entry.cote !== 'DROIT' && entry.cote !== 'GAUCHE')
    ) {
      throw new ConflictException(
        'Les options techniques de la commande sont invalides.',
      );
    }
    const eye: LensTechnicalEye = { cote: entry.cote };
    if (typeof entry.conception_verre === 'string') {
      eye.conception_verre = entry.conception_verre;
    } else if (entry.conception_verre !== undefined) {
      throw new ConflictException(
        'Les options techniques de la commande sont invalides.',
      );
    }
    if (typeof entry.traitement_verre === 'string') {
      eye.traitement_verre = entry.traitement_verre;
    } else if (entry.traitement_verre !== undefined) {
      throw new ConflictException(
        'Les options techniques de la commande sont invalides.',
      );
    }
    if (typeof entry.materiau === 'string') {
      eye.materiau = entry.materiau;
    } else if (entry.materiau !== undefined) {
      throw new ConflictException(
        'Les options techniques de la commande sont invalides.',
      );
    }
    if (typeof entry.indice_refraction === 'string' ||
        typeof entry.indice_refraction === 'number') {
      eye.indice_refraction = entry.indice_refraction;
    } else if (entry.indice_refraction !== undefined) {
      throw new ConflictException(
        'Les options techniques de la commande sont invalides.',
      );
    }
    return eye;
  });
  if (
    eyes.length === 0 ||
    new Set(eyes.map((eye) => eye.cote)).size !== eyes.length
  ) {
    throw new ConflictException(
      'Les options techniques doivent comporter au plus un enregistrement par œil.',
    );
  }
  return { yeux: eyes };
}

function technicalOptionsFromDto(
  value: PurchaseLensTechnicalOptionsDto,
): LensTechnicalOptions {
  return {
    yeux: value.yeux.map((eye) => ({
      cote: eye.cote,
      ...(eye.conception_verre
        ? { conception_verre: eye.conception_verre }
        : {}),
      ...(eye.traitement_verre
        ? { traitement_verre: eye.traitement_verre }
        : {}),
      ...(eye.materiau?.trim() ? { materiau: eye.materiau.trim() } : {}),
      ...(eye.indice_refraction !== undefined
        ? { indice_refraction: eye.indice_refraction }
        : {}),
    })),
  };
}

function technicalOptionsFromLegacySnapshot(
  value: Prisma.JsonValue | PurchaseLensSnapshotDto | null | undefined,
): LensTechnicalOptions | undefined {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return undefined;
  }
  const conception =
    'conception_verre' in value &&
    typeof value.conception_verre === 'string'
      ? value.conception_verre
      : undefined;
  const treatment =
    'traitement_verre' in value &&
    typeof value.traitement_verre === 'string'
      ? value.traitement_verre
      : undefined;
  if (!conception && !treatment) return undefined;
  return {
    yeux: lensEyeSides.map((cote) => ({
      cote,
      ...(conception ? { conception_verre: conception } : {}),
      ...(treatment ? { traitement_verre: treatment } : {}),
    })),
  };
}

function mergeTechnicalOptions(
  base: LensTechnicalOptions | undefined,
  override: LensTechnicalOptions | undefined,
): LensTechnicalOptions | undefined {
  if (!base) return override;
  if (!override) return base;
  const eyes = new Map(base.yeux.map((eye) => [eye.cote, eye]));
  for (const eye of override.yeux) {
    eyes.set(eye.cote, { ...eyes.get(eye.cote), ...eye });
  }
  return {
    yeux: [...eyes.values()].sort((left, right) =>
      left.cote.localeCompare(right.cote),
    ),
  };
}

function technicalOptionsFromStock(stock: {
  conception_verre: string | null;
  traitement_verre: string | null;
}): LensTechnicalOptions | undefined {
  if (!stock.conception_verre && !stock.traitement_verre) return undefined;
  return {
    yeux: lensEyeSides.map((cote) => ({
      cote,
      ...(stock.conception_verre
        ? { conception_verre: stock.conception_verre }
        : {}),
      ...(stock.traitement_verre
        ? { traitement_verre: stock.traitement_verre }
        : {}),
    })),
  };
}

function toPrismaTechnicalOptions(
  options: LensTechnicalOptions,
): Prisma.InputJsonObject {
  return {
    yeux: options.yeux.map((eye) => ({
      cote: eye.cote,
      ...(eye.conception_verre
        ? { conception_verre: eye.conception_verre }
        : {}),
      ...(eye.traitement_verre
        ? { traitement_verre: eye.traitement_verre }
        : {}),
      ...(eye.materiau ? { materiau: eye.materiau } : {}),
      ...(eye.indice_refraction !== undefined
        ? { indice_refraction: String(eye.indice_refraction) }
        : {}),
    })),
  } satisfies Prisma.InputJsonObject;
}

function medicalOnlySnapshot(
  snapshot: LensSnapshotData | undefined,
): LensSnapshotData | undefined {
  return snapshot ? { yeux: snapshot.yeux } : undefined;
}

function prescriptionSnapshot(eyes: Array<{
    cote: string;
    sphere: Prisma.Decimal | null;
    cylindre: Prisma.Decimal | null;
    axe: number | null;
    addition: Prisma.Decimal | null;
    prisme: Prisma.Decimal | null;
    base: string | null;
    ecart_pupillaire: Prisma.Decimal | null;
  }>): LensSnapshotData {
  return {
    yeux: eyes.map((eye) => ({
      cote: eye.cote,
      ...(eye.sphere != null ? { sphere: eye.sphere.toString() } : {}),
      ...(eye.cylindre != null ? { cylindre: eye.cylindre.toString() } : {}),
      ...(eye.axe !== null ? { axe: eye.axe } : {}),
      ...(eye.addition != null ? { addition: eye.addition.toString() } : {}),
      ...(eye.prisme != null ? { prisme: eye.prisme.toString() } : {}),
      ...(eye.base != null ? { base: eye.base } : {}),
      ...(eye.ecart_pupillaire != null
        ? { ecart_pupillaire: eye.ecart_pupillaire.toString() }
        : {}),
    })),
  };
}

function mergeLensSnapshots(
  base: LensSnapshotData,
  override: LensSnapshotData,
): LensSnapshotData {
  const eyes = new Map(base.yeux.map((eye) => [eye.cote, eye]));
  for (const eye of override.yeux) {
    eyes.set(eye.cote, { ...eyes.get(eye.cote), ...eye });
  }
  return {
    ...base,
    ...override,
    yeux: [...eyes.values()].sort((left, right) =>
      left.cote.localeCompare(right.cote),
    ),
  };
}

function toPrismaLensSnapshot(
  snapshot: LensSnapshotData,
): Prisma.InputJsonObject {
  const result: Record<string, Prisma.InputJsonValue> = {};
  if (snapshot.conception_verre) {
    result.conception_verre = snapshot.conception_verre;
  }
  if (snapshot.traitement_verre) {
    result.traitement_verre = snapshot.traitement_verre;
  }
  result.yeux = snapshot.yeux.map((eye) => {
    const values: Record<string, Prisma.InputJsonValue> = { cote: eye.cote };
    if (eye.sphere !== undefined) values.sphere = eye.sphere;
    if (eye.cylindre !== undefined) values.cylindre = eye.cylindre;
    if (eye.axe !== undefined) values.axe = eye.axe;
    if (eye.addition !== undefined) values.addition = eye.addition;
    if (eye.prisme !== undefined) values.prisme = eye.prisme;
    if (eye.base !== undefined) values.base = eye.base;
    if (eye.ecart_pupillaire !== undefined) {
      values.ecart_pupillaire = eye.ecart_pupillaire;
    }
    return values;
  });
  return result;
}

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly stockService: StockService,
    private readonly audit: AuditService,
  ) {}

  async listSuppliers(userId: string, storeId: string) {
    await this.authorize(userId, storeId);
    return this.prisma.fournisseurMagasin.findMany({
      where: { magasin_id: storeId },
      select: supplierSelect,
      orderBy: [{ est_actif: 'desc' }, { nom: 'asc' }],
    });
  }

  async listStockOptions(userId: string, storeId: string) {
    await this.authorize(userId, storeId);
    return this.prisma.stock.findMany({
      where: {
        location: { magasin_id: storeId, est_actif: true },
      },
      select: {
        id: true,
        type_article: true,
        conception_verre: true,
        traitement_verre: true,
        unite_stock: true,
        marque_reference: true,
        marque: true,
        modele: true,
        reference: true,
        couleur: true,
        quantite_disponible: true,
        quantite_reservee: true,
        location: { select: { nom: true } },
      },
      orderBy: [{ type_article: 'asc' }, { marque: 'asc' }, { modele: 'asc' }],
    });
  }

  async listPendingCustomerOrderLines(userId: string, storeId: string) {
    await this.authorize(userId, storeId);
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'orders.view',
    );
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    const lines = await this.prisma.articleCommande.findMany({
      where: {
        quantite_a_approvisionner: { gt: 0 },
        order: {
          is: {
            magasin_id: storeId,
            canal_vente: CanalVenteCommande.COMPTOIR,
            statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
          },
        },
      },
      select: {
        id: true,
        stock_id: true,
        options_techniques_verre: true,
        instantane_nom_produit: true,
        instantane_reference: true,
        quantite_a_approvisionner: true,
        caracteristiques_verre: true,
        order: {
          select: {
            id: true,
            numero_commande: true,
          },
        },
      },
      orderBy: { order: { cree_le: 'asc' } },
      take: 200,
    });
    const commitments = await this.committedPurchaseQuantities(
      this.prisma,
      storeId,
      lines.map((line) => line.id),
    );
    return lines.map(({ caracteristiques_verre, ...line }) => ({
      ...line,
      quantite_a_commander: Math.max(
        0,
        line.quantite_a_approvisionner -
          (commitments.get(line.id) ?? 0),
      ),
      ...(canViewPrescriptionData
        ? { has_frozen_lens_snapshot: caracteristiques_verre !== null }
        : {}),
    }));
  }

  async createSupplier(
    userId: string,
    storeId: string,
    input: CreateSupplierDto,
  ) {
    await this.authorize(userId, storeId);
    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.fournisseurMagasin.create({
        data: {
          magasin_id: storeId,
          nom: input.nom.trim(),
          telephone: input.telephone?.trim() || null,
          email: input.email?.trim().toLowerCase() || null,
          adresse: input.adresse?.trim() || null,
          notes: input.notes?.trim() || null,
        },
        select: supplierSelect,
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'purchase.supplier_created',
        entityType: 'supplier',
        entityId: supplier.id,
        description: `Fournisseur ${supplier.nom} créé`,
      });
      return supplier;
    });
  }

  async updateSupplier(
    userId: string,
    storeId: string,
    supplierId: string,
    input: UpdateSupplierDto,
  ) {
    await this.authorize(userId, storeId);
    const current = await this.prisma.fournisseurMagasin.findFirst({
      where: { id: supplierId, magasin_id: storeId },
      select: supplierSelect,
    });
    if (!current) throw new NotFoundException('Fournisseur introuvable.');
    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.fournisseurMagasin.update({
        where: { id: supplierId },
        data: {
          ...(input.nom !== undefined ? { nom: input.nom.trim() } : {}),
          ...(input.telephone !== undefined
            ? { telephone: input.telephone.trim() || null }
            : {}),
          ...(input.email !== undefined
            ? { email: input.email.trim().toLowerCase() || null }
            : {}),
          ...(input.adresse !== undefined
            ? { adresse: input.adresse.trim() || null }
            : {}),
          ...(input.notes !== undefined
            ? { notes: input.notes.trim() || null }
            : {}),
          ...(input.est_actif !== undefined
            ? { est_actif: input.est_actif }
            : {}),
        },
        select: supplierSelect,
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'purchase.supplier_updated',
        entityType: 'supplier',
        entityId: supplier.id,
        description: `Fournisseur ${supplier.nom} modifié`,
      });
      return supplier;
    });
  }

  async listPurchaseOrders(
    userId: string,
    storeId: string,
    query: PurchaseOrdersQueryDto,
  ) {
    await this.authorize(userId, storeId);
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    const where: Prisma.CommandeAchatWhereInput = {
      magasin_id: storeId,
      ...(query.status ? { statut: query.status } : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.commandeAchat.findMany({
        where,
        select: purchaseOrderSelect,
        orderBy: [{ cree_le: 'desc' }, { id: 'desc' }],
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.commandeAchat.count({ where }),
    ]);
    return paginated(
      data.map((order) =>
        canViewPrescriptionData ? order : withoutPrescriptionData(order),
      ),
      total,
      query.page,
      query.limit,
    );
  }

  async getPurchaseOrder(
    userId: string,
    storeId: string,
    purchaseOrderId: string,
  ) {
    await this.authorize(userId, storeId);
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    const order = await this.prisma.commandeAchat.findFirst({
      where: { id: purchaseOrderId, magasin_id: storeId },
      select: purchaseOrderSelect,
    });
    if (!order) throw new NotFoundException('Commande fournisseur introuvable.');
    return canViewPrescriptionData ? order : withoutPrescriptionData(order);
  }

  async createPurchaseOrder(
    userId: string,
    storeId: string,
    input: CreatePurchaseOrderDto,
  ) {
    await this.authorize(userId, storeId);
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    if (input.articles.some((line) => line.article_commande_id)) {
      await this.storeAuthorization.requirePermission(
        userId,
        storeId,
        'orders.view',
      );
    }
    const store = await this.activeStore(storeId);
    return this.prisma.$transaction(async (tx) => {
      await this.requireSupplier(tx, storeId, input.fournisseur_id, true);
      const lines = await this.prepareLines(
        tx,
        userId,
        storeId,
        input.articles,
        undefined,
      );
      const orderNumber = `ACH-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
      const order = await tx.commandeAchat.create({
        data: {
          magasin_id: storeId,
          fournisseur_id: input.fournisseur_id,
          cree_par_id: userId,
          numero: orderNumber,
          devise: store.devise,
          date_prevue: input.date_prevue
            ? this.dateOnly(input.date_prevue)
            : null,
          note: input.note?.trim() || null,
          lignes: { create: lines },
        },
        select: { id: true },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'purchase.order_created',
        entityType: 'purchase_order',
        entityId: order.id,
        description: `Commande fournisseur ${orderNumber} créée`,
        after: {
          supplierId: input.fournisseur_id,
          lineCount: lines.length,
        },
      });
      const created = await tx.commandeAchat.findFirstOrThrow({
        where: { id: order.id, magasin_id: storeId },
        select: purchaseOrderSelect,
      });
      return canViewPrescriptionData
        ? created
        : withoutPrescriptionData(created);
    });
  }

  async updatePurchaseOrder(
    userId: string,
    storeId: string,
    purchaseOrderId: string,
    input: UpdatePurchaseOrderDto,
  ) {
    await this.authorize(userId, storeId);
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT "id"
        FROM "commandes_achat"
        WHERE "id" = ${purchaseOrderId}::uuid
          AND "magasin_id" = ${storeId}::uuid
        FOR UPDATE
      `;
      const current = await tx.commandeAchat.findFirst({
        where: {
          id: purchaseOrderId,
          magasin_id: storeId,
          statut: StatutCommandeAchat.BROUILLON,
        },
        select: { id: true, fournisseur_id: true },
      });
      if (!current) {
        throw new ConflictException(
          'Seule une commande fournisseur brouillon peut être modifiée.',
        );
      }
      if (input.articles && !canViewPrescriptionData) {
        const snapshots = await tx.$queryRaw<
          Array<{ contains_prescription_data: boolean }>
        >`
          SELECT EXISTS (
            SELECT 1
            FROM "lignes_commandes_achat"
            WHERE "commande_achat_id" = ${current.id}::uuid
              AND "lens_snapshot" IS NOT NULL
          ) AS "contains_prescription_data"
        `;
        if (snapshots[0]?.contains_prescription_data) {
          throw new ForbiddenException(
            'L’autorisation de consulter les données d’ordonnance est requise pour modifier ces lignes.',
          );
        }
      }
      if (input.fournisseur_id) {
        await this.requireSupplier(tx, storeId, input.fournisseur_id, true);
      }
      if (input.articles?.some((line) => line.article_commande_id)) {
        await this.storeAuthorization.requirePermission(
          userId,
          storeId,
          'orders.view',
        );
      }
      const lines = input.articles
        ? await this.prepareLines(
            tx,
            userId,
            storeId,
            input.articles,
            current.id,
          )
        : undefined;
      await tx.commandeAchat.update({
        where: { id: current.id },
        data: {
          ...(input.fournisseur_id
            ? { fournisseur_id: input.fournisseur_id }
            : {}),
          ...(input.date_prevue !== undefined
            ? {
                date_prevue: input.date_prevue
                  ? this.dateOnly(input.date_prevue)
                  : null,
              }
            : {}),
          ...(input.note !== undefined
            ? { note: input.note.trim() || null }
            : {}),
          ...(lines
            ? {
                lignes: {
                  deleteMany: {},
                  create: lines,
                },
              }
            : {}),
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'purchase.order_updated',
        entityType: 'purchase_order',
        entityId: current.id,
        description: 'Commande fournisseur brouillon modifiée',
      });
      const updated = await tx.commandeAchat.findFirstOrThrow({
        where: { id: current.id, magasin_id: storeId },
        select: purchaseOrderSelect,
      });
      return canViewPrescriptionData
        ? updated
        : withoutPrescriptionData(updated);
    });
  }

  async sendPurchaseOrder(
    userId: string,
    storeId: string,
    purchaseOrderId: string,
  ) {
    await this.authorize(userId, storeId);
    return this.changePurchaseOrderStatus(
      userId,
      storeId,
      purchaseOrderId,
      StatutCommandeAchat.BROUILLON,
      StatutCommandeAchat.ENVOYEE,
      'purchase.order_sent',
    );
  }

  async cancelPurchaseOrder(
    userId: string,
    storeId: string,
    purchaseOrderId: string,
  ) {
    await this.authorize(userId, storeId);
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT "id"
        FROM "commandes_achat"
        WHERE "id" = ${purchaseOrderId}::uuid
          AND "magasin_id" = ${storeId}::uuid
        FOR UPDATE
      `;
      const order = await tx.commandeAchat.findFirst({
        where: {
          id: purchaseOrderId,
          magasin_id: storeId,
          statut: {
            in: [
              StatutCommandeAchat.BROUILLON,
              StatutCommandeAchat.ENVOYEE,
              StatutCommandeAchat.PARTIELLEMENT_RECUE,
            ],
          },
        },
        select: { id: true, statut: true, numero: true },
      });
      if (!order) {
        throw new ConflictException(
          'Cette commande fournisseur ne peut plus être annulée.',
        );
      }
      await tx.commandeAchat.update({
        where: { id: order.id },
        data: { statut: StatutCommandeAchat.ANNULEE },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'purchase.order_cancelled',
        entityType: 'purchase_order',
        entityId: order.id,
        description: `Commande fournisseur ${order.numero} annulée`,
        before: { status: order.statut },
        after: { status: StatutCommandeAchat.ANNULEE },
      });
      const cancelled = await tx.commandeAchat.findFirstOrThrow({
        where: { id: order.id, magasin_id: storeId },
        select: purchaseOrderSelect,
      });
      return canViewPrescriptionData
        ? cancelled
        : withoutPrescriptionData(cancelled);
    });
  }

  async receivePurchaseOrder(
    userId: string,
    storeId: string,
    purchaseOrderId: string,
    input: ReceivePurchaseOrderDto,
  ) {
    await this.authorize(userId, storeId);
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    const lineIds = input.articles.map(({ ligne_id }) => ligne_id);
    if (new Set(lineIds).size !== lineIds.length) {
      throw new BadRequestException(
        'Chaque ligne ne peut apparaître qu’une seule fois par réception.',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "commandes_achat"
          WHERE "id" = ${purchaseOrderId}::uuid
            AND "magasin_id" = ${storeId}::uuid
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException('Commande fournisseur introuvable.');
        }
        const existingReceipt = await tx.receptionCommandeAchat.findUnique({
          where: {
            commande_achat_id_cle_idempotence: {
              commande_achat_id: purchaseOrderId,
              cle_idempotence: input.cle_idempotence,
            },
          },
          select: { id: true },
        });
        if (existingReceipt) {
          const existingOrder = await tx.commandeAchat.findFirstOrThrow({
            where: { id: purchaseOrderId, magasin_id: storeId },
            select: purchaseOrderSelect,
          });
          return canViewPrescriptionData
            ? existingOrder
            : withoutPrescriptionData(existingOrder);
        }

        const order = await tx.commandeAchat.findFirst({
          where: {
            id: purchaseOrderId,
            magasin_id: storeId,
            statut: {
              in: [
                StatutCommandeAchat.ENVOYEE,
                StatutCommandeAchat.PARTIELLEMENT_RECUE,
              ],
            },
          },
          select: {
            id: true,
            numero: true,
            lignes: {
              select: {
                id: true,
                stock_id: true,
                article_commande_id: true,
                quantite_commandee: true,
                quantite_recue: true,
                prix_achat_unitaire: true,
              },
            },
          },
        });
        if (!order) {
          throw new ConflictException(
            'Seule une commande fournisseur envoyée ou partiellement reçue peut être réceptionnée.',
          );
        }
        const linesById = new Map(order.lignes.map((line) => [line.id, line]));
        const receipt = await tx.receptionCommandeAchat.create({
          data: {
            commande_achat_id: order.id,
            recu_par_id: userId,
            cle_idempotence: input.cle_idempotence,
          },
          select: { id: true },
        });
        const affectedOrderIds = new Set<string>();

        const requestedLines = [...input.articles].sort((left, right) => {
          const leftStockId = linesById.get(left.ligne_id)?.stock_id ?? '';
          const rightStockId = linesById.get(right.ligne_id)?.stock_id ?? '';
          return leftStockId.localeCompare(rightStockId);
        });
        for (const requestedLine of requestedLines) {
          const line = linesById.get(requestedLine.ligne_id);
          if (!line) {
            throw new NotFoundException(
              'Une ligne de réception n’appartient pas à cette commande fournisseur.',
            );
          }
          if (
            line.quantite_recue + requestedLine.quantite >
            line.quantite_commandee
          ) {
            throw new ConflictException(
              'La quantité réceptionnée dépasse la quantité commandée.',
            );
          }

          await this.stockService.recevoirDansTransaction(tx, {
            userId,
            storeId,
            stockId: line.stock_id,
            quantity: requestedLine.quantite,
            unitCost: line.prix_achat_unitaire.toString(),
            reference: order.numero,
            note: `Réception de la commande fournisseur ${order.numero}`,
          });
          const updatedLine = await tx.ligneCommandeAchat.updateMany({
            where: {
              id: line.id,
              commande_achat_id: order.id,
              quantite_recue: line.quantite_recue,
            },
            data: { quantite_recue: { increment: requestedLine.quantite } },
          });
          if (updatedLine.count !== 1) {
            throw new ConflictException(
              'La ligne de commande fournisseur a changé. Rechargez la page.',
            );
          }
          await tx.ligneReceptionCommandeAchat.create({
            data: {
              reception_id: receipt.id,
              ligne_commande_achat_id: line.id,
              quantite: requestedLine.quantite,
            },
          });

          if (!line.article_commande_id) continue;
          const saleLine = await tx.articleCommande.findFirst({
            where: {
              id: line.article_commande_id,
              stock_id: line.stock_id,
              order: {
                is: {
                  magasin_id: storeId,
                  canal_vente: CanalVenteCommande.COMPTOIR,
                  statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
                },
              },
            },
            select: {
              id: true,
              commande_id: true,
              quantite_a_approvisionner: true,
            },
          });
          if (!saleLine || saleLine.quantite_a_approvisionner < 1) continue;

          const allocate = Math.min(
            requestedLine.quantite,
            saleLine.quantite_a_approvisionner,
          );
          await this.stockService.reserverDansTransaction(tx, {
            userId,
            storeId,
            stockId: line.stock_id,
            quantity: allocate,
            reference: await this.saleOrderNumber(tx, saleLine.commande_id),
            note: 'Réservation après réception fournisseur pour commande client',
          });
          const updatedSaleLine = await tx.articleCommande.updateMany({
            where: {
              id: saleLine.id,
              quantite_a_approvisionner: saleLine.quantite_a_approvisionner,
            },
            data: {
              quantite_a_approvisionner: { decrement: allocate },
            },
          });
          if (updatedSaleLine.count !== 1) {
            throw new ConflictException(
              'La demande d’approvisionnement client a changé. Réessayez la réception.',
            );
          }
          affectedOrderIds.add(saleLine.commande_id);
        }

        const allLines = await tx.ligneCommandeAchat.findMany({
          where: { commande_achat_id: order.id },
          select: { quantite_commandee: true, quantite_recue: true },
        });
        const allReceived = allLines.every(
          (line) => line.quantite_recue === line.quantite_commandee,
        );
        const nextPurchaseStatus = allReceived
          ? StatutCommandeAchat.RECUE
          : StatutCommandeAchat.PARTIELLEMENT_RECUE;
        await tx.commandeAchat.update({
          where: { id: order.id },
          data: {
            statut: nextPurchaseStatus,
            ...(allReceived ? { recue_le: new Date() } : {}),
          },
        });

        for (const saleOrderId of affectedOrderIds) {
          const pendingLines = await tx.articleCommande.count({
            where: {
              commande_id: saleOrderId,
              quantite_a_approvisionner: { gt: 0 },
            },
          });
          if (pendingLines > 0) continue;
          const changed = await tx.commande.updateMany({
            where: {
              id: saleOrderId,
              magasin_id: storeId,
              statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
            },
            data: { statut: StatutCommande.CONFIRME },
          });
          if (changed.count !== 1) continue;
          await tx.historiqueStatutCommande.create({
            data: {
              commande_id: saleOrderId,
              statut_precedent: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
              statut_suivant: StatutCommande.CONFIRME,
              note: 'Les articles manquants ont été réceptionnés et réservés.',
              modifie_par_id: userId,
            },
          });
          await this.audit.record(tx, {
            storeId,
            actorId: userId,
            action: 'order.status_changed',
            entityType: 'order',
            entityId: saleOrderId,
            description: 'Commande client confirmée après réception fournisseur',
            before: {
              status: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
            },
            after: { status: StatutCommande.CONFIRME },
          });
        }

        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'purchase.order_received',
          entityType: 'purchase_order',
          entityId: order.id,
          description: `Réception enregistrée pour la commande fournisseur ${order.numero}`,
          after: {
            status: nextPurchaseStatus,
            lineCount: input.articles.length,
          },
        });
        const received = await tx.commandeAchat.findFirstOrThrow({
          where: { id: order.id, magasin_id: storeId },
          select: purchaseOrderSelect,
        });
        return canViewPrescriptionData
          ? received
          : withoutPrescriptionData(received);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existingReceipt = await this.prisma.receptionCommandeAchat.findUnique({
          where: {
            commande_achat_id_cle_idempotence: {
              commande_achat_id: purchaseOrderId,
              cle_idempotence: input.cle_idempotence,
            },
          },
          select: { id: true },
        });
        if (existingReceipt) {
          return this.getPurchaseOrder(userId, storeId, purchaseOrderId);
        }
      }
      throw error;
    }
  }

  private async prepareLines(
    tx: Prisma.TransactionClient,
    userId: string,
    storeId: string,
    input: CreatePurchaseOrderDto['articles'],
    excludePurchaseOrderId?: string,
  ): Promise<Prisma.LigneCommandeAchatCreateWithoutCommande_achatInput[]> {
    const stockIds = [...new Set(input.map((line) => line.stock_id))];
    const stocks = await tx.stock.findMany({
      where: {
        id: { in: stockIds },
        location: { magasin_id: storeId, est_actif: true },
      },
      select: {
        id: true,
        type_article: true,
        conception_verre: true,
        traitement_verre: true,
      },
    });
    if (stocks.length !== stockIds.length) {
      throw new NotFoundException(
        'Un article de la commande ne correspond pas à un stock actif de cette boutique.',
      );
    }

    const saleLineIds = input.flatMap((line) =>
      line.article_commande_id ? [line.article_commande_id] : [],
    );
    if (new Set(saleLineIds).size !== saleLineIds.length) {
      throw new BadRequestException(
        'Une ligne de commande client ne peut être liée qu’une seule fois.',
      );
    }
    for (const saleLineId of [...saleLineIds].sort()) {
      await tx.$queryRaw`
        SELECT sale_lines."id"
        FROM "articles_commande" AS sale_lines
        INNER JOIN "commandes" AS orders
          ON orders."id" = sale_lines."order_id"
        WHERE sale_lines."id" = ${saleLineId}::uuid
          AND orders."magasin_id" = ${storeId}::uuid
        FOR UPDATE OF sale_lines
      `;
    }
    const saleLines = saleLineIds.length
      ? await tx.articleCommande.findMany({
          where: {
            id: { in: saleLineIds },
            quantite_a_approvisionner: { gt: 0 },
            order: {
              is: {
                magasin_id: storeId,
                canal_vente: CanalVenteCommande.COMPTOIR,
                statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
              },
            },
          },
          select: {
            id: true,
            stock_id: true,
            quantite_a_approvisionner: true,
            ordonnance_id: true,
            caracteristiques_verre: true,
            options_techniques_verre: true,
          },
        })
      : [];
    if (saleLines.length !== saleLineIds.length) {
      throw new BadRequestException(
        'Chaque lien doit viser une ligne client en attente d’approvisionnement dans cette boutique.',
      );
    }
    if (saleLineIds.length > 0) {
      const commitments = await this.committedPurchaseQuantities(
        tx,
        storeId,
        saleLineIds,
        excludePurchaseOrderId,
      );
      const currentReservations = excludePurchaseOrderId
        ? await tx.ligneCommandeAchat.findMany({
            where: {
              commande_achat_id: excludePurchaseOrderId,
              article_commande_id: { in: saleLineIds },
              commande_client_annulee_le: null,
            },
            select: {
              article_commande_id: true,
              quantite_commandee: true,
              quantite_recue: true,
            },
          })
        : [];
      const currentQuantities = new Map<string, number>();
      for (const reservation of currentReservations) {
        if (!reservation.article_commande_id) continue;
        const outstanding = Math.max(
          0,
          reservation.quantite_commandee - reservation.quantite_recue,
        );
        currentQuantities.set(
          reservation.article_commande_id,
          (currentQuantities.get(reservation.article_commande_id) ?? 0) +
            outstanding,
        );
      }
      for (const line of input) {
        if (!line.article_commande_id) continue;
        const saleLine = saleLines.find(
          (candidate) => candidate.id === line.article_commande_id,
        );
        if (!saleLine) continue;
        const available = Math.max(
          0,
          saleLine.quantite_a_approvisionner -
            (commitments.get(saleLine.id) ?? 0),
        );
        const currentQuantity = currentQuantities.get(saleLine.id) ?? 0;
        const maximum = Math.max(available, currentQuantity);
        if (line.quantite_commandee > maximum) {
          throw new ConflictException(
            `La quantité demandée dépasse le reliquat disponible pour la ligne client (${maximum} unité(s) maximum).`,
          );
        }
      }
    }
    const stocksById = new Map(stocks.map((stock) => [stock.id, stock]));
    const saleLinesById = new Map(saleLines.map((line) => [line.id, line]));
    for (const line of input) {
      const duplicateEye = line.caracteristiques_verre?.yeux.some(
        (eye, index, eyes) =>
          eyes.findIndex((candidate) => candidate.cote === eye.cote) !== index,
      );
      if (duplicateEye) {
        throw new BadRequestException(
          'Les caractéristiques doivent contenir au plus un œil droit et un œil gauche.',
        );
      }
      const duplicateTechnicalEye =
        line.options_techniques_verre?.yeux.some(
          (eye, index, eyes) =>
            eyes.findIndex((candidate) => candidate.cote === eye.cote) !==
            index,
        );
      if (duplicateTechnicalEye) {
        throw new BadRequestException(
          'Les options techniques doivent contenir au plus un œil droit et un œil gauche.',
        );
      }
      if (
        line.caracteristiques_verre &&
        stocksById.get(line.stock_id)?.type_article !== TypeArticleStock.VERRE_VUE
      ) {
        throw new BadRequestException(
          'Les caractéristiques d’ordonnance ne peuvent être liées qu’à des verres de vue.',
        );
      }
    }

    const requiresPrescriptionPermission =
      input.some((line) => Boolean(line.caracteristiques_verre)) ||
      saleLines.some(
        (line) =>
          line.ordonnance_id !== null &&
          line.stock_id !== null &&
          stocksById.get(line.stock_id)?.type_article ===
            TypeArticleStock.VERRE_VUE,
      );
    if (requiresPrescriptionPermission) {
      await this.storeAuthorization.requirePermission(
        userId,
        storeId,
        'inventory.view_prescription_data',
      );
    }

    const prescriptionSaleLineIds = saleLines
      .filter(
        (line) =>
          line.ordonnance_id !== null &&
          line.caracteristiques_verre === null &&
          line.stock_id !== null &&
          stocksById.get(line.stock_id)?.type_article ===
            TypeArticleStock.VERRE_VUE,
      )
      .map((line) => line.id);
    const prescriptionLines = prescriptionSaleLineIds.length > 0
      ? await tx.articleCommande.findMany({
          where: {
            id: { in: prescriptionSaleLineIds },
            ordonnance_id: { not: null },
            order: {
              is: {
                magasin_id: storeId,
                canal_vente: CanalVenteCommande.COMPTOIR,
                statut: StatutCommande.EN_ATTENTE_APPROVISIONNEMENT,
              },
            },
          },
          select: {
            id: true,
            prescription: {
              select: {
                yeux: {
                  select: {
                    cote: true,
                    sphere: true,
                    cylindre: true,
                    axe: true,
                    addition: true,
                    prisme: true,
                    base: true,
                    ecart_pupillaire: true,
                  },
                },
              },
            },
          },
        })
      : [];
    const prescriptionsByLineId = new Map(
      prescriptionLines.flatMap((line) =>
        line.prescription
          ? [[line.id, line.prescription.yeux] as const]
          : [],
      ),
    );
    return input.map((line) => {
      const data: Prisma.LigneCommandeAchatCreateWithoutCommande_achatInput = {
        stock: { connect: { id: line.stock_id } },
        quantite_commandee: line.quantite_commandee,
        prix_achat_unitaire: new Prisma.Decimal(line.prix_achat_unitaire),
      };
      const stock = stocksById.get(line.stock_id);
      const linkedSaleLine = line.article_commande_id
        ? saleLinesById.get(line.article_commande_id)
        : undefined;
      const frozenSnapshot = linkedSaleLine
        ? lensSnapshotFromStored(linkedSaleLine.caracteristiques_verre)
        : undefined;
      if (frozenSnapshot && line.caracteristiques_verre) {
        throw new BadRequestException(
          'Les caractéristiques d’une ligne liée à une commande client sont figées et ne peuvent pas être ressaisies.',
        );
      }
      const prescriptionEyes = line.article_commande_id
        ? prescriptionsByLineId.get(line.article_commande_id)
        : undefined;
      const prescribedSnapshot =
        stock?.type_article === TypeArticleStock.VERRE_VUE &&
        prescriptionEyes?.length
          ? prescriptionSnapshot(prescriptionEyes)
          : undefined;
      const manualSnapshot = line.caracteristiques_verre
        ? lensSnapshotFromDto(line.caracteristiques_verre)
        : undefined;
      const snapshot =
        frozenSnapshot ??
        (prescribedSnapshot && manualSnapshot
          ? mergeLensSnapshots(prescribedSnapshot, manualSnapshot)
          : manualSnapshot ?? prescribedSnapshot);
      const medicalSnapshot = medicalOnlySnapshot(snapshot);
      if (medicalSnapshot) {
        data.caracteristiques_verre =
          toPrismaLensSnapshot(medicalSnapshot);
      }
      const saleLineLegacyOptions = linkedSaleLine
        ? technicalOptionsFromLegacySnapshot(
            linkedSaleLine.caracteristiques_verre,
          )
        : undefined;
      const sourceTechnicalOptions =
        technicalOptionsFromStored(
          linkedSaleLine?.options_techniques_verre ?? null,
        ) ?? saleLineLegacyOptions;
      const defaultTechnicalOptions = mergeTechnicalOptions(
        technicalOptionsFromStock(stock ?? {
          conception_verre: null,
          traitement_verre: null,
        }),
        sourceTechnicalOptions,
      );
      const legacyLineOptions = technicalOptionsFromLegacySnapshot(
        line.caracteristiques_verre,
      );
      const technicalOptions = mergeTechnicalOptions(
        defaultTechnicalOptions,
        legacyLineOptions,
      );
      const explicitTechnicalOptions = line.options_techniques_verre
        ? technicalOptionsFromDto(line.options_techniques_verre)
        : undefined;
      const finalTechnicalOptions =
        explicitTechnicalOptions ?? technicalOptions;
      if (finalTechnicalOptions) {
        data.options_techniques_verre = toPrismaTechnicalOptions(
          finalTechnicalOptions,
        );
      }
      if (line.article_commande_id) {
        const saleLine = saleLinesById.get(line.article_commande_id);
        if (saleLine?.stock_id !== line.stock_id) {
          throw new BadRequestException(
            'L’article commandé au fournisseur doit correspondre à la ligne client.',
          );
        }
        data.article_commande = {
          connect: { id: line.article_commande_id },
        };
      }
      return data;
    });
  }

  private async committedPurchaseQuantities(
    client: Prisma.TransactionClient | PrismaService,
    storeId: string,
    saleLineIds: string[],
    excludePurchaseOrderId?: string,
  ) {
    if (saleLineIds.length === 0) return new Map<string, number>();
    const reservations = await client.ligneCommandeAchat.findMany({
      where: {
        article_commande_id: { in: saleLineIds },
        commande_client_annulee_le: null,
        commande_achat: {
          is: {
            magasin_id: storeId,
            statut: {
              in: [
                StatutCommandeAchat.BROUILLON,
                StatutCommandeAchat.ENVOYEE,
                StatutCommandeAchat.PARTIELLEMENT_RECUE,
              ],
            },
            ...(excludePurchaseOrderId
              ? { id: { not: excludePurchaseOrderId } }
              : {}),
          },
        },
      },
      select: {
        article_commande_id: true,
        quantite_commandee: true,
        quantite_recue: true,
      },
    });
    const quantities = new Map<string, number>();
    for (const reservation of reservations) {
      if (!reservation.article_commande_id) continue;
      const outstanding = Math.max(
        0,
        reservation.quantite_commandee - reservation.quantite_recue,
      );
      quantities.set(
        reservation.article_commande_id,
        (quantities.get(reservation.article_commande_id) ?? 0) +
          outstanding,
      );
    }
    return quantities;
  }

  private async requireSupplier(
    tx: Prisma.TransactionClient,
    storeId: string,
    supplierId: string,
    requireActive: boolean,
  ) {
    const supplier = await tx.fournisseurMagasin.findFirst({
      where: {
        id: supplierId,
        magasin_id: storeId,
        ...(requireActive ? { est_actif: true } : {}),
      },
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException('Fournisseur introuvable.');
    return supplier;
  }

  private async activeStore(storeId: string) {
    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        statut: StatutMagasin.ACTIVE,
        supprime_le: null,
      },
      select: { devise: true },
    });
    if (!store) throw new NotFoundException('Boutique introuvable.');
    return store;
  }

  private async saleOrderNumber(
    tx: Prisma.TransactionClient,
    saleOrderId: string,
  ) {
    const order = await tx.commande.findUnique({
      where: { id: saleOrderId },
      select: { numero_commande: true },
    });
    if (!order) throw new NotFoundException('Commande client introuvable.');
    return order.numero_commande;
  }

  private async changePurchaseOrderStatus(
    userId: string,
    storeId: string,
    purchaseOrderId: string,
    expected: StatutCommandeAchat,
    next: StatutCommandeAchat,
    action: string,
  ) {
    const canViewPrescriptionData = await this.canViewPrescriptionData(
      userId,
      storeId,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT "id"
        FROM "commandes_achat"
        WHERE "id" = ${purchaseOrderId}::uuid
          AND "magasin_id" = ${storeId}::uuid
        FOR UPDATE
      `;
      const order = await tx.commandeAchat.findFirst({
        where: {
          id: purchaseOrderId,
          magasin_id: storeId,
          statut: expected,
        },
        select: { id: true, numero: true },
      });
      if (!order) {
        throw new ConflictException(
          'Seule une commande fournisseur brouillon peut être envoyée.',
        );
      }
      await tx.commandeAchat.update({
        where: { id: order.id },
        data: {
          statut: next,
          ...(next === StatutCommandeAchat.ENVOYEE
            ? { envoyee_le: new Date() }
            : {}),
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action,
        entityType: 'purchase_order',
        entityId: order.id,
        description: `Commande fournisseur ${order.numero} envoyée`,
        after: { status: next },
      });
      const updated = await tx.commandeAchat.findFirstOrThrow({
        where: { id: order.id, magasin_id: storeId },
        select: purchaseOrderSelect,
      });
      return canViewPrescriptionData
        ? updated
        : withoutPrescriptionData(updated);
    });
  }

  private async canViewPrescriptionData(
    userId: string,
    storeId: string,
  ): Promise<boolean> {
    const membership = await this.storeAuthorization.requireActiveMembership(
      userId,
      storeId,
    );
    return this.storeAuthorization
      .effectivePermissions(membership)
      .has('inventory.view_prescription_data');
  }

  private dateOnly(value: string) {
    const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('La date prévue est invalide.');
    }
    return date;
  }

  private authorize(userId: string, storeId: string) {
    return this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'inventory.manage_purchase_orders',
    ).then(() =>
      this.storeAuthorization.requirePermission(
        userId,
        storeId,
        'inventory.view',
      ),
    );
  }
}
