import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StatutAnnonce, TypeMouvementStock } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';

const stockMutationSelect = {
  id: true,
  emplacement_id: true,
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
  quantite_disponible: true,
  quantite_reservee: true,
  seuil_reapprovisionnement: true,
  prix_vente: true,
  prix_achat: true,
  est_publie: true,
} satisfies Prisma.StockSelect;

type LockedStock = Prisma.StockGetPayload<{
  select: typeof stockMutationSelect;
}>;

interface MovementInput {
  userId: string;
  storeId: string;
  stockId: string;
  quantity: number;
  reference?: string;
  note?: string;
  unitCost?: string | Prisma.Decimal | null;
}

@Injectable()
export class StockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  recevoir(
    userId: string,
    storeId: string,
    stockId: string,
    quantity: number,
    unitCost?: string,
    reference?: string,
    note?: string,
  ) {
    this.requirePositiveQuantity(quantity);
    this.validateUnitCost(unitCost);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.recevoirDansTransaction(tx, {
        userId,
        storeId,
        stockId,
        quantity,
        unitCost,
        reference,
        note,
      }),
    );
  }

  reserver(
    userId: string,
    storeId: string,
    stockId: string,
    quantity: number,
    reference: string,
  ) {
    this.requirePositiveQuantity(quantity);
    this.requireReference(reference);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.reserverDansTransaction(tx, {
        userId,
        storeId,
        stockId,
        quantity,
        reference,
      }),
    );
  }

  liberer(
    userId: string,
    storeId: string,
    stockId: string,
    quantity: number,
    reference: string,
    note?: string,
  ) {
    this.requirePositiveQuantity(quantity);
    this.requireReference(reference);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.libererDansTransaction(tx, {
        userId,
        storeId,
        stockId,
        quantity,
        reference,
        note,
      }),
    );
  }

  vendre(
    userId: string,
    storeId: string,
    stockId: string,
    quantity: number,
    reference: string,
    note?: string,
  ) {
    this.requirePositiveQuantity(quantity);
    this.requireReference(reference);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.vendreDansTransaction(tx, {
        userId,
        storeId,
        stockId,
        quantity,
        reference,
        note,
      }),
    );
  }

  retourner(
    userId: string,
    storeId: string,
    stockId: string,
    quantity: number,
    reference?: string,
    note?: string,
  ) {
    this.requirePositiveQuantity(quantity);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.retournerDansTransaction(tx, {
        userId,
        storeId,
        stockId,
        quantity,
        reference,
        note,
      }),
    );
  }

  ajuster(
    userId: string,
    storeId: string,
    stockId: string,
    newQuantity: number,
    note: string,
    expectedQuantity?: number,
  ) {
    if (!Number.isInteger(newQuantity) || newQuantity < 0) {
      throw new BadRequestException('La nouvelle quantité doit être un entier positif ou nul.');
    }
    this.requireNote(note);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.ajusterDansTransaction(
        tx,
        userId,
        storeId,
        stockId,
        newQuantity,
        note,
        expectedQuantity,
      ),
    );
  }

  ajusterDelta(
    userId: string,
    storeId: string,
    stockId: string,
    delta: number,
    note: string,
    expectedQuantity?: number,
  ) {
    if (!Number.isInteger(delta) || delta === 0) {
      throw new BadRequestException('La variation doit être un entier non nul.');
    }
    this.requireNote(note);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.ajusterDeltaDansTransaction(
        tx,
        userId,
        storeId,
        stockId,
        delta,
        note,
        expectedQuantity,
      ),
    );
  }

  endommager(
    userId: string,
    storeId: string,
    stockId: string,
    quantity: number,
    note: string,
    reference?: string,
  ) {
    this.requirePositiveQuantity(quantity);
    this.requireNote(note);
    return this.runAuthorized(userId, storeId, 'inventory.adjust_stock', (tx) =>
      this.endommagerDansTransaction(tx, {
        userId,
        storeId,
        stockId,
        quantity,
        reference,
        note,
      }),
    );
  }

  async transferer(
    userId: string,
    storeId: string,
    sourceStockId: string,
    destinationLocationId: string,
    quantity: number,
  ) {
    this.requirePositiveQuantity(quantity);
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'inventory.adjust_stock',
    );
    return this.prisma.$transaction(async (tx) => {
      const sourceLocation = await tx.stock.findFirst({
        where: { id: sourceStockId, location: { magasin_id: storeId } },
        select: { emplacement_id: true },
      });
      if (!sourceLocation) {
        throw new NotFoundException('Enregistrement de stock introuvable.');
      }
      if (sourceLocation.emplacement_id === destinationLocationId) {
        throw new BadRequestException('Choisissez un emplacement différent du stock source.');
      }

      const locationIds = [
        sourceLocation.emplacement_id,
        destinationLocationId,
      ].sort();
      for (const locationId of locationIds) {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "emplacements_stock"
          WHERE "id" = ${locationId}::uuid
            AND "magasin_id" = ${storeId}::uuid
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException('Emplacement introuvable dans cette boutique.');
        }
      }
      const destinationLocation = await tx.emplacementMagasin.findFirst({
        where: {
          id: destinationLocationId,
          magasin_id: storeId,
          est_actif: true,
        },
        select: { id: true },
      });
      if (!destinationLocation) {
        throw new NotFoundException('L’emplacement de destination est introuvable ou inactif.');
      }

      const source = await this.lockStock(tx, storeId, sourceStockId);
      let destination = await this.findDestinationStock(
        tx,
        source,
        destinationLocationId,
        storeId,
      );
      if (destination) {
        destination = await this.lockStock(tx, storeId, destination.id);
      } else {
        destination = await tx.stock.create({
          data: this.cloneStockForLocation(source, destinationLocationId),
          select: stockMutationSelect,
        });
      }

      if (
        source.quantite_disponible - source.quantite_reservee <
        quantity
      ) {
        throw new ConflictException(
          'Le stock non réservé est insuffisant pour effectuer le transfert.',
        );
      }

      const reference = `TR-${randomUUID()}`;
      const unitCost = source.prix_achat;
      const destinationCost = this.weightedAverageCost(
        destination.prix_achat,
        destination.quantite_disponible,
        unitCost,
        quantity,
      );
      const outbound = await this.writeMovement(tx, {
        stock: source,
        userId,
        storeId,
        type: TypeMouvementStock.TRANSFERT_SORTANT,
        quantity,
        quantityOnHand: source.quantite_disponible - quantity,
        quantityReserved: source.quantite_reservee,
        reference,
        note: `Transfert vers ${destinationLocationId}`,
        unitCost,
      });
      const inbound = await this.writeMovement(tx, {
        stock: destination,
        userId,
        storeId,
        type: TypeMouvementStock.TRANSFERT_ENTRANT,
        quantity,
        quantityOnHand: destination.quantite_disponible + quantity,
        quantityReserved: destination.quantite_reservee,
        reference,
        note: `Transfert depuis ${source.emplacement_id}`,
        unitCost,
        purchasePrice: destinationCost,
      });
      await this.synchronizeListingAvailability(tx, storeId, source.storeListingVariantId);
      return { outbound, inbound };
    });
  }

  async recevoirDansTransaction(
    tx: Prisma.TransactionClient,
    input: MovementInput,
  ) {
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    const unitCost = this.toDecimal(input.unitCost);
    const purchasePrice = this.weightedAverageCost(
      stock.prix_achat,
      stock.quantite_disponible,
      unitCost,
      input.quantity,
    );
    return this.writeMovement(tx, {
      stock,
      userId: input.userId,
      storeId: input.storeId,
      type: TypeMouvementStock.RECEPTION,
      quantity: input.quantity,
      quantityOnHand: stock.quantite_disponible + input.quantity,
      quantityReserved: stock.quantite_reservee,
      reference: input.reference,
      note: input.note,
      unitCost,
      purchasePrice,
    });
  }

  async synchroniserQuantiteDansTransaction(
    tx: Prisma.TransactionClient,
    input: Omit<MovementInput, 'quantity'> & { newQuantity: number },
  ) {
    if (!Number.isInteger(input.newQuantity) || input.newQuantity < 0) {
      throw new BadRequestException('La nouvelle quantité doit être un entier positif ou nul.');
    }
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    if (input.newQuantity === stock.quantite_disponible) return null;
    if (input.newQuantity > stock.quantite_disponible) {
      return this.recevoirDansTransaction(tx, {
        ...input,
        quantity: input.newQuantity - stock.quantite_disponible,
      });
    }
    return this.ajusterDansTransaction(
      tx,
      input.userId,
      input.storeId,
      input.stockId,
      input.newQuantity,
      input.note ?? 'Mise à jour de quantité par import CSV',
    );
  }

  async reserverDansTransaction(
    tx: Prisma.TransactionClient,
    input: MovementInput,
  ) {
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    const available = stock.quantite_disponible - stock.quantite_reservee;
    if (available < input.quantity) {
      throw new ConflictException('Le stock disponible est insuffisant pour effectuer la réservation.');
    }
    return this.writeMovement(tx, {
      stock,
      userId: input.userId,
      storeId: input.storeId,
      type: TypeMouvementStock.RESERVE,
      quantity: input.quantity,
      quantityOnHand: stock.quantite_disponible,
      quantityReserved: stock.quantite_reservee + input.quantity,
      reference: input.reference,
      note: input.note,
    });
  }

  async libererDansTransaction(
    tx: Prisma.TransactionClient,
    input: MovementInput,
  ) {
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    if (stock.quantite_reservee < input.quantity) {
      throw new ConflictException('La quantité libérée ne peut pas dépasser la quantité réservée.');
    }
    return this.writeMovement(tx, {
      stock,
      userId: input.userId,
      storeId: input.storeId,
      type: TypeMouvementStock.LIBERE,
      quantity: input.quantity,
      quantityOnHand: stock.quantite_disponible,
      quantityReserved: stock.quantite_reservee - input.quantity,
      reference: input.reference,
      note: input.note,
    });
  }

  async vendreDansTransaction(
    tx: Prisma.TransactionClient,
    input: MovementInput,
  ) {
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    if (
      stock.quantite_reservee < input.quantity ||
      stock.quantite_disponible < input.quantity
    ) {
      throw new ConflictException('La quantité réservée est insuffisante pour enregistrer la vente.');
    }
    return this.writeMovement(tx, {
      stock,
      userId: input.userId,
      storeId: input.storeId,
      type: TypeMouvementStock.VENTE,
      quantity: input.quantity,
      quantityOnHand: stock.quantite_disponible - input.quantity,
      quantityReserved: stock.quantite_reservee - input.quantity,
      reference: input.reference,
      note: input.note,
      unitCost: stock.prix_achat,
    });
  }

  async retournerDansTransaction(
    tx: Prisma.TransactionClient,
    input: MovementInput,
  ) {
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    return this.writeMovement(tx, {
      stock,
      userId: input.userId,
      storeId: input.storeId,
      type: TypeMouvementStock.RETOUR,
      quantity: input.quantity,
      quantityOnHand: stock.quantite_disponible + input.quantity,
      quantityReserved: stock.quantite_reservee,
      reference: input.reference,
      note: input.note,
      unitCost: stock.prix_achat,
    });
  }

  async ajusterDansTransaction(
    tx: Prisma.TransactionClient,
    userId: string,
    storeId: string,
    stockId: string,
    newQuantity: number,
    note: string,
    expectedQuantity?: number,
  ) {
    const stock = await this.lockStock(tx, storeId, stockId);
    if (
      expectedQuantity !== undefined &&
      stock.quantite_disponible !== expectedQuantity
    ) {
      throw new ConflictException(
        'Le stock a changé depuis la préparation de la proposition. Rechargez la page et réessayez.',
      );
    }
    if (newQuantity < stock.quantite_reservee) {
      throw new ConflictException(
        'La quantité ne peut pas être inférieure à la quantité réservée.',
      );
    }
    const delta = newQuantity - stock.quantite_disponible;
    if (delta === 0) {
      throw new ConflictException('La nouvelle quantité est identique à la quantité actuelle.');
    }
    return this.writeMovement(tx, {
      stock,
      userId,
      storeId,
      type: TypeMouvementStock.AJUSTEMENT,
      quantity: Math.abs(delta),
      quantityOnHand: newQuantity,
      quantityReserved: stock.quantite_reservee,
      note,
      unitCost: stock.prix_achat,
    });
  }

  async ajusterDeltaDansTransaction(
    tx: Prisma.TransactionClient,
    userId: string,
    storeId: string,
    stockId: string,
    delta: number,
    note: string,
    expectedQuantity?: number,
  ) {
    const stock = await this.lockStock(tx, storeId, stockId);
    const newQuantity = stock.quantite_disponible + delta;
    if (
      expectedQuantity !== undefined &&
      stock.quantite_disponible !== expectedQuantity
    ) {
      throw new ConflictException(
        'Le stock a changé depuis la préparation de la proposition. Rechargez la page et réessayez.',
      );
    }
    if (newQuantity < stock.quantite_reservee) {
      throw new ConflictException(
        'La quantité ne peut pas être inférieure à la quantité réservée.',
      );
    }
    return this.writeMovement(tx, {
      stock,
      userId,
      storeId,
      type: TypeMouvementStock.AJUSTEMENT,
      quantity: Math.abs(delta),
      quantityOnHand: newQuantity,
      quantityReserved: stock.quantite_reservee,
      note,
      unitCost: stock.prix_achat,
    });
  }

  async endommagerDansTransaction(
    tx: Prisma.TransactionClient,
    input: MovementInput,
  ) {
    const stock = await this.lockStock(tx, input.storeId, input.stockId);
    const available = stock.quantite_disponible - stock.quantite_reservee;
    if (available < input.quantity) {
      throw new ConflictException('Le stock non réservé est insuffisant pour déclarer cet article endommagé.');
    }
    return this.writeMovement(tx, {
      stock,
      userId: input.userId,
      storeId: input.storeId,
      type: TypeMouvementStock.ENDOMMAGE,
      quantity: input.quantity,
      quantityOnHand: stock.quantite_disponible - input.quantity,
      quantityReserved: stock.quantite_reservee,
      reference: input.reference,
      note: input.note,
      unitCost: stock.prix_achat,
    });
  }

  async reserverVarianteDansTransaction(
    tx: Prisma.TransactionClient,
    storeId: string,
    listingVariantId: string,
    quantity: number,
    userId: string,
    reference: string,
  ) {
    const candidates = await tx.stock.findMany({
      where: {
        storeListingVariantId: listingVariantId,
        location: { magasin_id: storeId, est_actif: true },
      },
      orderBy: [{ location: { est_par_defaut: 'desc' } }, { id: 'asc' }],
      select: { id: true },
    });
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException('La quantité à réserver doit être positive.');
    }
    for (const candidate of candidates) {
      const stock = await this.lockStock(tx, storeId, candidate.id);
      const available = stock.quantite_disponible - stock.quantite_reservee;
      if (available < quantity) continue;
      await this.writeMovement(tx, {
        stock,
        userId,
        storeId,
        type: TypeMouvementStock.RESERVE,
        quantity,
        quantityOnHand: stock.quantite_disponible,
        quantityReserved: stock.quantite_reservee + quantity,
        reference,
        note: 'Réservation de stock pour commande',
      });
      return [{ stockId: stock.id, quantity }];
    }
    throw new ConflictException('Le stock est insuffisant pour passer la commande.');
  }

  async libererReservationsDansTransaction(
    tx: Prisma.TransactionClient,
    storeId: string,
    reference: string,
    userId: string,
  ) {
    const reservations = await this.pendingReservations(tx, storeId, reference);
    const movements = [];
    for (const reservation of reservations) {
      movements.push(
        await this.libererDansTransaction(tx, {
          userId,
          storeId,
          stockId: reservation.stockId,
          quantity: reservation.quantity,
          reference,
          note: 'Libération de réservation de commande',
        }),
      );
    }
    return movements;
  }

  async vendreReservationsDansTransaction(
    tx: Prisma.TransactionClient,
    storeId: string,
    reference: string,
    userId: string,
  ) {
    const reservations = await this.pendingReservations(tx, storeId, reference);
    const movements = [];
    for (const reservation of reservations) {
      movements.push(
        await this.vendreDansTransaction(tx, {
          userId,
          storeId,
          stockId: reservation.stockId,
          quantity: reservation.quantity,
          reference,
          note: 'Vente de commande terminée',
        }),
      );
    }
    return movements;
  }

  private async runAuthorized<T>(
    userId: string,
    storeId: string,
    permission: 'inventory.adjust_stock',
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    await this.storeAuthorization.requirePermission(userId, storeId, permission);
    return this.prisma.$transaction(operation);
  }

  private async lockStock(
    tx: Prisma.TransactionClient,
    storeId: string,
    stockId: string,
  ): Promise<LockedStock> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT stocks."id"
      FROM "stocks" AS stocks
      INNER JOIN "emplacements_stock" AS locations
        ON locations."id" = stocks."location_id"
      WHERE stocks."id" = ${stockId}::uuid
        AND locations."magasin_id" = ${storeId}::uuid
      FOR UPDATE OF stocks
    `;
    if (locked.length === 0) {
      throw new NotFoundException('Enregistrement de stock introuvable.');
    }
    const stock = await tx.stock.findFirst({
      where: { id: stockId, location: { magasin_id: storeId } },
      select: stockMutationSelect,
    });
    if (!stock) {
      throw new NotFoundException('Enregistrement de stock introuvable dans cette boutique.');
    }
    return stock;
  }

  private async writeMovement(
    tx: Prisma.TransactionClient,
    input: {
      stock: LockedStock;
      userId: string;
      storeId: string;
      type: TypeMouvementStock;
      quantity: number;
      quantityOnHand: number;
      quantityReserved: number;
      reference?: string;
      note?: string;
      unitCost?: Prisma.Decimal | null;
      purchasePrice?: Prisma.Decimal | null;
    },
  ) {
    if (
      input.quantityOnHand < 0 ||
      input.quantityReserved < 0 ||
      input.quantityReserved > input.quantityOnHand
    ) {
      throw new ConflictException('Le mouvement violerait les limites de quantité du stock.');
    }
    const updated = await tx.stock.updateMany({
      where: {
        id: input.stock.id,
        location: { magasin_id: input.storeId },
        quantite_disponible: input.stock.quantite_disponible,
        quantite_reservee: input.stock.quantite_reservee,
      },
      data: {
        quantite_disponible: input.quantityOnHand,
        quantite_reservee: input.quantityReserved,
        ...(input.purchasePrice !== undefined
          ? { prix_achat: input.purchasePrice }
          : {}),
      },
    });
    if (updated.count !== 1) {
      throw new ConflictException('Le stock a changé entre-temps. Réessayez l’opération.');
    }

    const movement = await tx.mouvementStock.create({
      data: {
        stock_id: input.stock.id,
        acteur_id: input.userId,
        type: input.type,
        quantite: input.quantity,
        quantite_precedente: input.stock.quantite_disponible,
        quantite_suivante: input.quantityOnHand,
        reserve_precedente: input.stock.quantite_reservee,
        reserve_suivante: input.quantityReserved,
        cout_unitaire: input.unitCost ?? undefined,
        reference: input.reference,
        note: input.note,
      },
    });
    await this.audit.record(tx, {
      storeId: input.storeId,
      actorId: input.userId,
      action: `inventory.${input.type.toLowerCase()}`,
      entityType: 'stock',
      entityId: input.stock.id,
      description: `Mouvement de stock ${input.type.toLowerCase()} enregistré`,
      before: {
        quantityOnHand: input.stock.quantite_disponible,
        quantityReserved: input.stock.quantite_reservee,
        purchasePrice: input.stock.prix_achat?.toString() ?? null,
      },
      after: {
        quantityOnHand: input.quantityOnHand,
        quantityReserved: input.quantityReserved,
        purchasePrice:
          input.purchasePrice === undefined
            ? input.stock.prix_achat?.toString() ?? null
            : input.purchasePrice?.toString() ?? null,
      },
      reason: input.note,
      metadata: {
        quantity: input.quantity,
        reference: input.reference ?? null,
        unitCost: input.unitCost?.toString() ?? null,
      },
    });
    await this.synchronizeListingAvailability(
      tx,
      input.storeId,
      input.stock.storeListingVariantId,
    );
    return movement;
  }

  private async synchronizeListingAvailability(
    tx: Prisma.TransactionClient,
    storeId: string,
    listingVariantId: string | null,
  ) {
    if (!listingVariantId) return;
    const variant = await tx.varianteAnnonceMagasin.findFirst({
      where: {
        id: listingVariantId,
        annonce: { magasin_id: storeId },
      },
      select: {
        annonce_id: true,
        annonce: { select: { statut: true } },
      },
    });
    if (!variant) return;
    const totals = await tx.stock.aggregate({
      where: {
        storeListingVariantId: listingVariantId,
        location: { magasin_id: storeId, est_actif: true },
      },
      _sum: {
        quantite_disponible: true,
        quantite_reservee: true,
      },
    });
    const available =
      (totals._sum.quantite_disponible ?? 0) -
      (totals._sum.quantite_reservee ?? 0);
    if (
      available <= 0 &&
      variant.annonce.statut === StatutAnnonce.ACTIVE
    ) {
      await tx.annonceMagasin.updateMany({
        where: {
          id: variant.annonce_id,
          magasin_id: storeId,
          statut: StatutAnnonce.ACTIVE,
        },
        data: { statut: StatutAnnonce.RUPTURE_STOCK },
      });
    } else if (
      available > 0 &&
      variant.annonce.statut === StatutAnnonce.RUPTURE_STOCK
    ) {
      await tx.annonceMagasin.updateMany({
        where: {
          id: variant.annonce_id,
          magasin_id: storeId,
          statut: StatutAnnonce.RUPTURE_STOCK,
        },
        data: { statut: StatutAnnonce.ACTIVE },
      });
    }
  }

  private async pendingReservations(
    tx: Prisma.TransactionClient,
    storeId: string,
    reference: string,
  ) {
    const movements = await tx.mouvementStock.findMany({
      where: {
        reference,
        inventory: { location: { magasin_id: storeId } },
        type: {
          in: [
            TypeMouvementStock.RESERVE,
            TypeMouvementStock.LIBERE,
            TypeMouvementStock.VENTE,
          ],
        },
      },
      select: { stock_id: true, type: true, quantite: true },
    });
    const balances = new Map<string, number>();
    for (const movement of movements) {
      const sign = movement.type === TypeMouvementStock.RESERVE ? 1 : -1;
      balances.set(
        movement.stock_id,
        (balances.get(movement.stock_id) ?? 0) + sign * movement.quantite,
      );
    }
    return [...balances.entries()]
      .filter(([, quantity]) => quantity > 0)
      .sort(([stockIdA], [stockIdB]) => stockIdA.localeCompare(stockIdB))
      .map(([stockId, quantity]) => ({ stockId, quantity }));
  }

  private async findDestinationStock(
    tx: Prisma.TransactionClient,
    source: LockedStock,
    destinationLocationId: string,
    storeId: string,
  ) {
    const identityWhere: Prisma.StockWhereInput = source.storeListingVariantId
      ? { storeListingVariantId: source.storeListingVariantId }
      : {
          storeListingVariantId: null,
          catalogueProductId: source.catalogueProductId,
          catalogueVariantId: source.catalogueVariantId,
          catalogueImageId: source.catalogueImageId,
          frameImageUploadId: source.frameImageUploadId,
          type_article: source.type_article,
          conception_verre: source.conception_verre,
          traitement_verre: source.traitement_verre,
          puissance_droite: source.puissance_droite,
          puissance_gauche: source.puissance_gauche,
          marque_reference: source.marque_reference,
          marque: source.marque,
          modele: source.modele,
          reference: source.reference,
          couleur: source.couleur,
          code_couleur: source.code_couleur,
          calibre_mm: source.calibre_mm,
          pont_mm: source.pont_mm,
          branche_mm: source.branche_mm,
          code_barres: source.code_barres,
          age_monture: source.age_monture,
          public_cible: source.public_cible,
          taille_monture: source.taille_monture,
        };
    return tx.stock.findFirst({
      where: {
        emplacement_id: destinationLocationId,
        location: { magasin_id: storeId },
        ...identityWhere,
      },
      select: stockMutationSelect,
    });
  }

  private cloneStockForLocation(
    source: LockedStock,
    destinationLocationId: string,
  ): Prisma.StockUncheckedCreateInput {
    return {
      storeListingVariantId: source.storeListingVariantId,
      catalogueProductId: source.catalogueProductId,
      catalogueVariantId: source.catalogueVariantId,
      catalogueImageId: source.catalogueImageId,
      frameImageUploadId: source.frameImageUploadId,
      emplacement_id: destinationLocationId,
      type_article: source.type_article,
      conception_verre: source.conception_verre,
      traitement_verre: source.traitement_verre,
      puissance_droite: source.puissance_droite,
      puissance_gauche: source.puissance_gauche,
      marque_reference: source.marque_reference,
      marque: source.marque,
      modele: source.modele,
      reference: source.reference,
      couleur: source.couleur,
      code_couleur: source.code_couleur,
      calibre_mm: source.calibre_mm,
      pont_mm: source.pont_mm,
      branche_mm: source.branche_mm,
      code_barres: source.code_barres,
      recherche_normalisee: source.recherche_normalisee,
      age_monture: source.age_monture,
      public_cible: source.public_cible,
      taille_monture: source.taille_monture,
      seuil_reapprovisionnement: source.seuil_reapprovisionnement,
      prix_vente: source.prix_vente,
      prix_achat: source.prix_achat,
      est_publie: source.est_publie,
    };
  }

  private weightedAverageCost(
    currentCost: Prisma.Decimal | null,
    currentQuantity: number,
    incomingCost: Prisma.Decimal | null,
    incomingQuantity: number,
  ) {
    if (!incomingCost) return currentCost;
    if (currentQuantity <= 0 || !currentCost) return incomingCost;
    const total = new Prisma.Decimal(currentQuantity + incomingQuantity);
    return currentCost
      .mul(currentQuantity)
      .add(incomingCost.mul(incomingQuantity))
      .div(total)
      .toDecimalPlaces(3);
  }

  private toDecimal(value?: string | Prisma.Decimal | null) {
    return value === undefined || value === null
      ? null
      : new Prisma.Decimal(value);
  }

  private validateUnitCost(value?: string) {
    if (value === undefined) return;
    if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(value)) {
      throw new BadRequestException('Le coût unitaire doit être un montant TND valide à trois décimales maximum.');
    }
  }

  private requirePositiveQuantity(quantity: number) {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException('La quantité doit être un entier strictement positif.');
    }
  }

  private requireReference(reference: string) {
    if (!reference?.trim()) {
      throw new BadRequestException('Une référence est obligatoire pour ce mouvement.');
    }
  }

  private requireNote(note: string) {
    if (!note?.trim()) {
      throw new BadRequestException('Une note est obligatoire pour ce mouvement.');
    }
  }
}
