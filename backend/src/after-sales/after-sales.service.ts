import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CanalCommunicationMagasin,
  CanalVenteCommande,
  ObjectifCommunicationMagasin,
  Prisma,
  RoleMembre,
  StatutRappelApresVente,
  StatutRemboursement,
  StatutPaiement,
  TypeArticleStock,
  TypeMouvementFidelite,
  TypeNotification,
  TypeRappelApresVente,
} from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLoyaltyRewardDto } from './dto/create-loyalty-reward.dto';
import { UpdateAfterSalesSettingsDto } from './dto/update-after-sales-settings.dto';
import { UpdateCommunicationConsentsDto } from './dto/update-communication-consents.dto';

const CONSENT_VERSION = 'AFTER_SALES_V1';
type Tx = Prisma.TransactionClient;

@Injectable()
export class AfterSalesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AfterSalesService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    void this.processDueReminders().catch((error: unknown) =>
      this.logFailure(error),
    );
    this.timer = setInterval(() => {
      void this.processDueReminders().catch((error: unknown) =>
        this.logFailure(error),
      );
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async getSettings(userId: string, storeId: string) {
    await this.requireOwner(userId, storeId);
    const [loyalty, reminders] = await Promise.all([
      this.prisma.configurationFideliteMagasin.findUnique({
        where: { magasin_id: storeId },
      }),
      this.prisma.reglesRappelsApresVente.findUnique({
        where: { magasin_id: storeId },
      }),
    ]);
    return {
      fidelite: loyalty ?? {
        actif: false,
        points_par_dinar: new Prisma.Decimal(1),
        valeur_point_tnd: new Prisma.Decimal('0.010'),
        expiration_mois: 12,
      },
      rappels: reminders ?? {
        controle_vue_actif: false,
        controle_vue_mois: 12,
        lentilles_actif: false,
        delai_relance_jours: 30,
      },
    };
  }

  async updateSettings(
    userId: string,
    storeId: string,
    input: UpdateAfterSalesSettingsDto,
  ) {
    await this.requireOwner(userId, storeId);
    return this.prisma.$transaction(async (tx) => {
      const before = await Promise.all([
        tx.configurationFideliteMagasin.findUnique({
          where: { magasin_id: storeId },
        }),
        tx.reglesRappelsApresVente.findUnique({
          where: { magasin_id: storeId },
        }),
      ]);
      const loyalty = await tx.configurationFideliteMagasin.upsert({
        where: { magasin_id: storeId },
        create: {
          magasin_id: storeId,
          actif: input.fidelite_active,
          points_par_dinar: input.points_par_dinar,
          valeur_point_tnd: input.valeur_point_tnd,
          expiration_mois: input.expiration_mois,
          modifie_par_id: userId,
        },
        update: {
          actif: input.fidelite_active,
          points_par_dinar: input.points_par_dinar,
          valeur_point_tnd: input.valeur_point_tnd,
          expiration_mois: input.expiration_mois,
          modifie_par_id: userId,
        },
      });
      const reminders = await tx.reglesRappelsApresVente.upsert({
        where: { magasin_id: storeId },
        create: {
          magasin_id: storeId,
          controle_vue_actif: input.controle_vue_actif,
          controle_vue_mois: input.controle_vue_mois,
          lentilles_actif: input.lentilles_actif,
          delai_relance_jours: input.delai_relance_jours,
          modifie_par_id: userId,
        },
        update: {
          controle_vue_actif: input.controle_vue_actif,
          controle_vue_mois: input.controle_vue_mois,
          lentilles_actif: input.lentilles_actif,
          delai_relance_jours: input.delai_relance_jours,
          modifie_par_id: userId,
        },
      });
      if (!input.controle_vue_actif) {
        await tx.rappelApresVente.updateMany({
          where: {
            magasin_id: storeId,
            type: TypeRappelApresVente.CONTROLE_VUE,
            statut: { in: [StatutRappelApresVente.EN_ATTENTE, StatutRappelApresVente.ECHEC, StatutRappelApresVente.EN_COURS] },
          },
          data: { statut: StatutRappelApresVente.ANNULE },
        });
      }
      if (!input.lentilles_actif) {
        await tx.rappelApresVente.updateMany({
          where: {
            magasin_id: storeId,
            type: TypeRappelApresVente.RENOUVELLEMENT_LENTILLES,
            statut: { in: [StatutRappelApresVente.EN_ATTENTE, StatutRappelApresVente.ECHEC, StatutRappelApresVente.EN_COURS] },
          },
          data: { statut: StatutRappelApresVente.ANNULE },
        });
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'after_sales.settings_updated',
        entityType: 'after_sales_settings',
        entityId: storeId,
        description: 'Les réglages de fidélité et de rappels ont été modifiés.',
        before: toJson(before),
        after: toJson({ loyalty, reminders }),
      });
      return { fidelite: loyalty, rappels: reminders };
    });
  }

  async listReminders(
    userId: string,
    storeId: string,
    pagination: PaginationDto,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'after_sales.view',
    );
    const where = { magasin_id: storeId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.rappelApresVente.findMany({
        where,
        select: {
          id: true,
          type: true,
          canal: true,
          relance_index: true,
          statut: true,
          prevu_le: true,
          envoye_le: true,
          cree_le: true,
          client_magasin: {
            select: { id: true, prenom: true, nom: true },
          },
        },
        orderBy: [{ prevu_le: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.rappelApresVente.count({ where }),
    ]);
    return { items, total, page: pagination.page, limit: pagination.limit };
  }

  async listClients(
    userId: string,
    storeId: string,
    search?: string,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      ['loyalty.view', 'after_sales.view'],
    );
    const term = search?.trim();
    return this.prisma.clientMagasin.findMany({
      where: {
        magasin_id: storeId,
        supprime_le: null,
        ...(term
          ? {
              OR: [
                { prenom: { contains: term, mode: 'insensitive' } },
                { nom: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: { id: true, prenom: true, nom: true },
      orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
      take: 50,
    });
  }

  async getClientLoyalty(userId: string, storeId: string, clientId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'loyalty.view',
    );
    const account = await this.prisma.compteFideliteMagasin.findUnique({
      where: { client_magasin_id: clientId },
      select: { id: true, magasin_id: true },
    });
    if (account?.magasin_id === storeId) {
      await this.prisma.$transaction(async (tx) => {
        const locked = await this.lockAccount(tx, storeId, clientId);
        await this.expireAvailableLots(tx, locked, new Date());
      });
    }
    const client = await this.prisma.clientMagasin.findFirst({
      where: { id: clientId, magasin_id: storeId, supprime_le: null },
      select: {
        id: true,
        prenom: true,
        nom: true,
        compte_fidelite: {
          select: {
            solde_points: true,
            mouvements: {
              orderBy: { cree_le: 'desc' },
              take: 100,
              select: {
                id: true,
                type: true,
                points: true,
                source_type: true,
                source_id: true,
                expire_le: true,
                note: true,
                cree_le: true,
              },
            },
          },
        },
      },
    });
    if (!client) throw new NotFoundException('Fiche client introuvable.');
    return {
      client: { id: client.id, prenom: client.prenom, nom: client.nom },
      solde_points: client.compte_fidelite?.solde_points ?? 0,
      mouvements: client.compte_fidelite?.mouvements ?? [],
    };
  }

  async createReward(
    userId: string,
    storeId: string,
    clientId: string,
    input: CreateLoyaltyRewardDto,
  ) {
    await this.requireOwner(userId, storeId);
    const description = input.description.trim();
    if (!description) {
      throw new BadRequestException('La description de la récompense est obligatoire.');
    }

    return this.prisma.$transaction(async (tx) => {
      const client = await tx.clientMagasin.findFirst({
        where: { id: clientId, magasin_id: storeId, supprime_le: null },
        select: { id: true },
      });
      if (!client) throw new NotFoundException('Fiche client introuvable.');
      const account = await this.lockAccount(tx, storeId, clientId);
      await this.expireAvailableLots(tx, account, new Date());
      const lots = await this.availableLots(tx, account.id, new Date());
      const available = lots.reduce((sum, lot) => sum + lot.available, 0);
      if (input.points > available) {
        throw new ConflictException(
          'Le solde de points disponibles ne suffit pas pour cette récompense.',
        );
      }

      const rewardId = randomUUID();
      await tx.recompenseFidelite.create({
        data: {
          id: rewardId,
          magasin_id: storeId,
          client_magasin_id: clientId,
          acteur_id: userId,
          points: input.points,
          description,
        },
      });
      let remaining = input.points;
      const moves: Prisma.MouvementPointFideliteCreateManyInput[] = [];
      for (const lot of lots) {
        if (remaining === 0) break;
        const used = Math.min(remaining, lot.available);
        moves.push({
          magasin_id: storeId,
          compte_id: account.id,
          client_magasin_id: clientId,
          recompense_id: rewardId,
          lot_origine_id: lot.id,
          type: TypeMouvementFidelite.RECOMPENSE,
          points: -used,
          cle_idempotence: `reward:${rewardId}:lot:${lot.id}`,
          source_type: 'RECOMPENSE',
          source_id: rewardId,
          cree_par_id: userId,
          note: description,
        });
        remaining -= used;
      }
      if (remaining !== 0) {
        throw new ConflictException('Le solde disponible a changé; réessayez.');
      }
      await tx.mouvementPointFidelite.createMany({ data: moves });
      await tx.compteFideliteMagasin.update({
        where: { id: account.id },
        data: { solde_points: { decrement: input.points } },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'loyalty.reward_redeemed',
        entityType: 'loyalty_reward',
        entityId: rewardId,
        description: `Récompense enregistrée : ${input.points} points utilisés.`,
        after: { points: input.points, description },
      });
      return { id: rewardId, points: input.points, description };
    });
  }

  async getClientConsents(userId: string, storeId: string, clientId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'after_sales.view',
    );
    const client = await this.prisma.clientMagasin.findFirst({
      where: { id: clientId, magasin_id: storeId, supprime_le: null },
      select: { id: true },
    });
    if (!client) throw new NotFoundException('Fiche client introuvable.');
    return this.prisma.consentementCommunicationMagasin.findMany({
      where: { magasin_id: storeId, client_magasin_id: clientId },
      select: {
        objectif: true,
        canal: true,
        actif: true,
        accepte_le: true,
        retire_le: true,
        version_consentement: true,
      },
      orderBy: [{ objectif: 'asc' }, { canal: 'asc' }],
    });
  }

  async updateClientConsents(
    userId: string,
    storeId: string,
    clientId: string,
    input: UpdateCommunicationConsentsDto,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      ['clients.write', 'after_sales.manage_consents'],
    );
    const pairs = input.consentements.map(
      ({ objectif, canal }) => `${objectif}:${canal}`,
    );
    if (new Set(pairs).size !== pairs.length) {
      throw new BadRequestException('Un consentement ne peut apparaître qu’une fois.');
    }
    return this.prisma.$transaction(async (tx) => {
      const client = await tx.clientMagasin.findFirst({
        where: { id: clientId, magasin_id: storeId, supprime_le: null },
        select: { id: true, email: true, utilisateur_id: true },
      });
      if (!client) throw new NotFoundException('Fiche client introuvable.');

      const updated = [];
      for (const item of input.consentements) {
        if (item.actif && item.canal === CanalCommunicationMagasin.EMAIL && !client.email) {
          throw new BadRequestException(
            'Une adresse e-mail est nécessaire pour activer ce canal.',
          );
        }
        if (
          item.actif &&
          item.canal === CanalCommunicationMagasin.DANS_APPLICATION &&
          !client.utilisateur_id
        ) {
          throw new BadRequestException(
            'Un compte client lié est nécessaire pour activer les notifications dans l’application.',
          );
        }
        const before = await tx.consentementCommunicationMagasin.findUnique({
          where: {
            client_magasin_id_objectif_canal: {
              client_magasin_id: clientId,
              objectif: item.objectif,
              canal: item.canal,
            },
          },
        });
        const consent = await tx.consentementCommunicationMagasin.upsert({
          where: {
            client_magasin_id_objectif_canal: {
              client_magasin_id: clientId,
              objectif: item.objectif,
              canal: item.canal,
            },
          },
          create: {
            magasin_id: storeId,
            client_magasin_id: clientId,
            objectif: item.objectif,
            canal: item.canal,
            actif: item.actif,
            accepte_le: item.actif ? new Date() : null,
            retire_le: item.actif ? null : new Date(),
            version_consentement: CONSENT_VERSION,
            modifie_par_id: userId,
          },
          update: {
            actif: item.actif,
            accepte_le: item.actif ? new Date() : before?.accepte_le,
            retire_le: item.actif ? null : new Date(),
            version_consentement: CONSENT_VERSION,
            modifie_par_id: userId,
          },
        });
        if (!item.actif) {
          const reminderType = reminderTypeForPurpose(item.objectif);
          if (reminderType) {
            await tx.rappelApresVente.updateMany({
              where: {
                magasin_id: storeId,
                client_magasin_id: clientId,
                type: reminderType,
                canal: item.canal,
                statut: {
                  in: [
                    StatutRappelApresVente.EN_ATTENTE,
                    StatutRappelApresVente.ECHEC,
                    StatutRappelApresVente.EN_COURS,
                  ],
                },
              },
              data: { statut: StatutRappelApresVente.ANNULE },
            });
          }
        }
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: item.actif
            ? 'after_sales.consent_granted'
            : 'after_sales.consent_revoked',
          entityType: 'communication_consent',
          entityId: consent.id,
          description: `Consentement ${item.actif ? 'accordé' : 'retiré'} pour ${item.objectif} via ${item.canal}.`,
          before: before ? toJson({ actif: before.actif }) : undefined,
          after: toJson({
            objectif: item.objectif,
            canal: item.canal,
            actif: item.actif,
            version: CONSENT_VERSION,
          }),
        });
        if (item.actif && reminderTypeForPurpose(item.objectif)) {
          await this.scheduleLatestInvoiceForClient(tx, storeId, clientId);
        }
        updated.push(consent);
      }
      return updated.map(({ objectif, canal, actif, accepte_le, retire_le }) => ({
        objectif,
        canal,
        actif,
        accepte_le,
        retire_le,
      }));
    });
  }

  async unsubscribe(token: string) {
    if (!token || token.length > 200) return { ok: true };
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.prisma.$transaction(async (tx) => {
      const reminder = await tx.rappelApresVente.findFirst({
        where: {
          jeton_desinscription_hash: tokenHash,
          canal: CanalCommunicationMagasin.EMAIL,
        },
        select: {
          id: true,
          magasin_id: true,
          client_magasin_id: true,
          type: true,
          canal: true,
        },
      });
      if (!reminder) return;
      const objective = purposeForReminderType(reminder.type);
      await tx.consentementCommunicationMagasin.updateMany({
        where: {
          magasin_id: reminder.magasin_id,
          client_magasin_id: reminder.client_magasin_id,
          objectif: objective,
          canal: reminder.canal,
        },
        data: { actif: false, retire_le: new Date() },
      });
      await tx.rappelApresVente.updateMany({
        where: {
          magasin_id: reminder.magasin_id,
          client_magasin_id: reminder.client_magasin_id,
          type: reminder.type,
          canal: reminder.canal,
          statut: StatutRappelApresVente.EN_ATTENTE,
        },
        data: { statut: StatutRappelApresVente.ANNULE },
      });
      await tx.rappelApresVente.update({
        where: { id: reminder.id },
        data: { jeton_desinscription_hash: null },
      });
    });
    return { ok: true };
  }

  async onInvoiceIssued(tx: Tx, invoiceId: string, actorId?: string) {
    const invoice = await this.invoiceForAfterSales(tx, invoiceId);
    if (!invoice) return;
    await this.awardIfFullyPaid(tx, invoice);
    await this.scheduleRemindersForInvoice(tx, invoice);
    if (actorId) {
      await this.audit.record(tx, {
        storeId: invoice.magasin_id,
        actorId,
        action: 'after_sales.sale_processed',
        entityType: 'counter_invoice',
        entityId: invoice.id,
        description: 'Vérification fidélité et rappels après émission de facture.',
        metadata: { orderId: invoice.commande_id },
      });
    }
  }

  async onCounterPaymentRecorded(
    tx: Tx,
    orderId: string,
    paymentId: string,
    amount: Prisma.Decimal,
  ) {
    const invoices = await tx.factureComptoir.findMany({
      where: { commande_id: orderId },
      select: { id: true, magasin_id: true, commande_id: true },
    });
    for (const invoice of invoices) {
      await tx.paiementFactureComptoir.upsert({
        where: {
          facture_id_paiement_id: {
            facture_id: invoice.id,
            paiement_id: paymentId,
          },
        },
        create: {
          facture_id: invoice.id,
          paiement_id: paymentId,
          montant_inclus: amount,
          paye_le: new Date(),
        },
        update: {},
      });
      const detail = await this.invoiceForAfterSales(tx, invoice.id);
      if (!detail) continue;
      const paid = await this.netPaidForOrder(tx, orderId);
      const balance = Prisma.Decimal.max(
        detail.total_ttc.sub(paid),
        new Prisma.Decimal(0),
      );
      await tx.factureComptoir.update({
        where: { id: invoice.id },
        data: { montant_encaisse: paid, reste_a_payer: balance },
      });
      await this.awardIfFullyPaid(tx, {
        ...detail,
        montant_encaisse: paid,
        reste_a_payer: balance,
      });
    }
  }

  async onRefundRecorded(tx: Tx, orderId: string, actorId: string) {
    await this.reconcileInvoiceCorrection(tx, orderId, actorId);
    await tx.rappelApresVente.updateMany({
      where: {
        commande: { id: orderId },
        statut: {
          in: [
            StatutRappelApresVente.EN_ATTENTE,
            StatutRappelApresVente.ECHEC,
          ],
        },
      },
      data: { statut: StatutRappelApresVente.ANNULE },
    });
  }

  async onOrderCancelled(tx: Tx, orderId: string, actorId: string) {
    await this.reconcileInvoiceCorrection(tx, orderId, actorId, true);
    await tx.rappelApresVente.updateMany({
      where: {
        commande_id: orderId,
        statut: {
          in: [
            StatutRappelApresVente.EN_ATTENTE,
            StatutRappelApresVente.ECHEC,
          ],
        },
      },
      data: { statut: StatutRappelApresVente.ANNULE },
    });
  }

  async onCreditNoteIssued(
    tx: Tx,
    invoiceId: string,
    actorId: string,
  ) {
    const invoice = await tx.factureComptoir.findFirst({
      where: { id: invoiceId },
      select: { commande_id: true },
    });
    if (invoice) {
      await this.reconcileInvoiceCorrection(tx, invoice.commande_id, actorId);
    }
  }

  private async requireOwner(userId: string, storeId: string) {
    await this.storeAuthorization.requireMembership(userId, storeId, [
      RoleMembre.PROPRIETAIRE,
    ]);
    await this.storeAuthorization.requireFeature(storeId, 'stock_management');
  }

  private async lockAccount(tx: Tx, storeId: string, clientId: string) {
    const account = await tx.compteFideliteMagasin.upsert({
      where: { client_magasin_id: clientId },
      create: {
        magasin_id: storeId,
        client_magasin_id: clientId,
      },
      update: {},
      select: { id: true, solde_points: true },
    });
    await tx.$queryRaw`
      SELECT "id" FROM "store_loyalty_accounts"
      WHERE "id" = ${account.id}::uuid
      FOR UPDATE
    `;
    return tx.compteFideliteMagasin.findUniqueOrThrow({
      where: { id: account.id },
      select: { id: true, magasin_id: true, client_magasin_id: true, solde_points: true },
    });
  }

  private async expireAvailableLots(tx: Tx, account: { id: string; magasin_id: string; client_magasin_id: string }, now: Date) {
    const lots = await tx.mouvementPointFidelite.findMany({
      where: {
        compte_id: account.id,
        type: TypeMouvementFidelite.ATTRIBUTION,
        expire_le: { lte: now },
      },
      select: { id: true, points: true },
    });
    for (const lot of lots) {
      const priorExpiry = await tx.mouvementPointFidelite.findUnique({
        where: {
          magasin_id_cle_idempotence: {
            magasin_id: account.magasin_id,
            cle_idempotence: `expiry:${lot.id}`,
          },
        },
        select: { id: true },
      });
      if (priorExpiry) continue;
      const remaining = await this.availableFromLot(tx, lot.id, lot.points);
      if (remaining <= 0) continue;
      await tx.mouvementPointFidelite.create({
        data: {
          magasin_id: account.magasin_id,
          compte_id: account.id,
          client_magasin_id: account.client_magasin_id,
          lot_origine_id: lot.id,
          type: TypeMouvementFidelite.EXPIRATION,
          points: -remaining,
          cle_idempotence: `expiry:${lot.id}`,
          source_type: 'EXPIRATION',
          source_id: lot.id,
          note: 'Expiration après la durée configurée.',
        },
      });
      await tx.compteFideliteMagasin.update({
        where: { id: account.id },
        data: { solde_points: { decrement: remaining } },
      });
    }
  }

  private async availableLots(tx: Tx, accountId: string, now: Date) {
    const lots = await tx.mouvementPointFidelite.findMany({
      where: {
        compte_id: accountId,
        type: TypeMouvementFidelite.ATTRIBUTION,
        OR: [{ expire_le: null }, { expire_le: { gt: now } }],
      },
      select: { id: true, points: true, cree_le: true },
      orderBy: [{ cree_le: 'asc' }, { id: 'asc' }],
    });
    const available = [];
    for (const lot of lots) {
      const remaining = await this.availableFromLot(tx, lot.id, lot.points);
      if (remaining > 0) available.push({ ...lot, available: remaining });
    }
    return available;
  }

  private async availableFromLot(tx: Tx, lotId: string, initial: number) {
    const allocated = await tx.mouvementPointFidelite.aggregate({
      where: { lot_origine_id: lotId },
      _sum: { points: true },
    });
    return Math.max(0, initial + (allocated._sum.points ?? 0));
  }

  private async invoiceForAfterSales(tx: Tx, invoiceId: string) {
    return tx.factureComptoir.findFirst({
      where: { id: invoiceId },
      select: {
        id: true,
        magasin_id: true,
        commande_id: true,
        mode: true,
        total_ttc: true,
        total_timbre: true,
        emise_le: true,
        lignes: { select: { total_ttc: true } },
        commande: {
          select: {
            client_magasin_id: true,
            canal_vente: true,
            articles: {
              select: {
                stock: {
                  select: {
                    type_article: true,
                    duree_approvisionnement_lentilles_jours: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  private async netPaidForOrder(tx: Tx, orderId: string) {
    const payments = await tx.paiement.findMany({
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
      select: {
        montant: true,
        remboursements: {
          where: { statut: StatutRemboursement.REUSSI },
          select: { montant: true },
        },
      },
    });
    return payments.reduce((total, payment) => {
      const refunds = payment.remboursements.reduce(
        (sum, refund) => sum.add(refund.montant),
        new Prisma.Decimal(0),
      );
      return total.add(Prisma.Decimal.max(payment.montant.sub(refunds), 0));
    }, new Prisma.Decimal(0));
  }

  private async awardIfFullyPaid(tx: Tx, invoice: NonNullable<Awaited<ReturnType<AfterSalesService['invoiceForAfterSales']>>> & { montant_encaisse?: Prisma.Decimal; reste_a_payer?: Prisma.Decimal }) {
    if (
      invoice.commande.canal_vente !== CanalVenteCommande.COMPTOIR ||
      !invoice.commande.client_magasin_id
    ) {
      return;
    }
    const settings = await tx.configurationFideliteMagasin.findUnique({
      where: { magasin_id: invoice.magasin_id },
    });
    if (!settings?.actif) return;
    const netPaid = await this.netPaidForOrder(tx, invoice.commande_id);
    if (netPaid.lt(invoice.total_ttc)) return;
    const productTtc = invoice.lignes.reduce(
      (sum, line) => sum.add(line.total_ttc),
      new Prisma.Decimal(0),
    );
    const points = productTtc
      .mul(settings.points_par_dinar)
      .floor()
      .toNumber();
    if (points <= 0) return;
    if (!Number.isSafeInteger(points) || points > 2_147_483_647) {
      throw new ConflictException('Le montant ne permet pas de calculer des points fiables.');
    }

    const account = await this.lockAccount(
      tx,
      invoice.magasin_id,
      invoice.commande.client_magasin_id,
    );
    const key = `counter-order:${invoice.commande_id}:earn`;
    const existing = await tx.mouvementPointFidelite.findUnique({
      where: {
        magasin_id_cle_idempotence: {
          magasin_id: invoice.magasin_id,
          cle_idempotence: key,
        },
      },
      select: { id: true },
    });
    if (existing) return;
    const expiry = new Date(invoice.emise_le);
    expiry.setMonth(expiry.getMonth() + settings.expiration_mois);
    await tx.mouvementPointFidelite.create({
      data: {
        magasin_id: invoice.magasin_id,
        compte_id: account.id,
        client_magasin_id: invoice.commande.client_magasin_id,
        facture_id: invoice.id,
        type: TypeMouvementFidelite.ATTRIBUTION,
        points,
        cle_idempotence: key,
        source_type: 'FACTURE_COMPTOIR',
        source_id: invoice.commande_id,
        expire_le: expiry,
        note: 'Points calculés sur le TTC des produits, hors timbre.',
      },
    });
    await tx.compteFideliteMagasin.update({
      where: { id: account.id },
      data: { solde_points: { increment: points } },
    });
  }

  private async reconcileInvoiceCorrection(
    tx: Tx,
    orderId: string,
    actorId: string,
    cancelled = false,
  ) {
    const invoice = await tx.factureComptoir.findFirst({
      where: { commande_id: orderId },
      orderBy: { emise_le: 'desc' },
      select: {
        id: true,
        magasin_id: true,
        commande_id: true,
        total_ttc: true,
        total_timbre: true,
        lignes: { select: { total_ttc: true } },
        avoirs: {
          where: { remboursement_id: null },
          select: { id: true, total_ttc: true },
        },
        commande: { select: { client_magasin_id: true } },
      },
    });
    if (!invoice?.commande.client_magasin_id) return;
    const account = await tx.compteFideliteMagasin.findUnique({
      where: { client_magasin_id: invoice.commande.client_magasin_id },
      select: { id: true, magasin_id: true, client_magasin_id: true },
    });
    if (!account || account.magasin_id !== invoice.magasin_id) return;
    const award = await tx.mouvementPointFidelite.findFirst({
      where: {
        magasin_id: invoice.magasin_id,
        cle_idempotence: `counter-order:${orderId}:earn`,
        type: TypeMouvementFidelite.ATTRIBUTION,
      },
      select: { id: true, points: true },
    });
    if (!award) return;

    const refunds = await tx.remboursement.aggregate({
      where: { commande_id: orderId, statut: StatutRemboursement.REUSSI },
      _sum: { montant: true },
    });
    const unlinkedCredits = invoice.avoirs.reduce(
      (sum, credit) => sum.add(credit.total_ttc),
      new Prisma.Decimal(0),
    );
    const correctedAmount = (refunds._sum.montant ?? new Prisma.Decimal(0))
      .add(unlinkedCredits);
    const productTtc = invoice.lignes.reduce(
      (sum, line) => sum.add(line.total_ttc),
      new Prisma.Decimal(0),
    );
    const correctionRatio =
      productTtc.lte(0) || correctedAmount.lte(0)
        ? 0
        : Math.min(1, correctedAmount.div(productTtc).toNumber());
    const target = cancelled
      ? award.points
      : Math.min(award.points, Math.floor(award.points * correctionRatio));
    if (target <= 0) return;
    const correctionMoves = await tx.mouvementPointFidelite.findMany({
      where: {
        lot_origine_id: award.id,
        type: {
          in: [
            TypeMouvementFidelite.REMBOURSEMENT,
            TypeMouvementFidelite.AVOIR,
            TypeMouvementFidelite.ANNULATION,
          ],
        },
      },
      select: { points: true },
    });
    const alreadyRecovered = correctionMoves.reduce(
      (sum, movement) => sum + Math.abs(movement.points),
      0,
    );
    const requested = Math.max(0, target - alreadyRecovered);
    if (requested === 0) return;
    const lockedAccount = await this.lockAccount(
      tx,
      invoice.magasin_id,
      invoice.commande.client_magasin_id,
    );
    const available = await this.availableFromLot(tx, award.id, award.points);
    const recovered = Math.min(requested, available);
    if (recovered > 0) {
      const type = cancelled
        ? TypeMouvementFidelite.ANNULATION
        : unlinkedCredits.gt(0)
          ? TypeMouvementFidelite.AVOIR
          : TypeMouvementFidelite.REMBOURSEMENT;
      await tx.mouvementPointFidelite.create({
        data: {
          magasin_id: invoice.magasin_id,
          compte_id: lockedAccount.id,
          client_magasin_id: invoice.commande.client_magasin_id,
          facture_id: invoice.id,
          lot_origine_id: award.id,
          type,
          points: -recovered,
          cle_idempotence: `correction:${invoice.id}:${target}`,
          source_type: 'CORRECTION',
          source_id: invoice.id,
          cree_par_id: actorId,
          note: cancelled
            ? target > recovered
              ? `Annulation; ${target - recovered} points déjà dépensés ou expirés.`
              : 'Annulation de la vente comptoir.'
            :
            target > recovered
              ? `Récupération partielle; ${target - recovered} points déjà dépensés ou expirés.`
              : 'Correction de points liée à un remboursement ou un avoir.',
        },
      });
      await tx.compteFideliteMagasin.update({
        where: { id: lockedAccount.id },
        data: { solde_points: { decrement: recovered } },
      });
    }
    await this.audit.record(tx, {
      storeId: invoice.magasin_id,
      actorId,
      action: 'loyalty.points_corrected',
      entityType: 'loyalty_account',
      entityId: lockedAccount.id,
      description: 'Les points ont été corrigés après un remboursement ou un avoir.',
      after: {
        pointsDemandes: requested,
        pointsRecuperes: recovered,
        pointsNonRecuperables: requested - recovered,
        invoiceId: invoice.id,
      },
    });
  }

  private async scheduleRemindersForInvoice(tx: Tx, invoice: NonNullable<Awaited<ReturnType<AfterSalesService['invoiceForAfterSales']>>>) {
    const clientId = invoice.commande.client_magasin_id;
    if (
      !clientId ||
      invoice.commande.canal_vente !== CanalVenteCommande.COMPTOIR
    ) {
      return;
    }
    const settings = await tx.reglesRappelsApresVente.findUnique({
      where: { magasin_id: invoice.magasin_id },
    });
    if (!settings || (!settings.controle_vue_actif && !settings.lentilles_actif)) {
      return;
    }
    const items = invoice.commande.articles
      .map((article) => article.stock)
      .filter((stock) => stock !== null);
    const opticalTypes = new Set<TypeArticleStock>([
        TypeArticleStock.MONTURE,
        TypeArticleStock.VERRE_VUE,
        TypeArticleStock.VERRE_SOLEIL,
        TypeArticleStock.LENTILLE,
      ]);
    const opticalSale = items.some(
      (stock) => stock.type_article !== null && opticalTypes.has(stock.type_article),
    );
    if (!opticalSale) return;

    await tx.rappelApresVente.updateMany({
      where: {
        magasin_id: invoice.magasin_id,
        client_magasin_id: clientId,
        statut: {
          in: [
            StatutRappelApresVente.EN_ATTENTE,
            StatutRappelApresVente.ECHEC,
            StatutRappelApresVente.EN_COURS,
          ],
        },
      },
      data: { statut: StatutRappelApresVente.ANNULE },
    });

    const client = await tx.clientMagasin.findFirst({
      where: { id: clientId, magasin_id: invoice.magasin_id, supprime_le: null },
      select: { utilisateur_id: true, email: true },
    });
    if (!client) return;
    const types: Array<{ type: TypeRappelApresVente; date: Date }> = [];
    if (settings.controle_vue_actif) {
      const due = new Date(invoice.emise_le);
      due.setMonth(due.getMonth() + settings.controle_vue_mois);
      types.push({ type: TypeRappelApresVente.CONTROLE_VUE, date: due });
    }
    if (settings.lentilles_actif) {
      const days = items
        .filter((stock) => stock.type_article === TypeArticleStock.LENTILLE)
        .map((stock) => stock.duree_approvisionnement_lentilles_jours)
        .filter((value): value is number => value !== null);
      if (days.length > 0) {
        types.push({
          type: TypeRappelApresVente.RENOUVELLEMENT_LENTILLES,
          date: new Date(invoice.emise_le.getTime() + Math.min(...days) * 86_400_000),
        });
      }
    }

    for (const { type, date } of types) {
      const objective = purposeForReminderType(type);
      const consents = await tx.consentementCommunicationMagasin.findMany({
        where: {
          magasin_id: invoice.magasin_id,
          client_magasin_id: clientId,
          objectif: objective,
          actif: true,
        },
        select: { canal: true },
      });
      for (const consent of consents) {
        if (
          consent.canal === CanalCommunicationMagasin.EMAIL &&
          !client.email
        ) {
          continue;
        }
        if (
          consent.canal === CanalCommunicationMagasin.DANS_APPLICATION &&
          !client.utilisateur_id
        ) {
          continue;
        }
        await tx.rappelApresVente.upsert({
          where: {
            commande_id_type_canal_relance_index: {
              commande_id: invoice.commande_id,
              type,
              canal: consent.canal,
              relance_index: 0,
            },
          },
          create: {
            magasin_id: invoice.magasin_id,
            client_magasin_id: clientId,
            commande_id: invoice.commande_id,
            type,
            canal: consent.canal,
            prevu_le: date,
          },
          update: {
            statut: StatutRappelApresVente.EN_ATTENTE,
            prevu_le: date,
          },
        });
      }
    }
  }

  private async scheduleLatestInvoiceForClient(
    tx: Tx,
    storeId: string,
    clientId: string,
  ) {
    const invoice = await tx.factureComptoir.findFirst({
      where: {
        magasin_id: storeId,
        commande: { client_magasin_id: clientId, canal_vente: CanalVenteCommande.COMPTOIR },
      },
      orderBy: { emise_le: 'desc' },
      select: { id: true },
    });
    if (!invoice) return;
    const detail = await this.invoiceForAfterSales(tx, invoice.id);
    if (detail) await this.scheduleRemindersForInvoice(tx, detail);
  }

  async processDueReminders(now = new Date()) {
    await this.processExpiringLots(now);
    const reminders = await this.prisma.rappelApresVente.findMany({
      where: {
        statut: { in: [StatutRappelApresVente.EN_ATTENTE, StatutRappelApresVente.ECHEC] },
        prevu_le: { lte: now },
        nombre_tentatives: { lt: 3 },
      },
      select: { id: true },
      orderBy: [{ prevu_le: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    for (const reminder of reminders) {
      try {
        await this.processReminder(reminder.id, now);
      } catch (error) {
        this.logFailure(error);
      }
    }
    return reminders.length;
  }

  private async processExpiringLots(now: Date) {
    const lots = await this.prisma.mouvementPointFidelite.findMany({
      where: {
        type: TypeMouvementFidelite.ATTRIBUTION,
        expire_le: { lte: now },
      },
      select: { compte_id: true },
      distinct: ['compte_id'],
      take: 100,
    });
    for (const { compte_id: accountId } of lots) {
      await this.prisma.$transaction(async (tx) => {
        const account = await tx.compteFideliteMagasin.findUnique({
          where: { id: accountId },
          select: { id: true, magasin_id: true, client_magasin_id: true },
        });
        if (!account) return;
        const locked = await this.lockAccount(
          tx,
          account.magasin_id,
          account.client_magasin_id,
        );
        await this.expireAvailableLots(tx, locked, now);
      });
    }
  }

  private async processReminder(reminderId: string, now: Date) {
    const claim = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "store_after_sales_reminders"
        WHERE "id" = ${reminderId}::uuid
          AND "statut" IN ('PENDING', 'FAILED')
          AND "prevu_le" <= ${now}
          AND "nombre_tentatives" < 3
        FOR UPDATE
      `;
      if (rows.length === 0) return null;
      const reminder = await tx.rappelApresVente.findUnique({
        where: { id: reminderId },
        select: {
          id: true,
          magasin_id: true,
          client_magasin_id: true,
          commande_id: true,
          type: true,
          canal: true,
          relance_index: true,
          commande: { select: { factures_comptoir: { select: { emise_le: true } } } },
          client_magasin: {
            select: { utilisateur_id: true, email: true },
          },
          magasin: { select: { nom: true } },
        },
      });
      if (!reminder) return null;
      const objective = purposeForReminderType(reminder.type);
      const consent = await tx.consentementCommunicationMagasin.findFirst({
        where: {
          magasin_id: reminder.magasin_id,
          client_magasin_id: reminder.client_magasin_id,
          objectif: objective,
          canal: reminder.canal,
          actif: true,
        },
        select: { id: true },
      });
      const sourceInvoice = reminder.commande.factures_comptoir
        .sort((a, b) => b.emise_le.getTime() - a.emise_le.getTime())[0];
      const newerSale = sourceInvoice
        ? await tx.commande.findFirst({
            where: {
              id: { not: reminder.commande_id },
              magasin_id: reminder.magasin_id,
              client_magasin_id: reminder.client_magasin_id,
              canal_vente: CanalVenteCommande.COMPTOIR,
              factures_comptoir: { some: { emise_le: { gt: sourceInvoice.emise_le } } },
            },
            select: { id: true },
          })
        : null;
      if (!consent || newerSale) {
        await tx.rappelApresVente.update({
          where: { id: reminderId },
          data: { statut: StatutRappelApresVente.ANNULE },
        });
        return null;
      }
      if (
        (reminder.canal === CanalCommunicationMagasin.EMAIL &&
          !reminder.client_magasin.email) ||
        (reminder.canal === CanalCommunicationMagasin.DANS_APPLICATION &&
          !reminder.client_magasin.utilisateur_id)
      ) {
        await tx.rappelApresVente.update({
          where: { id: reminderId },
          data: { statut: StatutRappelApresVente.ANNULE },
        });
        return null;
      }
      const token =
        reminder.canal === CanalCommunicationMagasin.EMAIL
          ? randomBytes(32).toString('base64url')
          : null;
      await tx.rappelApresVente.update({
        where: { id: reminderId },
        data: {
          statut: StatutRappelApresVente.EN_COURS,
          nombre_tentatives: { increment: 1 },
          derniere_erreur: null,
          jeton_desinscription_hash: token
            ? createHash('sha256').update(token).digest('hex')
            : null,
        },
      });
      return { reminder, token };
    });
    if (!claim) return;

    try {
      const stillConsented = await this.prisma.consentementCommunicationMagasin.findFirst({
        where: {
          magasin_id: claim.reminder.magasin_id,
          client_magasin_id: claim.reminder.client_magasin_id,
          objectif: purposeForReminderType(claim.reminder.type),
          canal: claim.reminder.canal,
          actif: true,
        },
        select: { id: true },
      });
      const stillProcessing = await this.prisma.rappelApresVente.findFirst({
        where: {
          id: reminderId,
          statut: StatutRappelApresVente.EN_COURS,
        },
        select: { id: true },
      });
      if (!stillConsented || !stillProcessing) return;
      if (claim.reminder.canal === CanalCommunicationMagasin.DANS_APPLICATION) {
        await this.prisma.$transaction(async (tx) => {
          const latest = await tx.rappelApresVente.findUnique({
            where: { id: reminderId },
            select: { statut: true },
          });
          if (latest?.statut !== StatutRappelApresVente.EN_COURS) return;
          await tx.notification.create({
            data: {
              utilisateur_id: claim.reminder.client_magasin.utilisateur_id!,
              type: TypeNotification.RAPPEL_APRES_VENTE,
              titre: 'Un message de votre opticien',
              contenu: 'Votre boutique vous invite à reprendre contact.',
              donnees: { reminderId },
            },
          });
          await this.completeReminder(tx, claim.reminder, now);
        });
      } else {
        await this.sendReminderEmail(
          claim.reminder.client_magasin.email!,
          claim.reminder.magasin.nom,
          claim.token!,
        );
        await this.prisma.$transaction(async (tx) => {
          await this.completeReminder(tx, claim.reminder, now);
        });
      }
    } catch (error) {
      await this.prisma.rappelApresVente.updateMany({
        where: {
          id: reminderId,
          statut: StatutRappelApresVente.EN_COURS,
        },
        data: {
          statut: StatutRappelApresVente.ECHEC,
          derniere_erreur: error instanceof Error ? error.message.slice(0, 500) : 'Erreur inconnue',
        },
      });
      throw error;
    }
  }

  private async completeReminder(
    tx: Tx,
    reminder: {
      id: string;
      magasin_id: string;
      client_magasin_id: string;
      commande_id: string;
      type: TypeRappelApresVente;
      canal: CanalCommunicationMagasin;
      relance_index: number;
    },
    now: Date,
  ) {
    await tx.rappelApresVente.update({
      where: { id: reminder.id },
      data: {
        statut: StatutRappelApresVente.ENVOYE,
        envoye_le: now,
        derniere_erreur: null,
      },
    });
    if (reminder.relance_index !== 0) return;
    const settings = await tx.reglesRappelsApresVente.findUnique({
      where: { magasin_id: reminder.magasin_id },
      select: { delai_relance_jours: true },
    });
    const consent = await tx.consentementCommunicationMagasin.findFirst({
      where: {
        magasin_id: reminder.magasin_id,
        client_magasin_id: reminder.client_magasin_id,
        objectif: purposeForReminderType(reminder.type),
        canal: reminder.canal,
        actif: true,
      },
      select: { id: true },
    });
    if (!settings || !consent) return;
    const followupDate = new Date(
      now.getTime() + settings.delai_relance_jours * 86_400_000,
    );
    await tx.rappelApresVente.upsert({
      where: {
        commande_id_type_canal_relance_index: {
          commande_id: reminder.commande_id,
          type: reminder.type,
          canal: reminder.canal,
          relance_index: 1,
        },
      },
      create: {
        magasin_id: reminder.magasin_id,
        client_magasin_id: reminder.client_magasin_id,
        commande_id: reminder.commande_id,
        type: reminder.type,
        canal: reminder.canal,
        relance_index: 1,
        prevu_le: followupDate,
      },
      update: {
        statut: StatutRappelApresVente.EN_ATTENTE,
        prevu_le: followupDate,
      },
    });
  }

  private async sendReminderEmail(
    email: string,
    storeName: string,
    token: string,
  ) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const unsubscribeBase = process.env.AFTER_SALES_UNSUBSCRIBE_URL;
    if (!apiKey || !from || !unsubscribeBase) {
      throw new ServiceUnavailableException(
        'L’envoi des rappels e-mail n’est pas configuré.',
      );
    }
    const unsubscribeUrl = new URL(unsubscribeBase);
    unsubscribeUrl.searchParams.set('token', token);
    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: 'Un message de votre opticien',
          text: `${storeName} vous invite à reprendre contact avec la boutique. Ce message ne contient aucune donnée médicale.\n\nPour ne plus recevoir ces rappels, désabonnez-vous ici : ${unsubscribeUrl.toString()}`,
        }),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Le service d’envoi des rappels e-mail est momentanément indisponible.',
      );
    }
    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Le rappel e-mail n’a pas pu être envoyé.',
      );
    }
  }

  private logFailure(error: unknown) {
    this.logger.error(
      'Unable to process after-sales reminders',
      error instanceof Error ? error.stack : undefined,
    );
  }
}

function reminderTypeForPurpose(
  objective: ObjectifCommunicationMagasin,
): TypeRappelApresVente | null {
  if (objective === ObjectifCommunicationMagasin.CONTROLE_VUE) {
    return TypeRappelApresVente.CONTROLE_VUE;
  }
  if (objective === ObjectifCommunicationMagasin.RENOUVELLEMENT_LENTILLES) {
    return TypeRappelApresVente.RENOUVELLEMENT_LENTILLES;
  }
  return null;
}

function purposeForReminderType(
  type: TypeRappelApresVente,
): ObjectifCommunicationMagasin {
  return type === TypeRappelApresVente.CONTROLE_VUE
    ? ObjectifCommunicationMagasin.CONTROLE_VUE
    : ObjectifCommunicationMagasin.RENOUVELLEMENT_LENTILLES;
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
