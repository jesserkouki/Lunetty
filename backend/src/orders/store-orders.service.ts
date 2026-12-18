import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutCommande,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { StorePermissionCode } from '../common/guards/store-permissions';
import { PaginationDto, paginated } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../inventory/stock.service';
import { StoreOrdersQueryDto } from './dto/store-orders-query.dto';
import { UpdateStoreOrderStatusDto } from './dto/update-store-order-status.dto';
import { CreateCounterOrderDto } from './dto/create-counter-order.dto';

const orderDetails = {
  id: true,
  numero_commande: true,
  statut: true,
  devise: true,
  sous_total: true,
  total_remise: true,
  total_taxes: true,
  total_livraison: true,
  total_general: true,
  passee_le: true,
  terminee_le: true,
  annulee_le: true,
  cree_le: true,
  instantane_adresse_livraison: true,
  utilisateur: { select: { id: true, prenom: true, nom: true, nom_utilisateur: true } },
  client_magasin: { select: { id: true, prenom: true, nom: true } },
  articles: {
    select: {
      id: true,
      instantane_nom_produit: true,
      instantane_variante: true,
      instantane_reference: true,
      quantite: true,
      stock_id: true,
      prix_unitaire: true,
      total_ligne: true,
    },
  },
  paiements: {
    select: {
      id: true,
      fournisseur: true,
      statut: true,
      montant: true,
      devise: true,
      paye_le: true,
    },
    orderBy: { cree_le: 'desc' },
  },
  historique_statuts: {
    select: {
      id: true,
      statut_precedent: true,
      statut_suivant: true,
      note: true,
      cree_le: true,
      modifie_par: { select: { id: true, prenom: true, nom: true } },
    },
    orderBy: { cree_le: 'asc' },
  },
} satisfies Prisma.CommandeSelect;

const sellerProfileOrderSelect = {
  id: true,
  numero_commande: true,
  statut: true,
  devise: true,
  total_general: true,
  passee_le: true,
  cree_le: true,
  articles: { select: { id: true } },
} satisfies Prisma.CommandeSelect;

function orderDetailsFor(
  includeDeliveryAddress: boolean,
  includeClientContact = false,
): Prisma.CommandeSelect {
  return {
    ...orderDetails,
    instantane_adresse_livraison: includeDeliveryAddress,
    client_magasin: {
      select: {
        prenom: true,
        nom: true,
        ...(includeClientContact ? { id: true } : {}),
        ...(includeClientContact ? { telephone: true, email: true } : {}),
      },
    },
  };
}

