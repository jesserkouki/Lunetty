import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CanalVenteCommande,
  ModeDocumentFiscal,
  Prisma,
  RoleMembre,
  StatutCommande,
  StatutPaiement,
  StatutRemboursement,
  TypeArticleStock,
  TypeSequenceDocumentFiscal,
} from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AfterSalesService } from '../after-sales/after-sales.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PaginationDto, paginated } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCreditNoteDto } from './dto/create-credit-note.dto';
import { ConfirmCounterOrderRegularizationDto } from './dto/confirm-counter-order-regularization.dto';
import { ConfirmInvoiceIssueDto } from './dto/confirm-invoice-issue.dto';
import { UpdateBillingProfileDto } from './dto/update-billing-profile.dto';
import { ValidateBillingProfileDto } from './dto/validate-billing-profile.dto';
import { createFiscalPdf } from './fiscal-pdf';
import { formatFiscalDocumentNumber } from './fiscal-math';
import { calculateCounterOrderRegularization } from './counter-order-regularization-math';
import { allocateCreditAmount, calculateCreditStamp } from './credit-note-math';

const invoiceSummarySelect = {
  id: true,
  commande_id: true,
  mode: true,
  numero: true,
  devise: true,
  emise_le: true,
  total_ht: true,
  total_tva: true,
  total_timbre: true,
  total_ttc: true,
  montant_encaisse: true,
  reste_a_payer: true,
  client_snapshot: true,
} satisfies Prisma.FactureComptoirSelect;

const creditNoteSummarySelect = {
  id: true,
  facture_id: true,
  remboursement_id: true,
  mode: true,
  numero: true,
  devise: true,
  motif: true,
  emis_le: true,
  total_ht: true,
  total_tva: true,
  total_timbre: true,
  total_ttc: true,
} satisfies Prisma.AvoirComptoirSelect;

