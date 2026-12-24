import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FournisseurPaiement,
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutCommande,
  StatutPaiement,
  StatutRemboursement,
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
import { RecordCounterPaymentDto } from './dto/record-counter-payment.dto';
import { CreateCounterRefundDto } from './dto/create-counter-refund.dto';
import {
  buildOrderNameMatch,
  buildOrderWordMatch,
  prepareOrderSearch,
  escapeOrderLike,
} from './order-search';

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
      stock: { select: { quantite_disponible: true, quantite_reservee: true } },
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
      mode_encaissement: true,
      paye_le: true,
      remboursements: {
        select: { montant: true, statut: true },
      },
    },
    orderBy: { cree_le: 'desc' },
  },
  remboursements: {
    select: {
      id: true,
      montant: true,
      devise: true,
      statut: true,
      raison: true,
      traite_le: true,
      cree_le: true,
      retours_physiques: {
        select: { id: true, article_commande_id: true, quantite: true },
      },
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

const orderStatusDatabaseValue: Record<StatutCommande, string> = {
  [StatutCommande.EN_ATTENTE_PAIEMENT]: 'PENDING_PAYMENT',
  [StatutCommande.PAYE]: 'PAID',
  [StatutCommande.CONFIRME]: 'CONFIRMED',
  [StatutCommande.EN_TRAITEMENT]: 'PROCESSING',
  [StatutCommande.PRET_A_RETIRER]: 'READY_FOR_PICKUP',
  [StatutCommande.EXPEDIE]: 'SHIPPED',
  [StatutCommande.TERMINE]: 'COMPLETED',
  [StatutCommande.ANNULE]: 'CANCELLED',
  [StatutCommande.REMBOURSE]: 'REFUNDED',
  [StatutCommande.PARTIELLEMENT_REMBOURSE]: 'PARTIALLY_REFUNDED',
};

const orderStatusFromDatabaseValue = Object.fromEntries(
  Object.entries(orderStatusDatabaseValue).map(([status, value]) => [
    value,
    status as StatutCommande,
  ]),
) as Record<string, StatutCommande>;

function orderDetailsFor(
  includeDeliveryAddress: boolean,
  includeClientContact = false,
  includeRefunds = false,
): Prisma.CommandeSelect {
  return {
    ...orderDetails,
    instantane_adresse_livraison: includeDeliveryAddress,
    utilisateur: {
      select: {
        id: true,
        prenom: true,
        nom: true,
        nom_utilisateur: true,
        ...(includeClientContact ? { telephone: true, email: true } : {}),
      },
    },
    remboursements: includeRefunds ? orderDetails.remboursements : false,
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
    const from = filters.du ?? filters.from;
    const to = filters.au ?? filters.to;
    if (from && to && from > to) {
      throw new BadRequestException('La date de début doit précéder la date de fin.');
    }
    const search = prepareOrderSearch(filters.q ?? filters.search);
    const page = pagination.page;
    const pageSize = filters.taille ?? pagination.limit;
    const type =
      filters.type ??
      (filters.payees === '1'
        ? 'payees'
        : filters.a_preparer === '1'
          ? 'a_preparer'
          : undefined);
    const commonConditions: Prisma.Sql[] = [
      Prisma.sql`o."magasin_id" = ${storeId}::uuid`,
    ];
    if (from) commonConditions.push(Prisma.sql`o."cree_le" >= ${from}`);
    if (to) {
      commonConditions.push(
        Prisma.sql`o."cree_le" < ${to}::date + INTERVAL '1 day'`,
      );
    }
    if (type === 'payees') {
      commonConditions.push(Prisma.sql`
        EXISTS (
          SELECT 1 FROM "paiements" p
          WHERE p."order_id" = o."id"
            AND p."status" IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
        )
      `);
    } else if (type === 'a_preparer') {
      commonConditions.push(
        Prisma.sql`o."status" IN ('PAID', 'CONFIRMED', 'PROCESSING')`,
      );
    }

    const searchCondition =
      search.words.length > 0
        ? buildOrderWordMatch(
            search.words,
            search.phoneDigits,
            search.amount,
          )
        : Prisma.empty;
    const joins = Prisma.sql`
      LEFT JOIN "utilisateurs" u ON u."id" = o."utilisateur_id"
      LEFT JOIN "clients_magasins" cm ON cm."id" = o."client_magasin_id"
      LEFT JOIN "articles_commande" item ON item."order_id" = o."id"
    `;
    const ranking =
      search.words.length > 0
        ? Prisma.sql`
            MIN(CASE
              WHEN public.normalize_order_search(o."order_number")
                = public.normalize_order_search(${search.query}) THEN 0
              WHEN public.normalize_order_search(o."order_number")
                LIKE public.normalize_order_search(${
                  `%${escapeOrderLike(search.query)}%`
                }) ESCAPE E'\\\\' THEN 1
              WHEN ${buildOrderNameMatch(search.words)} THEN 2
              ELSE 3
            END)
          `
        : Prisma.sql`0`;
    const statusFilter = filters.status
      ? Prisma.sql`o."status"::text = ${
          orderStatusDatabaseValue[filters.status]
        }`
      : Prisma.empty;
    const pageConditions = [
      ...commonConditions,
      ...(filters.status ? [statusFilter] : []),
      ...(search.words.length > 0 ? [searchCondition] : []),
    ];
    const countConditions = [
      ...commonConditions,
      ...(search.words.length > 0 ? [searchCondition] : []),
    ];
    const sort =
      filters.tri === 'date' || search.words.length === 0
        ? Prisma.sql`"cree_le" DESC`
        : Prisma.sql`"relevance" ASC, "cree_le" DESC`;

    const [pageRows, statusRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        WITH matching_orders AS (
          SELECT
            o."id",
            o."status"::text AS "status",
            o."cree_le",
            ${ranking} AS "relevance"
          FROM "commandes" o
          ${joins}
          WHERE ${Prisma.join(pageConditions, ' AND ')}
          GROUP BY o."id", o."status", o."cree_le", o."order_number"
        )
        SELECT "id"
        FROM matching_orders
        ORDER BY ${sort}
        OFFSET ${(page - 1) * pageSize}
        LIMIT ${pageSize}
      `),
      this.prisma.$queryRaw<Array<{ status: string; count: bigint }>>(
        Prisma.sql`
          SELECT o."status"::text AS "status", COUNT(DISTINCT o."id") AS "count"
          FROM "commandes" o
          ${joins}
          WHERE ${Prisma.join(countConditions, ' AND ')}
          GROUP BY o."status"
        `,
      ),
    ]);

    const statusCounts = Object.fromEntries(
      Object.values(StatutCommande).map((status) => [status, 0]),
    ) as Record<StatutCommande, number>;
    for (const row of statusRows) {
      const status = orderStatusFromDatabaseValue[row.status];
      if (status) statusCounts[status] = Number(row.count);
    }
    const total = filters.status
      ? statusCounts[filters.status]
      : Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
    const ids = pageRows.map(({ id }) => id);
    const records = ids.length
      ? await this.prisma.commande.findMany({
          where: { magasin_id: storeId, id: { in: ids } },
          select: orderDetailsFor(
            includeDeliveryAddress,
            permissions.has('clients.read'),
            permissions.has('transactions.view_refunds'),
          ),
        })
      : [];
    const recordsById = new Map(records.map((record) => [record.id, record]));
    const data = ids.flatMap((id) => {
      const record = recordsById.get(id);
      return record ? [record] : [];
    });

    return {
      ...paginated(data, total, page, pageSize),
      compteurs_statut: statusCounts,
    };
  }

  async createCounterOrder(
    userId: string,
    storeId: string,
    input: CreateCounterOrderDto,
  ) {
    await this.authorize(userId, storeId, 'orders.create');
    await this.authorize(userId, storeId, 'clients.read');
    if (input.paiement_initial) {
      await this.authorize(userId, storeId, 'transactions.record_payment');
    }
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
      if (input.paiement_initial) {
        const paymentAmount = new Prisma.Decimal(
          input.paiement_initial.montant,
        );
        if (paymentAmount.lte(0) || paymentAmount.gt(subtotal)) {
          throw new BadRequestException(
            'Le paiement initial doit être positif et ne peut pas dépasser le total de la commande.',
          );
        }
        const payment = await tx.paiement.create({
          data: {
            commande_id: order.id,
            fournisseur: FournisseurPaiement.AUTRE,
            statut: StatutPaiement.REUSSI,
            mode_encaissement: input.paiement_initial.mode_encaissement,
            montant: paymentAmount,
            devise: 'TND',
            cle_idempotence: input.paiement_initial.cle_idempotence,
            paye_le: new Date(),
          },
        });
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'order.counter_payment_recorded',
          entityType: 'payment',
          entityId: payment.id,
          description: `Encaissement initial enregistré pour la commande ${orderNumber}`,
          after: {
            amount: paymentAmount.toString(),
            currency: 'TND',
            method: input.paiement_initial.mode_encaissement,
            fullyPaid: paymentAmount.gte(subtotal),
          },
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
        permissions.has('transactions.view_refunds'),
      ),
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
    return order;
  }

  async recordCounterPayment(
    userId: string,
    storeId: string,
    orderId: string,
    input: RecordCounterPaymentDto,
  ) {
    await this.authorize(userId, storeId, 'transactions.record_payment');
    const amount = new Prisma.Decimal(input.montant);
    if (amount.lte(0)) {
      throw new BadRequestException('Le montant encaissé doit être supérieur à zéro.');
    }

    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "commandes"
        WHERE "id" = ${orderId}::uuid AND "magasin_id" = ${storeId}::uuid
        FOR UPDATE
      `;
      if (lockedOrders.length === 0) {
        throw new NotFoundException('Commande introuvable.');
      }

      const existing = await tx.paiement.findUnique({
        where: { cle_idempotence: input.cle_idempotence },
      });
      if (existing) {
        if (existing.commande_id !== orderId) {
          throw new ConflictException('Cette clé d’encaissement est déjà utilisée.');
        }
        return existing;
      }

      const order = await tx.commande.findFirst({
        where: { id: orderId, magasin_id: storeId },
        select: { numero_commande: true, statut: true, total_general: true },
      });
      if (!order) throw new NotFoundException('Commande introuvable.');
      if (
        order.statut === StatutCommande.ANNULE ||
        order.statut === StatutCommande.REMBOURSE ||
        order.statut === StatutCommande.PARTIELLEMENT_REMBOURSE
      ) {
        throw new ConflictException(
          'Cette commande ne peut plus recevoir de paiement.',
        );
      }

      const paid = await tx.paiement.aggregate({
        where: { commande_id: orderId, statut: StatutPaiement.REUSSI },
        _sum: { montant: true },
      });
      const paidTotal = paid._sum.montant ?? new Prisma.Decimal(0);
      if (amount.gt(order.total_general.sub(paidTotal))) {
        throw new ConflictException(
          'Le montant dépasse le solde restant dû de la commande.',
        );
      }

      const payment = await tx.paiement.create({
        data: {
          commande_id: orderId,
          fournisseur: FournisseurPaiement.AUTRE,
          statut: StatutPaiement.REUSSI,
          mode_encaissement: input.mode_encaissement,
          montant: amount,
          devise: 'TND',
          cle_idempotence: input.cle_idempotence,
          paye_le: new Date(),
        },
      });
      const fullyPaid = paidTotal.add(amount).gte(order.total_general);
      if (fullyPaid && order.statut === StatutCommande.EN_ATTENTE_PAIEMENT) {
        await tx.commande.update({
          where: { id: orderId },
          data: { statut: StatutCommande.PAYE },
        });
        await tx.historiqueStatutCommande.create({
          data: {
            commande_id: orderId,
            statut_precedent: order.statut,
            statut_suivant: StatutCommande.PAYE,
            note: 'Commande intégralement réglée au comptoir.',
            modifie_par_id: userId,
          },
        });
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'order.counter_payment_recorded',
        entityType: 'payment',
        entityId: payment.id,
        description: `Encaissement enregistré pour la commande ${order.numero_commande}`,
        after: {
          amount: amount.toString(),
          currency: 'TND',
          method: input.mode_encaissement,
          fullyPaid,
        },
      });
      return payment;
    });
  }

  async createCounterRefund(
    userId: string,
    storeId: string,
    orderId: string,
    input: CreateCounterRefundDto,
  ) {
    await this.authorize(userId, storeId, 'transactions.create_refund');
    const amount = new Prisma.Decimal(input.montant);
    if (amount.lte(0)) {
      throw new BadRequestException('Le montant remboursé doit être supérieur à zéro.');
    }
    const returnLines = input.lignes_retour ?? [];
    const physicalReturn = input.retour_physique === true;
    if (
      (physicalReturn && returnLines.length === 0) ||
      (!physicalReturn && returnLines.length > 0) ||
      new Set(returnLines.map((line) => line.article_commande_id)).size !==
        returnLines.length
    ) {
      throw new BadRequestException(
        'Les articles retournés doivent être fournis une seule fois pour un retour physique.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "commandes"
        WHERE "id" = ${orderId}::uuid AND "magasin_id" = ${storeId}::uuid
        FOR UPDATE
      `;
      if (lockedOrders.length === 0) {
        throw new NotFoundException('Commande introuvable.');
      }

      const existing = await tx.remboursement.findUnique({
        where: { cle_idempotence: input.cle_idempotence },
      });
      if (existing) {
        if (existing.commande_id !== orderId) {
          throw new ConflictException('Cette clé de remboursement est déjà utilisée.');
        }
        return existing;
      }

      const payment = await tx.paiement.findFirst({
        where: {
          id: input.paiement_id,
          commande_id: orderId,
          statut: {
            in: [
              StatutPaiement.REUSSI,
              StatutPaiement.PARTIELLEMENT_REMBOURSE,
            ],
          },
        },
        select: { id: true, montant: true, devise: true },
      });
      if (!payment) {
        throw new NotFoundException('Paiement remboursable introuvable.');
      }
      const previousRefunds = await tx.remboursement.aggregate({
        where: {
          paymentId: payment.id,
          statut: StatutRemboursement.REUSSI,
        },
        _sum: { montant: true },
      });
      const alreadyRefunded =
        previousRefunds._sum.montant ?? new Prisma.Decimal(0);
      if (amount.gt(payment.montant.sub(alreadyRefunded))) {
        throw new ConflictException(
          'Le montant dépasse le solde remboursable de ce paiement.',
        );
      }

      const articles = returnLines.length
        ? await tx.articleCommande.findMany({
            where: {
              id: { in: returnLines.map((line) => line.article_commande_id) },
              commande_id: orderId,
            },
            select: { id: true, quantite: true, stock_id: true },
          })
        : [];
      if (articles.length !== returnLines.length) {
        throw new NotFoundException(
          'Un ou plusieurs articles ne font pas partie de cette commande.',
        );
      }

      for (const line of returnLines) {
        const article = articles.find(
          (candidate) => candidate.id === line.article_commande_id,
        );
        if (!article || !article.stock_id) {
          throw new ConflictException(
            'Le stock d’origine est introuvable pour un article retourné.',
          );
        }
        const alreadyReturned =
          await tx.ligneRetourRemboursement.aggregate({
            where: {
              article_commande_id: article.id,
              remboursement: {
                is: {
                  commande_id: orderId,
                  statut: StatutRemboursement.REUSSI,
                },
              },
            },
            _sum: { quantite: true },
          });
        if (
          (alreadyReturned._sum.quantite ?? 0) + line.quantite >
          article.quantite
        ) {
          throw new ConflictException(
            'La quantité retournée dépasse la quantité commandée.',
          );
        }
      }

      const refund = await tx.remboursement.create({
        data: {
          commande_id: orderId,
          paymentId: payment.id,
          montant: amount,
          devise: payment.devise,
          statut: StatutRemboursement.REUSSI,
          cle_idempotence: input.cle_idempotence,
          raison: input.raison,
          traite_le: new Date(),
          retours_physiques: physicalReturn
            ? {
                create: returnLines.map((line) => ({
                  article_commande_id: line.article_commande_id,
                  quantite: line.quantite,
                })),
              }
            : undefined,
        },
      });

      for (const line of returnLines) {
        const article = articles.find(
          (candidate) => candidate.id === line.article_commande_id,
        );
        if (!article?.stock_id) continue;
        await this.stockService.retournerDansTransaction(tx, {
          userId,
          storeId,
          stockId: article.stock_id,
          quantity: line.quantite,
          reference: refund.id,
          note: input.raison ?? 'Retour physique lié à un remboursement',
        });
      }

      const refundTotal = alreadyRefunded.add(amount);
      const paymentStatus = refundTotal.gte(payment.montant)
        ? StatutPaiement.REMBOURSE
        : StatutPaiement.PARTIELLEMENT_REMBOURSE;
      await tx.paiement.update({
        where: { id: payment.id },
        data: { statut: paymentStatus },
      });

      const allRefunds = await tx.remboursement.aggregate({
        where: {
          commande_id: orderId,
          statut: StatutRemboursement.REUSSI,
        },
        _sum: { montant: true },
      });
      const allPaid = await tx.paiement.aggregate({
        where: {
          commande_id: orderId,
          statut: {
            in: [
              StatutPaiement.REUSSI,
              StatutPaiement.PARTIELLEMENT_REMBOURSE,
              StatutPaiement.REMBOURSE,
            ],
          },
        },
        _sum: { montant: true },
      });
      const orderRefundStatus =
        (allRefunds._sum.montant ?? new Prisma.Decimal(0)).gte(
          allPaid._sum.montant ?? new Prisma.Decimal(0),
        )
          ? StatutCommande.REMBOURSE
          : StatutCommande.PARTIELLEMENT_REMBOURSE;
      const order = await tx.commande.findFirstOrThrow({
        where: { id: orderId, magasin_id: storeId },
        select: { statut: true, numero_commande: true },
      });
      if (order.statut !== orderRefundStatus) {
        await tx.commande.update({
          where: { id: orderId },
          data: { statut: orderRefundStatus },
        });
        await tx.historiqueStatutCommande.create({
          data: {
            commande_id: orderId,
            statut_precedent: order.statut,
            statut_suivant: orderRefundStatus,
            note: input.raison ?? 'Remboursement enregistré au comptoir.',
            modifie_par_id: userId,
          },
        });
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'order.counter_refund_recorded',
        entityType: 'refund',
        entityId: refund.id,
        description: `Remboursement enregistré pour la commande ${order.numero_commande}`,
        after: {
          amount: amount.toString(),
          currency: payment.devise,
          physicalReturn,
          returnedLines: returnLines.length,
        },
        reason: input.raison,
      });
      return refund;
    });
  }

  async accept(
    userId: string,
    storeId: string,
    orderId: string,
    note?: string,
  ) {
    await this.authorize(userId, storeId, 'orders.accept');
    const membership = await this.authorize(userId, storeId, 'orders.view');
    const permissions = this.storeAuthorization.effectivePermissions(membership);
    const orderSelect = orderDetailsFor(
      permissions.has('customers.view_address'),
      permissions.has('clients.read'),
      permissions.has('transactions.view_refunds'),
    );
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.commande.findFirst({
        where: { id: orderId, magasin_id: storeId },
        select: { id: true, numero_commande: true, statut: true },
      });
      if (!current) throw new NotFoundException('Commande introuvable.');
      if (current.statut === StatutCommande.CONFIRME) {
        return tx.commande.findFirstOrThrow({
          where: { id: current.id, magasin_id: storeId },
          select: orderSelect,
        });
      }
      if (!this.isAllowedTransition(current.statut, StatutCommande.CONFIRME)) {
        throw new ConflictException(
          `La commande ne peut pas être acceptée depuis le statut ${current.statut}.`,
        );
      }
      const update = await tx.commande.updateMany({
        where: { id: current.id, magasin_id: storeId, statut: current.statut },
        data: { statut: StatutCommande.CONFIRME },
      });
      if (update.count !== 1) {
        throw new ConflictException(
          'Le statut de la commande a été modifié entre-temps. Rechargez la page et réessayez.',
        );
      }
      await tx.historiqueStatutCommande.create({
        data: {
          commande_id: current.id,
          statut_precedent: current.statut,
          statut_suivant: StatutCommande.CONFIRME,
          note: note?.trim() || 'Commande acceptée',
          modifie_par_id: userId,
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'order.accepted',
        entityType: 'order',
        entityId: current.id,
        description: `Commande ${current.numero_commande} acceptée`,
        before: { status: current.statut },
        after: { status: StatutCommande.CONFIRME },
        reason: note?.trim() || undefined,
      });
      return tx.commande.findFirstOrThrow({
        where: { id: current.id, magasin_id: storeId },
        select: orderSelect,
      });
    });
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
      const orderSelect = orderDetailsFor(
        includeDeliveryAddress,
        permissions.has('clients.read'),
        permissions.has('transactions.view_refunds'),
      );
      if (current.statut === input.status) {
        return tx.commande.findFirstOrThrow({
          where: { id: current.id, magasin_id: storeId },
          select: orderSelect,
        });
      }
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
        select: orderSelect,
      });
    });
  }

  private isAllowedTransition(from: StatutCommande, to: StatutCommande) {
    const transitions: Partial<Record<StatutCommande, StatutCommande[]>> = {
      [StatutCommande.EN_ATTENTE_PAIEMENT]: [StatutCommande.ANNULE],
      [StatutCommande.PAYE]: [StatutCommande.CONFIRME, StatutCommande.ANNULE],
      [StatutCommande.CONFIRME]: [
        StatutCommande.EN_TRAITEMENT,
        StatutCommande.ANNULE,
      ],
      [StatutCommande.EN_TRAITEMENT]: [
        StatutCommande.PRET_A_RETIRER,
        StatutCommande.EXPEDIE,
        StatutCommande.ANNULE,
      ],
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