@Injectable()
export class StoreOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
    private readonly stockService: StockService,
  ) {}

  async list(
    userId: string,
    storeId: string,
    pagination: PaginationDto,
    filters: StoreOrdersQueryDto,
  ) {
    const membership = await this.authorize(userId, storeId, 'orders.view');
    const permissions = this.storeAuthorization.effectivePermissions(membership);
    const includeDeliveryAddress = permissions.has('customers.view_address');
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new BadRequestException('La date de début doit précéder la date de fin.');
    }
    const where: Prisma.CommandeWhereInput = {
      magasin_id: storeId,
      ...(filters.status ? { statut: filters.status } : {}),
      ...(filters.from || filters.to
        ? { cree_le: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } }
        : {}),
      ...(filters.search
        ? {
            OR: [
              { numero_commande: { contains: filters.search, mode: 'insensitive' } },
              { utilisateur: { nom: { contains: filters.search, mode: 'insensitive' } } },
              { utilisateur: { prenom: { contains: filters.search, mode: 'insensitive' } } },
              { client_magasin: { prenom: { contains: filters.search, mode: 'insensitive' } } },
              { client_magasin: { nom: { contains: filters.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.commande.findMany({
        where,
        select: orderDetailsFor(
          includeDeliveryAddress,
          permissions.has('clients.read'),
        ),
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.commande.count({ where }),
    ]);
    return paginated(data, total, pagination.page, pagination.limit);
  }

  async createCounterOrder(
    userId: string,
    storeId: string,
    input: CreateCounterOrderDto,
  ) {
    await this.authorize(userId, storeId, 'orders.create');
    await this.authorize(userId, storeId, 'clients.read');
    if (new Set(input.articles.map((item) => item.stock_id)).size !== input.articles.length) {
      throw new BadRequestException('Chaque produit ne peut apparaître qu’une seule fois.');
    }

    return this.prisma.$transaction(async (tx) => {
      const client = await tx.clientMagasin.findFirst({
        where: {
          id: input.client_magasin_id,
          magasin_id: storeId,
          supprime_le: null,
        },
        select: {
          id: true,
          profil_client_id: true,
          prenom: true,
          nom: true,
        },
      });
      if (!client) throw new NotFoundException('Client introuvable.');

      const stocks = await tx.stock.findMany({
        where: {
          id: { in: input.articles.map((item) => item.stock_id) },
          location: { magasin_id: storeId, est_actif: true },
        },
        select: {
          id: true,
          type_article: true,
          marque_reference: true,
          prix_vente: true,
        },
      });
      if (stocks.length !== input.articles.length) {
        throw new NotFoundException(
          'Un ou plusieurs produits ne sont pas disponibles dans cette boutique.',
        );
      }
      const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
      const lines = input.articles.map((item) => {
        const stock = stockById.get(item.stock_id);
        if (!stock) {
          throw new NotFoundException('Produit introuvable dans cette boutique.');
        }
        if (stock.prix_vente === null) {
          throw new BadRequestException(
            'Chaque produit doit avoir un prix de vente avant la création de commande.',
          );
        }
        const unitPrice = new Prisma.Decimal(stock.prix_vente);
        return {
          stock,
          quantity: item.quantite,
          unitPrice,
          lineTotal: unitPrice.mul(item.quantite),
        };
      });
      const subtotal = lines.reduce(
        (sum, line) => sum.add(line.lineTotal),
        new Prisma.Decimal(0),
      );
      const orderNumber = `LUN-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
      const order = await tx.commande.create({
        data: {
          numero_commande: orderNumber,
          utilisateur_id: null,
          profil_client_id: client.profil_client_id,
          client_magasin_id: client.id,
          magasin_id: storeId,
          statut: StatutCommande.CONFIRME,
          devise: 'TND',
          sous_total: subtotal,
          total_general: subtotal,
          note_client: input.note_client,
          passee_le: new Date(),
          articles: {
            create: lines.map((line) => ({
              stock_id: line.stock.id,
              instantane_nom_produit:
                line.stock.marque_reference ??
                line.stock.type_article ??
                'Produit',
              instantane_variante: {
                type_article: line.stock.type_article,
                reference: line.stock.marque_reference,
              } satisfies Prisma.InputJsonValue,
              instantane_reference: line.stock.marque_reference,
              quantite: line.quantity,
              prix_unitaire: line.unitPrice,
              total_ligne: line.lineTotal,
            })),
          },
          historique_statuts: {
            create: {
              statut_precedent: null,
              statut_suivant: StatutCommande.CONFIRME,
              note: 'Commande créée au comptoir; règlement restant dû.',
              modifie_par_id: userId,
            },
          },
        },
        select: { id: true },
      });
      for (const line of lines) {
        await this.stockService.reserverDansTransaction(tx, {
          userId,
          storeId,
          stockId: line.stock.id,
          quantity: line.quantity,
          reference: orderNumber,
          note: 'Réservation pour une commande créée au comptoir',
        });
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'order.counter_created',
        entityType: 'order',
        entityId: order.id,
        description: `Commande ${orderNumber} créée pour ${client.prenom} ${client.nom}`,
        after: {
          status: StatutCommande.CONFIRME,
          total: subtotal.toString(),
          currency: 'TND',
          clientId: client.id,
        },
      });
      return tx.commande.findFirstOrThrow({
        where: { id: order.id, magasin_id: storeId },
        select: orderDetails,
      });
    });
  }

  async listForSellerProfile(
    userId: string,
    storeId: string,
    pagination: PaginationDto,
  ) {
    const user = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role !== RolePlateforme.VENDEUR) {
      throw new ForbiddenException('Cette liste est réservée au propriétaire vendeur.');
    }

    const membership = await this.storeAuthorization.requireActiveMembership(
      userId,
      storeId,
    );
    if (membership.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException('Seul le propriétaire peut consulter les commandes de sa boutique.');
    }

    const where: Prisma.CommandeWhereInput = { magasin_id: storeId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.commande.findMany({
        where,
        select: sellerProfileOrderSelect,
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.commande.count({ where }),
    ]);
    return paginated(data, total, pagination.page, pagination.limit);
  }

  async get(userId: string, storeId: string, orderId: string) {
    const membership = await this.authorize(userId, storeId, 'orders.view');
    const permissions = this.storeAuthorization.effectivePermissions(membership);
    const includeDeliveryAddress = this.storeAuthorization
      .effectivePermissions(membership)
      .has('customers.view_address');
    const order = await this.prisma.commande.findFirst({
      where: { id: orderId, magasin_id: storeId },
      select: orderDetailsFor(
        includeDeliveryAddress,
        permissions.has('clients.read'),
      ),
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
    return order;
  }

  async updateStatus(
    userId: string,
    storeId: string,
    orderId: string,
    input: UpdateStoreOrderStatusDto,
    expectedStatus?: StatutCommande,
  ) {
    await this.storeAuthorization.requireActiveMembership(userId, storeId);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.commande.findFirst({
        where: { id: orderId, magasin_id: storeId },
        select: { id: true, numero_commande: true, statut: true },
      });
      if (!current) throw new NotFoundException('Commande introuvable.');
      if (expectedStatus && current.statut !== expectedStatus) {
        throw new ConflictException(
          'Le statut de la commande a changé depuis la préparation de la proposition. Rechargez la page et réessayez.',
        );
      }
      await this.authorize(
        userId,
        storeId,
        input.status === StatutCommande.ANNULE
          ? 'orders.cancel'
          : input.status === StatutCommande.CONFIRME
            ? 'orders.accept'
            : 'orders.update_status',
      );
      const membership = await this.authorize(userId, storeId, 'orders.view');
      const permissions = this.storeAuthorization.effectivePermissions(membership);
      const includeDeliveryAddress = this.storeAuthorization
        .effectivePermissions(membership)
        .has('customers.view_address');
      if (!this.isAllowedTransition(current.statut, input.status)) {
        throw new ConflictException(
          `La commande ne peut pas passer du statut ${current.statut} au statut ${input.status}`,
        );
      }

      if (input.status === StatutCommande.ANNULE) {
        await this.stockService.libererReservationsDansTransaction(
          tx,
          storeId,
          current.numero_commande,
          userId,
        );
      }
      if (input.status === StatutCommande.TERMINE) {
        await this.stockService.vendreReservationsDansTransaction(
          tx,
          storeId,
          current.numero_commande,
          userId,
        );
      }
      const update = await tx.commande.updateMany({
        where: { id: current.id, magasin_id: storeId, statut: current.statut },
        data: {
          statut: input.status,
          ...(input.status === StatutCommande.TERMINE ? { terminee_le: new Date() } : {}),
          ...(input.status === StatutCommande.ANNULE ? { annulee_le: new Date() } : {}),
        },
      });
      if (update.count !== 1) {
        throw new ConflictException('Le statut de la commande a été modifié entre-temps. Rechargez la page et réessayez.');
      }
      await tx.historiqueStatutCommande.create({
        data: {
          commande_id: current.id,
          statut_precedent: current.statut,
          statut_suivant: input.status,
          note: input.note,
          modifie_par_id: userId,
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: input.status === StatutCommande.ANNULE ? 'order.cancelled' : 'order.status_changed',
        entityType: 'order',
        entityId: current.id,
        description: `Statut de la commande ${current.numero_commande} modifié`,
        before: { status: current.statut },
        after: { status: input.status },
        reason: input.note,
      });
      return tx.commande.findFirstOrThrow({
        where: { id: current.id, magasin_id: storeId },
        select: orderDetailsFor(
          includeDeliveryAddress,
          permissions.has('clients.read'),
        ),
      });
    });
  }

  private isAllowedTransition(from: StatutCommande, to: StatutCommande) {
    const transitions: Partial<Record<StatutCommande, StatutCommande[]>> = {
      [StatutCommande.EN_ATTENTE_PAIEMENT]: [StatutCommande.ANNULE],
      [StatutCommande.PAYE]: [StatutCommande.CONFIRME],
      [StatutCommande.CONFIRME]: [StatutCommande.EN_TRAITEMENT],
      [StatutCommande.EN_TRAITEMENT]: [StatutCommande.PRET_A_RETIRER, StatutCommande.EXPEDIE],
      [StatutCommande.PRET_A_RETIRER]: [StatutCommande.TERMINE],
      [StatutCommande.EXPEDIE]: [StatutCommande.TERMINE],
    };
    return transitions[from]?.includes(to) ?? false;
  }

  private authorize(
    userId: string,
    storeId: string,
    permission: StorePermissionCode,
  ) {
    return this.storeAuthorization.requirePermission(userId, storeId, permission);
  }
}