const counterOrderRegularizationSelect = {
  id: true,
  numero_commande: true,
  statut: true,
  canal_vente: true,
  devise: true,
  sous_total: true,
  total_remise: true,
  total_taxes: true,
  total_timbre_fiscal: true,
  total_general: true,
  ventilation_taxes: true,
  articles: {
    select: {
      id: true,
      instantane_nom_produit: true,
      instantane_variante: true,
      quantite: true,
      prix_unitaire: true,
      total_ligne: true,
      instantane_taxe: true,
      stock: { select: { type_article: true } },
    },
    orderBy: { id: 'asc' },
  },
  paiements: {
    select: {
      id: true,
      statut: true,
      montant: true,
      paye_le: true,
      mode_encaissement: true,
      remboursements: {
        where: { statut: StatutRemboursement.REUSSI },
        select: { montant: true },
      },
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.CommandeSelect;

const invoiceOrderSelect = {
  id: true,
  numero_commande: true,
  statut: true,
  devise: true,
  sous_total: true,
  total_remise: true,
  total_taxes: true,
  total_timbre_fiscal: true,
  total_general: true,
  ventilation_taxes: true,
  terminee_le: true,
  client_magasin: {
    select: {
      prenom: true,
      nom: true,
      telephone: true,
      email: true,
      adresse_ligne: true,
      adresse_ville: true,
      identifiant_fiscal: true,
    },
  },
  articles: {
    select: {
      id: true,
      instantane_nom_produit: true,
      quantite: true,
      prix_unitaire: true,
      montant_remise: true,
      total_ligne: true,
      instantane_taxe: true,
    },
    orderBy: { id: 'asc' },
  },
  paiements: {
    select: {
      id: true,
      statut: true,
      montant: true,
      paye_le: true,
      mode_encaissement: true,
      remboursements: {
        where: { statut: StatutRemboursement.REUSSI },
        select: { montant: true },
      },
    },
    orderBy: { cree_le: 'asc' },
  },
} satisfies Prisma.CommandeSelect;

type InvoiceOrder = Prisma.CommandeGetPayload<{
  select: typeof invoiceOrderSelect;
}>;
const invoicePaymentStatuses = new Set<StatutPaiement>([
  StatutPaiement.REUSSI,
  StatutPaiement.PARTIELLEMENT_REMBOURSE,
  StatutPaiement.REMBOURSE,
]);

type FiscalProfile = Prisma.ConfigurationFacturationMagasinGetPayload<{
  include: { taux_tva: true };
}>;

@Injectable()
export class InvoicingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
    private readonly afterSales: AfterSalesService,
  ) {}

  async getBillingProfile(userId: string, storeId: string) {
    await this.requireOwner(userId, storeId);
    return this.prisma.configurationFacturationMagasin.findUnique({
      where: { magasin_id: storeId },
      include: {
        taux_tva: { orderBy: [{ categorie: 'asc' }, { effectif_le: 'desc' }] },
      },
    });
  }

  async updateBillingProfile(
    userId: string,
    storeId: string,
    input: UpdateBillingProfileDto,
  ) {
    await this.requireOwner(userId, storeId);
    this.validateProfileInput(input);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.configurationFacturationMagasin.findUnique({
        where: { magasin_id: storeId },
        select: { id: true, version: true },
      });
      const profile = current
        ? await tx.configurationFacturationMagasin.update({
            where: { id: current.id },
            data: {
              raison_sociale: input.raison_sociale.trim(),
              adresse_fiscale: input.adresse_fiscale.trim(),
              identifiant_fiscal: optionalTrimmed(input.identifiant_fiscal),
              registre_commerce: optionalTrimmed(input.registre_commerce),
              telephone: optionalTrimmed(input.telephone),
              email: optionalTrimmed(input.email),
              format_numero_facture: input.format_numero_facture.trim(),
              format_numero_avoir: input.format_numero_avoir.trim(),
              montant_timbre: new Prisma.Decimal(input.montant_timbre),
              timbre_a_rendre_avoir: input.timbre_a_rendre_avoir,
              configuration_validee_le: null,
              configuration_validee_par_id: null,
              version: { increment: 1 },
            },
          })
        : await tx.configurationFacturationMagasin.create({
            data: {
              magasin_id: storeId,
              raison_sociale: input.raison_sociale.trim(),
              adresse_fiscale: input.adresse_fiscale.trim(),
              identifiant_fiscal: optionalTrimmed(input.identifiant_fiscal),
              registre_commerce: optionalTrimmed(input.registre_commerce),
              telephone: optionalTrimmed(input.telephone),
              email: optionalTrimmed(input.email),
              format_numero_facture: input.format_numero_facture.trim(),
              format_numero_avoir: input.format_numero_avoir.trim(),
              montant_timbre: new Prisma.Decimal(input.montant_timbre),
              timbre_a_rendre_avoir: input.timbre_a_rendre_avoir,
            },
          });

      for (const rateInput of input.taux_tva) {
        const effectiveAt = dateOnly(rateInput.effectif_le);
        const rate = new Prisma.Decimal(rateInput.taux);
        const existingAtDate = await tx.tauxTvaMagasin.findUnique({
          where: {
            profil_id_categorie_effectif_le: {
              profil_id: profile.id,
              categorie: rateInput.categorie,
              effectif_le: effectiveAt,
            },
          },
        });
        if (existingAtDate) {
          if (!existingAtDate.taux.equals(rate)) {
            throw new ConflictException(
              'Un taux déjà enregistré à cette date ne peut pas être remplacé; ajoutez une nouvelle date d’effet.',
            );
          }
          continue;
        }
        const latest = await tx.tauxTvaMagasin.findFirst({
          where: { profil_id: profile.id, categorie: rateInput.categorie },
          orderBy: { effectif_le: 'desc' },
        });
        if (latest && effectiveAt <= latest.effectif_le) {
          throw new ConflictException(
            'Une nouvelle règle de TVA doit prendre effet après la règle déjà enregistrée.',
          );
        }
        if (latest && latest.termine_le === null) {
          await tx.tauxTvaMagasin.update({
            where: { id: latest.id },
            data: { termine_le: previousDay(effectiveAt) },
          });
        }
        await tx.tauxTvaMagasin.create({
          data: {
            profil_id: profile.id,
            categorie: rateInput.categorie,
            taux: rate,
            effectif_le: effectiveAt,
          },
        });
      }

      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'invoice.billing_profile_updated',
        entityType: 'billing_profile',
        entityId: profile.id,
        description: 'Configuration de facturation modifiée',
        before: current ? { version: current.version } : undefined,
        after: {
          version: profile.version,
          categories: input.taux_tva.map((rate) => rate.categorie),
          validationInvalidated: true,
        },
      });
      return tx.configurationFacturationMagasin.findUniqueOrThrow({
        where: { magasin_id: storeId },
        include: {
          taux_tva: {
            orderBy: [{ categorie: 'asc' }, { effectif_le: 'desc' }],
          },
        },
      });
    });
  }

  async validateBillingProfile(
    userId: string,
    storeId: string,
    input: ValidateBillingProfileDto,
  ) {
    await this.requireOwner(userId, storeId);
    if (input.confirmation_comptable !== true) {
      throw new BadRequestException(
        'La confirmation de validation comptable est obligatoire.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const profile = await this.requireCompleteProfile(tx, storeId);
      const validatedAt = new Date();
      const updated = await tx.configurationFacturationMagasin.update({
        where: { id: profile.id },
        data: {
          configuration_validee_le: validatedAt,
          configuration_validee_par_id: userId,
        },
        select: {
          id: true,
          configuration_validee_le: true,
          configuration_validee_par_id: true,
          version: true,
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'invoice.billing_profile_validated',
        entityType: 'billing_profile',
        entityId: profile.id,
        description: 'Configuration fiscale déclarée validée par le comptable',
        after: {
          version: profile.version,
          reference: input.reference_validation?.trim() || null,
        },
      });
      return updated;
    });
  }

  async previewCounterOrderRegularization(
    userId: string,
    storeId: string,
    orderId: string,
  ) {
    await this.requireOwner(userId, storeId);
    return this.prisma.$transaction(async (tx) => {
      const context = await this.getCounterOrderRegularizationContext(
        tx,
        storeId,
        orderId,
      );
      return context.preview;
    });
  }

  async confirmCounterOrderRegularization(
    userId: string,
    storeId: string,
    orderId: string,
    input: ConfirmCounterOrderRegularizationDto,
  ) {
    await this.requireOwner(userId, storeId);
    if (input.confirmation !== true) {
      throw new BadRequestException(
        'La confirmation explicite du propriétaire est obligatoire.',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "commandes"
          WHERE "id" = ${orderId}::uuid
            AND "magasin_id" = ${storeId}::uuid
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException('Commande de comptoir introuvable.');
        }
        const context = await this.getCounterOrderRegularizationContext(
          tx,
          storeId,
          orderId,
        );
        if (input.preview_hash !== context.preview.preview_hash) {
          throw new ConflictException(
            'La commande ou la configuration fiscale a changé. Rechargez l’aperçu avant de confirmer.',
          );
        }

        const regularizedAt = new Date();
        const taxBreakdown = {
          mode_prix: 'TTC',
          statut: 'REGULARISE',
          regularise_le: regularizedAt.toISOString(),
          version_configuration: context.profile.version,
          total_ht: context.calculation.totalHt.toFixed(3),
          total_tva: context.calculation.totalVat.toFixed(3),
          total_timbre: context.calculation.stamp.toFixed(3),
          total_ttc: context.calculation.totalTtc.toFixed(3),
          timbre_absorbe_par_magasin: context.calculation.stamp.greaterThan(0),
          ventilation_tva: context.calculation.rates.map((rate) => ({
            taux_tva: rate.rate.toString(),
            total_ht: rate.totalHt.toFixed(3),
            total_tva: rate.totalVat.toFixed(3),
            total_ttc: rate.totalTtc.toFixed(3),
          })),
          apercu_hash: context.preview.preview_hash,
        } satisfies Prisma.InputJsonObject;

        const updatedOrder = await tx.commande.update({
          where: { id: orderId },
          data: {
            sous_total: context.calculation.totalHt,
            total_remise: context.order.total_remise.add(
              context.calculation.stamp,
            ),
            total_taxes: context.calculation.totalVat,
            total_timbre_fiscal: context.calculation.stamp,
            ventilation_taxes: taxBreakdown,
            articles: {
              update: context.calculation.lineSnapshots.map((line) => ({
                where: { id: line.id },
                data: { instantane_taxe: line.snapshot },
              })),
            },
          },
          select: {
            id: true,
            numero_commande: true,
            total_general: true,
            sous_total: true,
            total_remise: true,
            total_taxes: true,
            total_timbre_fiscal: true,
          },
        });
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'invoice.counter_order_regularized',
          entityType: 'counter_order',
          entityId: orderId,
          description: `Commande ${updatedOrder.numero_commande} régularisée après confirmation du propriétaire`,
          reason:
            'Régularisation fiscale confirmée à partir du total TTC convenu.',
          before: {
            totalTtc: context.order.total_general.toFixed(3),
            totalPaid: context.paidTotal.toFixed(3),
            status: 'NON_FACTURABLE',
          },
          after: {
            totalTtc: updatedOrder.total_general.toFixed(3),
            totalPaid: context.paidTotal.toFixed(3),
            totalHt: updatedOrder.sous_total.toFixed(3),
            totalVat: updatedOrder.total_taxes.toFixed(3),
            stamp: updatedOrder.total_timbre_fiscal.toFixed(3),
            stampAbsorbedByStore: context.calculation.stamp.greaterThan(0),
            paymentsUnchanged: true,
            configurationVersion: context.profile.version,
          },
        });
        return {
          order_id: updatedOrder.id,
          numero_commande: updatedOrder.numero_commande,
          total_ht: updatedOrder.sous_total,
          total_tva: updatedOrder.total_taxes,
          total_timbre: updatedOrder.total_timbre_fiscal,
          total_ttc: updatedOrder.total_general,
          montant_encaisse: context.paidTotal,
          reste_a_payer: updatedOrder.total_general.sub(context.paidTotal),
          timbre_absorbe_par_magasin: context.calculation.stamp.greaterThan(0),
        };
      },
      { maxWait: 30_000, timeout: 60_000 },
    );
  }

  async listInvoices(
    userId: string,
    storeId: string,
    pagination: PaginationDto,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.view',
    );
    const where: Prisma.FactureComptoirWhereInput = { magasin_id: storeId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.factureComptoir.findMany({
        where,
        select: {
          ...invoiceSummarySelect,
          avoirs: { select: creditNoteSummarySelect },
          commande: {
            select: { numero_commande: true, statut: true, terminee_le: true },
          },
        },
        orderBy: { emise_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.factureComptoir.count({ where }),
    ]);
    return paginated(data, total, pagination.page, pagination.limit);
  }

  async listOrdersAwaitingInvoice(
    userId: string,
    storeId: string,
    pagination: PaginationDto,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.issue',
    );
    const profile =
      await this.prisma.configurationFacturationMagasin.findUnique({
        where: { magasin_id: storeId },
        select: {
          configuration_validee_le: true,
          raison_sociale: true,
          adresse_fiscale: true,
          identifiant_fiscal: true,
          timbre_a_rendre_avoir: true,
          taux_tva: {
            where: {
              effectif_le: { lte: utcToday() },
              OR: [{ termine_le: null }, { termine_le: { gte: utcToday() } }],
            },
            select: { categorie: true },
          },
        },
      });
    const activeCategories = new Set(
      profile?.taux_tva.map((rate) => rate.categorie) ?? [],
    );
    const missingProfileFields: string[] = [];
    if (!profile?.raison_sociale?.trim()) {
      missingProfileFields.push('RAISON_SOCIALE');
    }
    if (!profile?.adresse_fiscale?.trim()) {
      missingProfileFields.push('ADRESSE_FISCALE');
    }
    if (!profile?.identifiant_fiscal?.trim()) {
      missingProfileFields.push('IDENTIFIANT_FISCAL');
    }
    if (profile?.timbre_a_rendre_avoir === null) {
      missingProfileFields.push('REGLE_TIMBRE');
    }
    for (const category of Object.values(TypeArticleStock)) {
      if (!activeCategories.has(category)) {
        missingProfileFields.push(`TAUX_TVA_${category}`);
      }
    }
    const billingConfigurationReady = missingProfileFields.length === 0;
    const mode = profile?.configuration_validee_le
      ? ModeDocumentFiscal.OFFICIEL
      : ModeDocumentFiscal.TEST;
    const where: Prisma.CommandeWhereInput = {
      magasin_id: storeId,
      canal_vente: CanalVenteCommande.COMPTOIR,
      terminee_le: { not: null },
      statut: {
        notIn: [
          StatutCommande.ANNULE,
          StatutCommande.REMBOURSE,
          StatutCommande.PARTIELLEMENT_REMBOURSE,
        ],
      },
      factures_comptoir: { none: {} },
    };
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.commande.findMany({
        where,
        select: {
          id: true,
          numero_commande: true,
          statut: true,
          devise: true,
          total_general: true,
          terminee_le: true,
          ventilation_taxes: true,
          articles: {
            select: { instantane_taxe: true },
          },
          client_magasin: {
            select: {
              prenom: true,
              nom: true,
              adresse_ligne: true,
              adresse_ville: true,
            },
          },
        },
        orderBy: { terminee_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.commande.count({ where }),
    ]);
    const data = orders.map((order) => {
      const { ventilation_taxes: _taxBreakdown, articles, ...summary } = order;
      const regularisable =
        asJsonObject(order.ventilation_taxes)?.statut === 'NON_FACTURABLE';
      const hasFiscalSnapshot =
        Boolean(order.ventilation_taxes) &&
        articles.length > 0 &&
        articles.every((line) => parseTaxSnapshot(line.instantane_taxe));
      const hasClientAddress = Boolean(order.client_magasin?.adresse_ligne?.trim());
      const facturable =
        hasFiscalSnapshot && billingConfigurationReady && hasClientAddress;
      const missingFields = [
        ...missingProfileFields,
        ...(!hasClientAddress ? ['ADRESSE_CLIENT'] : []),
      ];
      return {
        ...summary,
        facturable,
        regularisable,
        champs_manquants: missingFields,
        ...(hasClientAddress ? {} : { motif_client_non_facturable: 'ADRESSE_CLIENT_ABSENTE' }),
        ...(facturable
          ? {}
          : {
              motif_non_facturable: hasFiscalSnapshot
                ? !billingConfigurationReady
                  ? 'CONFIGURATION_FISCALE_INCOMPLETE'
                  : 'ADRESSE_CLIENT_ABSENTE'
                : 'SNAPSHOT_FISCAL_ABSENT',
            }),
      };
    });
    return {
      ...paginated(data, total, pagination.page, pagination.limit),
      mode_cible: mode,
    };
  }

  async getInvoice(userId: string, storeId: string, invoiceId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.view',
    );
    const invoice = await this.prisma.factureComptoir.findFirst({
      where: { id: invoiceId, magasin_id: storeId },
      select: {
        ...invoiceSummarySelect,
        boutique_snapshot: true,
        taxes_snapshot: true,
        configuration_version: true,
        lignes: { orderBy: { ordre: 'asc' } },
        paiements: { orderBy: { paye_le: 'asc' } },
        avoirs: {
          select: {
            ...creditNoteSummarySelect,
            lignes: { orderBy: { ordre: 'asc' } },
          },
          orderBy: { emis_le: 'asc' },
        },
      },
    });
    if (!invoice) throw new NotFoundException('Facture introuvable.');
    return invoice;
  }

  async getInvoiceForOrder(userId: string, storeId: string, orderId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.view',
    );
    const invoice = await this.prisma.factureComptoir.findFirst({
      where: { magasin_id: storeId, commande_id: orderId },
      select: {
        ...invoiceSummarySelect,
        boutique_snapshot: true,
        taxes_snapshot: true,
        configuration_version: true,
        lignes: { orderBy: { ordre: 'asc' } },
        avoirs: {
          orderBy: { emis_le: 'desc' },
          select: {
            ...creditNoteSummarySelect,
            lignes: { orderBy: { ordre: 'asc' } },
          },
        },
      },
    });
    if (!invoice) throw new NotFoundException('Facture introuvable.');
    return invoice;
  }

  async getInvoicePdf(userId: string, storeId: string, invoiceId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.view',
    );
    const invoice = await this.prisma.factureComptoir.findFirst({
      where: { id: invoiceId, magasin_id: storeId },
      select: { numero: true, pdf_octets: true },
    });
    if (!invoice) throw new NotFoundException('Facture introuvable.');
    if (!invoice.pdf_octets) {
      throw new ConflictException('Le PDF de cette facture est indisponible.');
    }
    return {
      filename: `${safeFilename(invoice.numero)}.pdf`,
      bytes: Buffer.from(invoice.pdf_octets),
    };
  }

  async getCreditNotePdf(
    userId: string,
    storeId: string,
    creditNoteId: string,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.view',
    );
    const creditNote = await this.prisma.avoirComptoir.findFirst({
      where: { id: creditNoteId, magasin_id: storeId },
      select: { numero: true, pdf_octets: true },
    });
    if (!creditNote) throw new NotFoundException('Avoir introuvable.');
    if (!creditNote.pdf_octets) {
      throw new ConflictException('Le PDF de cet avoir est indisponible.');
    }
    return {
      filename: `${safeFilename(creditNote.numero)}.pdf`,
      bytes: Buffer.from(creditNote.pdf_octets),
    };
  }

  async previewInvoice(userId: string, storeId: string, orderId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.issue',
    );
    return this.prisma.$transaction(async (tx) => {
      const profile = await this.requireCompleteProfile(tx, storeId);
      const existing = await tx.factureComptoir.findFirst({
        where: { magasin_id: storeId, commande_id: orderId },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          'Cette commande possède déjà une facture. Toute correction doit passer par un avoir.',
        );
      }
      const order = await tx.commande.findFirst({
        where: {
          id: orderId,
          magasin_id: storeId,
          canal_vente: CanalVenteCommande.COMPTOIR,
          terminee_le: { not: null },
          statut: {
            notIn: [
              StatutCommande.ANNULE,
              StatutCommande.REMBOURSE,
              StatutCommande.PARTIELLEMENT_REMBOURSE,
            ],
          },
        },
        select: invoiceOrderSelect,
      });
      if (!order) {
        throw new ConflictException(
          'Seule une commande de comptoir remise au client peut être facturée.',
        );
      }
      const mode = profile.configuration_validee_le
        ? ModeDocumentFiscal.OFFICIEL
        : ModeDocumentFiscal.TEST;
      return buildInvoiceIssuePreview(order, profile, mode).preview;
    });
  }

  async issueInvoice(
    userId: string,
    storeId: string,
    orderId: string,
    input: ConfirmInvoiceIssueDto,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.issue',
    );
    if (input.confirmation !== true) {
      throw new BadRequestException(
        'La confirmation explicite de l’émission est obligatoire.',
      );
    }
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "commandes"
          WHERE "id" = ${orderId}::uuid
            AND "magasin_id" = ${storeId}::uuid
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException('Commande de comptoir introuvable.');
        }

        const existingInvoice = await tx.factureComptoir.findFirst({
          where: { magasin_id: storeId, commande_id: orderId },
          select: invoiceSummarySelect,
        });
        if (existingInvoice) return existingInvoice;

        const profile = await this.requireCompleteProfile(tx, storeId);
        const mode = profile.configuration_validee_le
          ? ModeDocumentFiscal.OFFICIEL
          : ModeDocumentFiscal.TEST;

        const order = await tx.commande.findFirst({
          where: {
            id: orderId,
            magasin_id: storeId,
            canal_vente: CanalVenteCommande.COMPTOIR,
            terminee_le: { not: null },
            statut: {
              notIn: [
                StatutCommande.ANNULE,
                StatutCommande.REMBOURSE,
                StatutCommande.PARTIELLEMENT_REMBOURSE,
              ],
            },
          },
          select: invoiceOrderSelect,
        });
        if (!order) {
          throw new ConflictException(
            'Émission possible uniquement à la remise d’une commande de comptoir terminée.',
          );
        }
        if (order.devise !== 'TND') {
          throw new ConflictException(
            'La facturation du comptoir est configurée uniquement en dinars tunisiens.',
          );
        }
        if (!order.ventilation_taxes || order.articles.length === 0) {
          throw new ConflictException(
            'Cette commande historique n’a pas de ventilation fiscale enregistrée. Traitez-la hors Lunetty selon la politique retenue.',
          );
        }

        const context = buildInvoiceIssuePreview(order, profile, mode);
        if (input.preview_hash !== context.preview.preview_hash) {
          throw new ConflictException(
            'La commande ou la configuration fiscale a changé. Rechargez l’aperçu avant de confirmer.',
          );
        }
        const { lines, paidSnapshots, paidTotal, balance, sellerSnapshot, clientSnapshot, vatBreakdown } =
          context;
        const sequence = await this.nextNumber(
          tx,
          storeId,
          TypeSequenceDocumentFiscal.FACTURE,
          mode,
        );
        const number = formatFiscalDocumentNumber(
          profile.format_numero_facture,
          sequence,
          new Date(),
          mode,
        );
        const taxesSnapshot = {
          ventilation_commande: order.ventilation_taxes,
          remises_total: context.totalDiscount.toFixed(3),
          timbre_a_rendre_avoir: profile.timbre_a_rendre_avoir,
          format_numero_avoir: profile.format_numero_avoir,
          version_configuration: profile.version,
        } satisfies Prisma.InputJsonObject;
        const emittedAt = new Date();
        const pdf = await createFiscalPdf({
          title: 'FACTURE',
          mode,
          number,
          issuedAt: emittedAt,
          seller: sellerSnapshot,
          client: clientSnapshot,
          lines: lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitPriceTtc: line.unitPrice.toString(),
            discountTtc: line.discount.toString(),
            totalHt: line.tax.totalHt.toString(),
            vatRate: line.tax.vatRate.toString(),
            totalVat: line.tax.totalVat.toString(),
            totalTtc: line.tax.totalTtc.toString(),
          })),
          vatBreakdown: vatBreakdown.map((rate) => ({
            rate: rate.rate.toString(),
            totalHt: rate.totalHt.toString(),
            totalVat: rate.totalVat.toString(),
            totalTtc: rate.totalTtc.toString(),
          })),
          payments: paidSnapshots.map((payment) => ({
            amount: payment.amount.toString(),
            paidAt: payment.paidAt?.toISOString().slice(0, 10) ?? '',
            method: payment.method ?? '',
          })),
          totals: {
            discount: context.totalDiscount.toString(),
            ht: order.sous_total.toString(),
            vat: order.total_taxes.toString(),
            stamp: order.total_timbre_fiscal.toString(),
            ttc: order.total_general.toString(),
            paid: paidTotal.toString(),
            due: balance.toString(),
          },
        });
        const pdfHash = createHash('sha256').update(pdf).digest('hex');
        const invoice = await tx.factureComptoir.create({
          data: {
            magasin_id: storeId,
            commande_id: order.id,
            mode,
            numero: number,
            numero_sequence: sequence,
            devise: order.devise,
            emise_le: emittedAt,
            total_ht: order.sous_total,
            total_tva: order.total_taxes,
            total_timbre: order.total_timbre_fiscal,
            total_ttc: order.total_general,
            montant_encaisse: paidTotal,
            reste_a_payer: balance,
            boutique_snapshot: sellerSnapshot,
            client_snapshot: clientSnapshot,
            taxes_snapshot: taxesSnapshot,
            configuration_version: profile.version,
            pdf_octets: Uint8Array.from(pdf),
            pdf_sha256: pdfHash,
            lignes: {
              create: lines.map((line, index) => ({
                article_commande_id: line.sourceId,
                ordre: index + 1,
                description: line.description,
                categorie: line.tax.category,
                quantite: line.quantity,
                prix_unitaire_ttc: line.unitPrice,
                montant_remise: line.discount,
                total_ht: line.tax.totalHt,
                taux_tva: line.tax.vatRate,
                total_tva: line.tax.totalVat,
                total_ttc: line.tax.totalTtc,
              })),
            },
            paiements: {
              create: paidSnapshots.map((payment) => ({
                paiement_id: payment.paymentId,
                montant_inclus: payment.amount,
                paye_le: payment.paidAt,
                mode_encaissement: payment.method,
              })),
            },
          },
          select: invoiceSummarySelect,
        });
        await this.afterSales.onInvoiceIssued(tx, invoice.id, userId);
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'invoice.counter_invoice_issued',
          entityType: 'counter_invoice',
          entityId: invoice.id,
          description: `Facture ${number} émise pour la commande ${order.numero_commande}`,
          after: {
            mode,
            invoiceNumber: number,
            orderId: order.id,
            totalTtc: order.total_general.toString(),
            paid: paidTotal.toString(),
            balance: balance.toString(),
          },
        });
        return invoice;
      },
      { maxWait: 30_000, timeout: 60_000 },
    );
  }

  async createCreditNote(
    userId: string,
    storeId: string,
    invoiceId: string,
    input: CreateCreditNoteDto,
  ) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'invoices.create_credit_note',
    );
    if (input.type === 'PARTIEL' && !input.lignes?.length) {
      throw new BadRequestException(
        'Un avoir partiel doit préciser les lignes et quantités corrigées.',
      );
    }
    if (input.type === 'TOTAL' && input.lignes?.length) {
      throw new BadRequestException(
        'Un avoir total ne doit pas recevoir de lignes partielles.',
      );
    }
    if (!input.motif.trim()) {
      throw new BadRequestException('Le motif de l’avoir est obligatoire.');
    }
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "counter_invoices"
          WHERE "id" = ${invoiceId}::uuid
            AND "magasin_id" = ${storeId}::uuid
          FOR UPDATE
        `;
        if (locked.length === 0) {
          throw new NotFoundException('Facture introuvable.');
        }
        const invoice = await tx.factureComptoir.findFirst({
          where: { id: invoiceId, magasin_id: storeId },
          select: {
            id: true,
            commande_id: true,
            mode: true,
            numero: true,
            devise: true,
            total_timbre: true,
            total_ttc: true,
            boutique_snapshot: true,
            client_snapshot: true,
            taxes_snapshot: true,
            lignes: {
              orderBy: { ordre: 'asc' },
              select: {
                id: true,
                description: true,
                categorie: true,
                quantite: true,
                total_ht: true,
                taux_tva: true,
                total_tva: true,
                total_ttc: true,
              },
            },
          },
        });
        if (!invoice) throw new NotFoundException('Facture introuvable.');
        const existingRefundCredit = input.remboursement_id
          ? await tx.avoirComptoir.findUnique({
              where: { remboursement_id: input.remboursement_id },
              select: { id: true, facture_id: true },
            })
          : null;
        if (existingRefundCredit) {
          if (existingRefundCredit.facture_id !== invoice.id) {
            throw new ConflictException(
              'Ce remboursement est déjà lié à un avoir d’une autre facture.',
            );
          }
          return tx.avoirComptoir.findUniqueOrThrow({
            where: { id: existingRefundCredit.id },
            select: creditNoteSummarySelect,
          });
        }

        const priorCreditNotes = await tx.avoirComptoir.findMany({
          where: { facture_id: invoice.id, mode: invoice.mode },
          select: {
            total_timbre: true,
            total_ttc: true,
            lignes: {
              select: {
                facture_ligne_id: true,
                quantite: true,
                total_ht: true,
                total_tva: true,
                total_ttc: true,
              },
            },
          },
        });
        if (input.remboursement_id) {
          const refund = await tx.remboursement.findFirst({
            where: {
              id: input.remboursement_id,
              commande_id: invoice.commande_id,
              statut: StatutRemboursement.REUSSI,
            },
            select: { id: true },
          });
          if (!refund) {
            throw new NotFoundException(
              'Le remboursement réussi ne correspond pas à cette facture.',
            );
          }
        }

        const previousLines = priorCreditNotes.flatMap((note) => note.lignes);
        const requested =
          input.type === 'TOTAL'
            ? invoice.lignes.flatMap((line) => {
                const prior = previousLines.filter(
                  (creditLine) => creditLine.facture_ligne_id === line.id,
                );
                const creditedQuantity = prior.reduce(
                  (sum, creditLine) => sum + creditLine.quantite,
                  0,
                );
                const remainingQuantity = line.quantite - creditedQuantity;
                return remainingQuantity > 0
                  ? [{ facture_ligne_id: line.id, quantite: remainingQuantity }]
                  : [];
              })
            : (input.lignes ?? []);
        if (
          requested.length === 0 ||
          new Set(requested.map((line) => line.facture_ligne_id)).size !==
            requested.length
        ) {
          throw new BadRequestException(
            'Un avoir doit corriger au moins une ligne, sans doublon.',
          );
        }
        const invoiceLinesById = new Map(
          invoice.lignes.map((line) => [line.id, line]),
        );
        const creditLines = requested.map((requestedLine) => {
          const sourceLine = invoiceLinesById.get(
            requestedLine.facture_ligne_id,
          );
          if (!sourceLine) {
            throw new NotFoundException(
              'Une ligne sélectionnée ne fait pas partie de cette facture.',
            );
          }
          const prior = previousLines.filter(
            (creditLine) => creditLine.facture_ligne_id === sourceLine.id,
          );
          const creditedQuantity = prior.reduce(
            (sum, creditLine) => sum + creditLine.quantite,
            0,
          );
          const remainingQuantity = sourceLine.quantite - creditedQuantity;
          if (
            requestedLine.quantite > remainingQuantity ||
            remainingQuantity <= 0
          ) {
            throw new ConflictException(
              'La quantité de l’avoir dépasse la quantité encore créditable.',
            );
          }
          const remainingHt = sourceLine.total_ht.sub(
            prior.reduce(
              (sum, creditLine) => sum.add(creditLine.total_ht),
              new Prisma.Decimal(0),
            ),
          );
          const remainingVat = sourceLine.total_tva.sub(
            prior.reduce(
              (sum, creditLine) => sum.add(creditLine.total_tva),
              new Prisma.Decimal(0),
            ),
          );
          const remainingTtc = sourceLine.total_ttc.sub(
            prior.reduce(
              (sum, creditLine) => sum.add(creditLine.total_ttc),
              new Prisma.Decimal(0),
            ),
          );
          const finalQuantity = requestedLine.quantite === remainingQuantity;
          return {
            sourceLine,
            quantity: requestedLine.quantite,
            totalHt: finalQuantity
              ? remainingHt
              : allocateCreditAmount(
                  sourceLine.total_ht,
                  sourceLine.quantite,
                  requestedLine.quantite,
                  remainingHt,
                ),
            totalVat: finalQuantity
              ? remainingVat
              : allocateCreditAmount(
                  sourceLine.total_tva,
                  sourceLine.quantite,
                  requestedLine.quantite,
                  remainingVat,
                ),
            totalTtc: finalQuantity
              ? remainingTtc
              : allocateCreditAmount(
                  sourceLine.total_ttc,
                  sourceLine.quantite,
                  requestedLine.quantite,
                  remainingTtc,
                ),
          };
        });
        const totalHt = creditLines.reduce(
          (sum, line) => sum.add(line.totalHt),
          new Prisma.Decimal(0),
        );
        const totalVat = creditLines.reduce(
          (sum, line) => sum.add(line.totalVat),
          new Prisma.Decimal(0),
        );
        const productTotalTtc = creditLines.reduce(
          (sum, line) => sum.add(line.totalTtc),
          new Prisma.Decimal(0),
        );
        const originalProductTtc = invoice.lignes.reduce(
          (sum, line) => sum.add(line.total_ttc),
          new Prisma.Decimal(0),
        );
        const previousStamp = priorCreditNotes.reduce(
          (sum, note) => sum.add(note.total_timbre),
          new Prisma.Decimal(0),
        );
        const remainingStamp = invoice.total_timbre.sub(previousStamp);
        const taxesSnapshot = asJsonObject(invoice.taxes_snapshot);
        const returnStamp = taxesSnapshot?.timbre_a_rendre_avoir === true;
        const allRemainingCredited =
          creditLines.length ===
            invoice.lignes.filter((line) => {
              const credited = previousLines
                .filter((entry) => entry.facture_ligne_id === line.id)
                .reduce((sum, entry) => sum + entry.quantite, 0);
              return credited < line.quantite;
            }).length &&
          creditLines.every((entry) => {
            const credited = previousLines
              .filter((line) => line.facture_ligne_id === entry.sourceLine.id)
              .reduce((sum, line) => sum + line.quantite, 0);
            return credited + entry.quantity === entry.sourceLine.quantite;
          });
        const requestedStamp = calculateCreditStamp({
          returnStamp,
          originalStamp: invoice.total_timbre,
          remainingStamp,
          originalProductTtc,
          creditProductTtc: productTotalTtc,
          allRemainingCredited,
        });
        const totalTtc = productTotalTtc.add(requestedStamp);
        const previousTtc = priorCreditNotes.reduce(
          (sum, note) => sum.add(note.total_ttc),
          new Prisma.Decimal(0),
        );
        if (
          totalTtc.lte(0) ||
          previousTtc.add(totalTtc).gt(invoice.total_ttc)
        ) {
          throw new ConflictException(
            'Le total des avoirs dépasserait le total de la facture.',
          );
        }
        const sequence = await this.nextNumber(
          tx,
          storeId,
          TypeSequenceDocumentFiscal.AVOIR,
          invoice.mode,
        );
        const format = jsonString(taxesSnapshot?.format_numero_avoir);
        if (!format) {
          throw new ConflictException(
            'Le format de numérotation des avoirs est absent de la facture d’origine.',
          );
        }
        const emittedAt = new Date();
        const number = formatFiscalDocumentNumber(
          format,
          sequence,
          emittedAt,
          invoice.mode,
        );
        const creditTaxesSnapshot = {
          facture_origine: invoice.numero,
          lignes: creditLines.map((line) => ({
            facture_ligne_id: line.sourceLine.id,
            categorie: line.sourceLine.categorie,
            taux_tva: line.sourceLine.taux_tva.toString(),
            total_ht: line.totalHt.toString(),
            total_tva: line.totalVat.toString(),
            total_ttc: line.totalTtc.toString(),
          })),
          timbre_rendu: requestedStamp.toString(),
        } satisfies Prisma.InputJsonObject;
        const seller = asStringRecord(invoice.boutique_snapshot);
        const client = asStringRecord(invoice.client_snapshot);
        const pdf = await createFiscalPdf({
          title: 'AVOIR',
          mode: invoice.mode,
          number,
          issuedAt: emittedAt,
          relatedNumber: invoice.numero,
          reason: input.motif.trim(),
          seller,
          client,
          lines: creditLines.map((line) => ({
            description: line.sourceLine.description,
            quantity: line.quantity,
            unitPriceTtc: line.sourceLine.total_ttc
              .div(line.sourceLine.quantite)
              .toString(),
            totalHt: line.totalHt.toString(),
            vatRate: line.sourceLine.taux_tva.toString(),
            totalVat: line.totalVat.toString(),
            totalTtc: line.totalTtc.toString(),
          })),
          totals: {
            ht: totalHt.toString(),
            vat: totalVat.toString(),
            stamp: requestedStamp.toString(),
            ttc: totalTtc.toString(),
          },
        });
        const creditNote = await tx.avoirComptoir.create({
          data: {
            magasin_id: storeId,
            facture_id: invoice.id,
            remboursement_id: input.remboursement_id,
            mode: invoice.mode,
            numero: number,
            numero_sequence: sequence,
            devise: invoice.devise,
            motif: input.motif.trim(),
            emis_le: emittedAt,
            total_ht: totalHt,
            total_tva: totalVat,
            total_timbre: requestedStamp,
            total_ttc: totalTtc,
            boutique_snapshot: asInputJson(invoice.boutique_snapshot),
            client_snapshot: asInputJson(invoice.client_snapshot),
            taxes_snapshot: creditTaxesSnapshot,
            pdf_octets: Uint8Array.from(pdf),
            pdf_sha256: createHash('sha256').update(pdf).digest('hex'),
            lignes: {
              create: creditLines.map((line, index) => ({
                facture_ligne_id: line.sourceLine.id,
                ordre: index + 1,
                description: line.sourceLine.description,
                categorie: line.sourceLine.categorie,
                quantite: line.quantity,
                total_ht: line.totalHt,
                taux_tva: line.sourceLine.taux_tva,
                total_tva: line.totalVat,
                total_ttc: line.totalTtc,
              })),
            },
          },
          select: creditNoteSummarySelect,
        });
        await this.afterSales.onCreditNoteIssued(tx, invoice.id, userId);
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'invoice.counter_credit_note_issued',
          entityType: 'counter_credit_note',
          entityId: creditNote.id,
          description: `Avoir ${number} émis pour la facture ${invoice.numero}`,
          after: {
            mode: invoice.mode,
            invoiceId: invoice.id,
            creditNoteNumber: number,
            totalTtc: totalTtc.toString(),
            type: input.type,
          },
          reason: input.motif.trim(),
        });
        return creditNote;
      },
      { maxWait: 30_000, timeout: 60_000 },
    );
  }

  private validateProfileInput(input: UpdateBillingProfileDto) {
    if (!input.raison_sociale.trim()) {
      throw new BadRequestException(
        'La raison sociale de la boutique est obligatoire.',
      );
    }
    if (!input.adresse_fiscale.trim()) {
      throw new BadRequestException(
        'L’adresse fiscale de la boutique est obligatoire.',
      );
    }
    if (!input.identifiant_fiscal.trim()) {
      throw new BadRequestException(
        'Le matricule fiscal de la boutique est obligatoire.',
      );
    }
    if (!input.format_numero_facture.trim()) {
      throw new BadRequestException(
        'Le format du numéro de facture est obligatoire.',
      );
    }
    if (!input.format_numero_avoir.trim()) {
      throw new BadRequestException(
        'Le format du numéro d’avoir est obligatoire.',
      );
    }
    if (typeof input.timbre_a_rendre_avoir !== 'boolean') {
      throw new BadRequestException(
        'Choisissez si le timbre est rendu au prorata dans les avoirs.',
      );
    }
    formatFiscalDocumentNumber(
      input.format_numero_facture.trim(),
      1,
      new Date(),
      ModeDocumentFiscal.TEST,
    );
    formatFiscalDocumentNumber(
      input.format_numero_avoir.trim(),
      1,
      new Date(),
      ModeDocumentFiscal.TEST,
    );
    if (new Prisma.Decimal(input.montant_timbre).lt(0)) {
      throw new BadRequestException(
        'Le montant du timbre ne peut pas être négatif.',
      );
    }
    if (
      new Set(input.taux_tva.map((rate) => rate.categorie)).size !==
      input.taux_tva.length
    ) {
      throw new BadRequestException(
        'Chaque catégorie de produit ne peut avoir qu’un taux par date d’effet.',
      );
    }
    const categories = new Set(input.taux_tva.map((rate) => rate.categorie));
    const missingCategories = Object.values(TypeArticleStock).filter(
      (category) => !categories.has(category),
    );
    if (missingCategories.length > 0) {
      throw new BadRequestException(
        `Configurez un taux de TVA pour chaque catégorie : ${missingCategories.join(', ')}.`,
      );
    }
    for (const rate of input.taux_tva) {
      const percentage = new Prisma.Decimal(rate.taux);
      if (percentage.lt(0) || percentage.gt(100)) {
        throw new BadRequestException(
          'Le taux de TVA doit être compris entre 0 et 100.',
        );
      }
    }
  }

  private async requireOwner(userId: string, storeId: string) {
    await this.storeAuthorization.requireMembership(userId, storeId, [
      RoleMembre.PROPRIETAIRE,
    ]);
  }

  private async getCounterOrderRegularizationContext(
    tx: Prisma.TransactionClient,
    storeId: string,
    orderId: string,
  ) {
    const order = await tx.commande.findFirst({
      where: {
        id: orderId,
        magasin_id: storeId,
        canal_vente: CanalVenteCommande.COMPTOIR,
      },
      select: counterOrderRegularizationSelect,
    });
    if (!order)
      throw new NotFoundException('Commande de comptoir introuvable.');
    const marker = asJsonObject(order.ventilation_taxes);
    if (marker?.statut !== 'NON_FACTURABLE') {
      throw new ConflictException(
        'Seules les nouvelles commandes marquées non facturables peuvent être régularisées. Les commandes historiques restent inchangées.',
      );
    }
    const regularizationBlockedStatuses = new Set<StatutCommande>([
      StatutCommande.ANNULE,
      StatutCommande.REMBOURSE,
      StatutCommande.PARTIELLEMENT_REMBOURSE,
    ]);
    if (
      order.devise !== 'TND' ||
      regularizationBlockedStatuses.has(order.statut)
    ) {
      throw new ConflictException(
        'Cette commande ne peut pas être régularisée dans son état actuel.',
      );
    }
    const existingInvoice = await tx.factureComptoir.findFirst({
      where: { magasin_id: storeId, commande_id: orderId },
      select: { id: true },
    });
    if (existingInvoice) {
      throw new ConflictException(
        'Une commande déjà facturée ne peut pas être régularisée.',
      );
    }

    const profile = await this.requireCompleteProfile(tx, storeId);
    const ratesByCategory = new Map<TypeArticleStock, Prisma.Decimal>();
    for (const rate of profile.taux_tva) {
      if (!ratesByCategory.has(rate.categorie)) {
        ratesByCategory.set(rate.categorie, rate.taux);
      }
    }
    const lineInputs = order.articles.map((line) => ({
      id: line.id,
      description: line.instantane_nom_produit,
      category: orderLineCategory(line),
      quantity: line.quantite,
      unitPrice: line.prix_unitaire,
      amountTtc: line.total_ligne,
    }));
    const calculation = calculateCounterOrderRegularization({
      orderTotalTtc: order.total_general,
      stamp: profile.montant_timbre,
      lines: lineInputs,
      ratesByCategory,
      configurationVersion: profile.version,
    });

    const payments = order.paiements.map((payment) => {
      const refunds = payment.remboursements.reduce(
        (total, refund) => total.add(refund.montant),
        new Prisma.Decimal(0),
      );
      if (
        invoicePaymentStatuses.has(payment.statut) &&
        refunds.greaterThan(payment.montant)
      ) {
        throw new ConflictException(
          'Les remboursements dépassent le paiement associé.',
        );
      }
      const netAmount = invoicePaymentStatuses.has(payment.statut)
        ? payment.montant.sub(refunds)
        : new Prisma.Decimal(0);
      return {
        id: payment.id,
        statut: payment.statut,
        montant: payment.montant,
        refunds,
        net: netAmount.greaterThan(0) ? netAmount : new Prisma.Decimal(0),
        payeLe: payment.paye_le,
        mode: payment.mode_encaissement,
      };
    });
    const paidTotal = payments.reduce(
      (total, payment) => total.add(payment.net),
      new Prisma.Decimal(0),
    );
    if (paidTotal.greaterThan(order.total_general)) {
      throw new ConflictException(
        'Le total des encaissements dépasse le total TTC convenu.',
      );
    }

    const hashInput = {
      orderId: order.id,
      status: order.statut,
      currency: order.devise,
      totalTtc: order.total_general.toFixed(3),
      totalDiscount: order.total_remise.toFixed(3),
      configurationVersion: profile.version,
      stamp: calculation.stamp.toFixed(3),
      rates: calculation.rates.map((rate) => ({
        rate: rate.rate.toFixed(3),
        totalHt: rate.totalHt.toFixed(3),
        totalVat: rate.totalVat.toFixed(3),
        totalTtc: rate.totalTtc.toFixed(3),
      })),
      lines: lineInputs.map((line) => ({
        id: line.id,
        description: line.description,
        category: line.category,
        quantity: line.quantity,
        unitPrice: line.unitPrice.toFixed(3),
        amountTtc: line.amountTtc.toFixed(3),
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        status: payment.statut,
        amount: payment.montant.toFixed(3),
        refunds: payment.refunds.toFixed(3),
        paidAt: payment.payeLe?.toISOString() ?? null,
        method: payment.mode,
      })),
    };
    const previewHash = createHash('sha256')
      .update(JSON.stringify(hashInput))
      .digest('hex');
    const preview = {
      order_id: order.id,
      numero_commande: order.numero_commande,
      configuration_version: profile.version,
      preview_hash: previewHash,
      lignes: calculation.lineSnapshots.map((line) => {
        const source = lineInputs.find((candidate) => candidate.id === line.id);
        if (!source) {
          throw new ConflictException(
            'Une ligne de commande est absente de l’aperçu fiscal.',
          );
        }
        return {
          id: line.id,
          description: source.description,
          categorie: line.category,
          quantite: source.quantity,
          taux_tva: line.vatRate.toFixed(3),
          total_ht: line.totalHt.toFixed(3),
          total_tva: line.totalVat.toFixed(3),
          total_ttc: line.totalTtc.toFixed(3),
        };
      }),
      ventilation_tva: calculation.rates.map((rate) => ({
        taux_tva: rate.rate.toFixed(3),
        total_ht: rate.totalHt.toFixed(3),
        total_tva: rate.totalVat.toFixed(3),
        total_ttc: rate.totalTtc.toFixed(3),
      })),
      total_ht: calculation.totalHt.toFixed(3),
      total_tva: calculation.totalVat.toFixed(3),
      total_timbre: calculation.stamp.toFixed(3),
      total_ttc: calculation.totalTtc.toFixed(3),
      timbre_absorbe_par_magasin: calculation.stamp.greaterThan(0),
      montant_encaisse: paidTotal.toFixed(3),
      reste_a_payer: order.total_general.sub(paidTotal).toFixed(3),
    };
    return { order, profile, calculation, paidTotal, preview };
  }

  private async requireCompleteProfile(
    tx: Prisma.TransactionClient,
    storeId: string,
  ): Promise<FiscalProfile> {
    const profile = await tx.configurationFacturationMagasin.findUnique({
      where: { magasin_id: storeId },
      include: {
        taux_tva: {
          where: {
            effectif_le: { lte: utcToday() },
            OR: [{ termine_le: null }, { termine_le: { gte: utcToday() } }],
          },
          orderBy: { effectif_le: 'desc' },
        },
      },
    });
    if (!profile) {
      throw new ConflictException(
        'Créez le profil fiscal de la boutique avant toute émission.',
      );
    }
    const activeCategories = new Set(
      profile.taux_tva.map((rate) => rate.categorie),
    );
    const missing: string[] = [];
    if (!profile.raison_sociale.trim()) missing.push('la raison sociale');
    if (!profile.adresse_fiscale.trim()) missing.push('l’adresse fiscale');
    if (!profile.identifiant_fiscal?.trim()) {
      missing.push('le matricule fiscal de la boutique');
    }
    if (profile.timbre_a_rendre_avoir === null) {
      missing.push('la règle de timbre');
    }
    const missingCategories = Object.values(TypeArticleStock).filter(
      (category) => !activeCategories.has(category),
    );
    if (missingCategories.length > 0) {
      missing.push(
        `les taux de TVA actifs pour ${missingCategories.join(', ')}`,
      );
    }
    if (missing.length > 0) {
      throw new ConflictException(
        `Complétez avant émission : ${missing.join('; ')}.`,
      );
    }
    return profile;
  }

  private async nextNumber(
    tx: Prisma.TransactionClient,
    storeId: string,
    type: TypeSequenceDocumentFiscal,
    mode: ModeDocumentFiscal,
  ) {
    await tx.$executeRaw`
      INSERT INTO "fiscal_document_sequences"
        ("id", "magasin_id", "type_document", "mode", "dernier_numero", "modifie_le")
      VALUES
        (${randomUUID()}::uuid, ${storeId}::uuid,
         ${type}::"FiscalDocumentSequenceType",
         ${mode}::"FiscalDocumentMode", 0, NOW())
      ON CONFLICT ("magasin_id", "type_document", "mode") DO NOTHING
    `;
    const rows = await tx.$queryRaw<Array<{ dernier_numero: number }>>`
      UPDATE "fiscal_document_sequences"
      SET "dernier_numero" = "dernier_numero" + 1,
          "modifie_le" = NOW()
      WHERE "magasin_id" = ${storeId}::uuid
        AND "type_document" = ${type}::"FiscalDocumentSequenceType"
        AND "mode" = ${mode}::"FiscalDocumentMode"
      RETURNING "dernier_numero"
    `;
    if (rows.length !== 1) {
      throw new ConflictException('Le numéro fiscal n’a pas pu être attribué.');
    }
    return rows[0].dernier_numero;
  }
}

function buildInvoiceIssuePreview(
  order: InvoiceOrder,
  profile: FiscalProfile,
  mode: ModeDocumentFiscal,
) {
  if (order.devise !== 'TND') {
    throw new ConflictException(
      'La facturation du comptoir est configurée uniquement en dinars tunisiens.',
    );
  }
  if (!order.ventilation_taxes || order.articles.length === 0) {
    throw new ConflictException(
      'Cette commande historique n’a pas de ventilation fiscale enregistrée. Traitez-la hors Lunetty selon la politique retenue.',
    );
  }
  const lines = order.articles.map((line) => {
    const tax = parseTaxSnapshot(line.instantane_taxe);
    if (!tax) {
      throw new ConflictException(
        'Une ligne de cette commande ne possède pas de ventilation fiscale; aucune facture ne sera recalculée.',
      );
    }
    if (line.montant_remise.lt(0)) {
      throw new ConflictException(
        'Une remise de ligne ne peut pas être négative.',
      );
    }
    return {
      sourceId: line.id,
      description: line.instantane_nom_produit,
      quantity: line.quantite,
      unitPrice: tax.unitPriceTtc ?? line.prix_unitaire,
      discount: line.montant_remise,
      tax,
    };
  });
  const paidSnapshots = order.paiements.flatMap((payment) => {
    if (!invoicePaymentStatuses.has(payment.statut)) return [];
    const refunds = payment.remboursements.reduce(
      (sum, refund) => sum.add(refund.montant),
      new Prisma.Decimal(0),
    );
    if (refunds.gt(payment.montant)) {
      throw new ConflictException(
        'Les remboursements dépassent le paiement associé.',
      );
    }
    const netPaid = payment.montant.sub(refunds);
    if (netPaid.lte(0)) return [];
    return [
      {
        paymentId: payment.id,
        amount: netPaid,
        paidAt: payment.paye_le,
        method: payment.mode_encaissement,
      },
    ];
  });
  const paidTotal = paidSnapshots.reduce(
    (sum, payment) => sum.add(payment.amount),
    new Prisma.Decimal(0),
  );
  if (paidTotal.gt(order.total_general)) {
    throw new ConflictException(
      'Le total des encaissements dépasse le total TTC de la commande.',
    );
  }
  const balance = order.total_general.sub(paidTotal);
  const client = order.client_magasin;
  if (!client) {
    throw new ConflictException(
      'Une fiche client est requise pour émettre cette facture.',
    );
  }
  const clientAddress = [client.adresse_ligne, client.adresse_ville]
    .filter(Boolean)
    .join(', ');
  if (!client.adresse_ligne?.trim()) {
    throw new ConflictException(
      'Adresse du client manquante. Complétez la fiche client avant l’émission.',
    );
  }
  const sellerSnapshot = {
    raison_sociale: profile.raison_sociale,
    adresse_fiscale: profile.adresse_fiscale,
    identifiant_fiscal: profile.identifiant_fiscal ?? '',
    registre_commerce: profile.registre_commerce ?? '',
    telephone: profile.telephone ?? '',
    email: profile.email ?? '',
  };
  const clientSnapshot = {
    nom_complet: [client.prenom, client.nom].filter(Boolean).join(' '),
    telephone: client.telephone ?? '',
    email: client.email ?? '',
    adresse: clientAddress,
    identifiant_fiscal: client.identifiant_fiscal ?? '',
  };
  const groupedRates = new Map<
    string,
    {
      rate: Prisma.Decimal;
      totalHt: Prisma.Decimal;
      totalVat: Prisma.Decimal;
      totalTtc: Prisma.Decimal;
    }
  >();
  for (const line of lines) {
    const key = line.tax.vatRate.toFixed(3);
    const existing = groupedRates.get(key) ?? {
      rate: line.tax.vatRate,
      totalHt: new Prisma.Decimal(0),
      totalVat: new Prisma.Decimal(0),
      totalTtc: new Prisma.Decimal(0),
    };
    existing.totalHt = existing.totalHt.add(line.tax.totalHt);
    existing.totalVat = existing.totalVat.add(line.tax.totalVat);
    existing.totalTtc = existing.totalTtc.add(line.tax.totalTtc);
    groupedRates.set(key, existing);
  }
  const vatBreakdown = [...groupedRates.values()].sort((a, b) =>
    a.rate.comparedTo(b.rate),
  );
  const totalDiscount = lines.reduce(
    (sum, line) => sum.add(line.discount),
    new Prisma.Decimal(0),
  );
  const hashInput = {
    orderId: order.id,
    status: order.statut,
    mode,
    currency: order.devise,
    configurationVersion: profile.version,
    seller: sellerSnapshot,
    client: clientSnapshot,
    totals: {
      ht: order.sous_total.toFixed(3),
      vat: order.total_taxes.toFixed(3),
      stamp: order.total_timbre_fiscal.toFixed(3),
      ttc: order.total_general.toFixed(3),
      discount: totalDiscount.toFixed(3),
      paid: paidTotal.toFixed(3),
      due: balance.toFixed(3),
    },
    lines: lines.map((line) => ({
      id: line.sourceId,
      description: line.description,
      quantity: line.quantity,
      unitPriceTtc: line.unitPrice.toFixed(3),
      discountTtc: line.discount.toFixed(3),
      category: line.tax.category,
      totalHt: line.tax.totalHt.toFixed(3),
      vatRate: line.tax.vatRate.toFixed(3),
      totalVat: line.tax.totalVat.toFixed(3),
      totalTtc: line.tax.totalTtc.toFixed(3),
    })),
    vatBreakdown: vatBreakdown.map((rate) => ({
      rate: rate.rate.toFixed(3),
      totalHt: rate.totalHt.toFixed(3),
      totalVat: rate.totalVat.toFixed(3),
      totalTtc: rate.totalTtc.toFixed(3),
    })),
    payments: paidSnapshots.map((payment) => ({
      id: payment.paymentId,
      amount: payment.amount.toFixed(3),
      paidAt: payment.paidAt?.toISOString() ?? null,
      method: payment.method,
    })),
  };
  const previewHash = createHash('sha256')
    .update(JSON.stringify(hashInput))
    .digest('hex');
  return {
    lines,
    paidSnapshots,
    paidTotal,
    balance,
    sellerSnapshot,
    clientSnapshot,
    vatBreakdown,
    totalDiscount,
    preview: {
      order_id: order.id,
      numero_commande: order.numero_commande,
      mode,
      devise: order.devise,
      numero: null,
      numero_attribue_a_emission: true,
      date_emission_prevue: new Date().toISOString().slice(0, 10),
      preview_hash: previewHash,
      boutique: sellerSnapshot,
      client: clientSnapshot,
      lignes: lines.map((line) => ({
        description: line.description,
        quantite: line.quantity,
        prix_unitaire_ttc: line.unitPrice.toFixed(3),
        montant_remise: line.discount.toFixed(3),
        total_ht: line.tax.totalHt.toFixed(3),
        taux_tva: line.tax.vatRate.toFixed(3),
        total_tva: line.tax.totalVat.toFixed(3),
        total_ttc: line.tax.totalTtc.toFixed(3),
      })),
      ventilation_tva: vatBreakdown.map((rate) => ({
        taux_tva: rate.rate.toFixed(3),
        total_ht: rate.totalHt.toFixed(3),
        total_tva: rate.totalVat.toFixed(3),
        total_ttc: rate.totalTtc.toFixed(3),
      })),
      total_remise: totalDiscount.toFixed(3),
      total_ht: order.sous_total.toFixed(3),
      total_tva: order.total_taxes.toFixed(3),
      total_timbre: order.total_timbre_fiscal.toFixed(3),
      total_ttc: order.total_general.toFixed(3),
      montant_encaisse: paidTotal.toFixed(3),
      reste_a_payer: balance.toFixed(3),
      paiements: paidSnapshots.map((payment) => ({
        montant: payment.amount.toFixed(3),
        paye_le: payment.paidAt?.toISOString() ?? null,
        mode_encaissement: payment.method,
      })),
    },
  };
}

function parseTaxSnapshot(value: Prisma.JsonValue | null): {
  category: TypeArticleStock;
  totalHt: Prisma.Decimal;
  vatRate: Prisma.Decimal;
  totalVat: Prisma.Decimal;
  totalTtc: Prisma.Decimal;
  unitPriceTtc: Prisma.Decimal | null;
} | null {
  if (!isJsonObject(value)) return null;
  const category = value.categorie;
  if (
    typeof category !== 'string' ||
    !Object.values(TypeArticleStock).includes(category as TypeArticleStock)
  ) {
    return null;
  }
  const totalHt = decimalFromJson(value.total_ht);
  const vatRate = decimalFromJson(value.taux_tva);
  const totalVat = decimalFromJson(value.total_tva);
  const totalTtc = decimalFromJson(value.total_ttc);
  if (!totalHt || !vatRate || !totalVat || !totalTtc) return null;
  if (!totalHt.add(totalVat).equals(totalTtc)) return null;
  return {
    category: category as TypeArticleStock,
    totalHt,
    vatRate,
    totalVat,
    totalTtc,
    unitPriceTtc: decimalFromJson(value.prix_unitaire_ttc_facture),
  };
}

function orderLineCategory(line: {
  instantane_variante: Prisma.JsonValue;
  stock: { type_article: TypeArticleStock | null } | null;
}) {
  const variant = asJsonObject(line.instantane_variante);
  const snapshotCategory = variant?.type_article;
  const category =
    typeof snapshotCategory === 'string' &&
    Object.values(TypeArticleStock).includes(
      snapshotCategory as TypeArticleStock,
    )
      ? (snapshotCategory as TypeArticleStock)
      : line.stock?.type_article;
  if (!category) {
    throw new ConflictException(
      'La catégorie d’un article de la commande est absente.',
    );
  }
  return category;
}

function isJsonObject(
  value: Prisma.JsonValue | null,
): value is Prisma.JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decimalFromJson(value: Prisma.JsonValue | undefined) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,8})(\.\d{1,3})?$/.test(value)
  ) {
    return null;
  }
  return new Prisma.Decimal(value);
}

function asJsonObject(
  value: Prisma.JsonValue | null,
): Prisma.JsonObject | null {
  return isJsonObject(value) ? value : null;
}

function asInputJson(value: Prisma.JsonValue): Prisma.InputJsonValue {
  if (value === null) {
    throw new ConflictException('L’instantané fiscal du document est absent.');
  }
  return value as Prisma.InputJsonValue;
}

function jsonString(value: Prisma.JsonValue | undefined): string | null {
  return typeof value === 'string' ? value : null;
}

function asStringRecord(value: Prisma.JsonValue): Record<string, string> {
  if (!isJsonObject(value)) {
    throw new ConflictException(
      'L’instantané fiscal du document est invalide.',
    );
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      typeof entry === 'string' && entry ? [[key, entry]] : [],
    ),
  );
}

function optionalTrimmed(value: string | undefined) {
  return value?.trim() || null;
}

function dateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(
      'La date d’effet doit être au format AAAA-MM-JJ.',
    );
  }
  const result = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(result.getTime()) ||
    result.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException('La date d’effet est invalide.');
  }
  return result;
}

function utcToday() {
  const today = new Date();
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
}

function previousDay(date: Date) {
  return new Date(date.getTime() - 24 * 60 * 60 * 1000);
}

function safeFilename(value: string) {
  return value.replace(/[^A-Za-z0-9._-]/g, '_');
}
