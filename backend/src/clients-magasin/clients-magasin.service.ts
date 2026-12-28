import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CoteOeil,
  Prisma,
  SourceClientMagasin,
  StatutCommande,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { paginated } from '../common/dto/pagination.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClientPrescriptionDto } from './dto/create-client-prescription.dto';
import { CreateClientMagasinDto } from './dto/create-client-magasin.dto';
import { ClientsMagasinQueryDto } from './dto/clients-magasin-query.dto';
import { UpdateClientMagasinDto } from './dto/update-client-magasin.dto';
import { UpdateClientPrescriptionDto } from './dto/update-client-prescription.dto';
import { ClientPrescriptionEyeDto } from './dto/client-prescription-eye.dto';

const clientListSelect = {
  id: true,
  prenom: true,
  nom: true,
  telephone: true,
  email: true,
  source: true,
  cree_le: true,
  consentement_donnees_le: true,
  consentement_communications_le: true,
} satisfies Prisma.ClientMagasinSelect;

const prescriptionSelect = {
  id: true,
  titre: true,
  prescrit_le: true,
  expire_le: true,
  notes: true,
  cree_le: true,
  modifie_le: true,
  yeux: {
    select: {
      cote: true,
      sphere: true,
      cylindre: true,
      axe: true,
      addition: true,
      ecart_pupillaire: true,
    },
    orderBy: { cote: 'asc' },
  },
} satisfies Prisma.OrdonnanceSelect;

type ClientMetrics = {
  client_id: string;
  nb_commandes: number;
  total_depense: Prisma.Decimal;
  solde_du: Prisma.Decimal;
  derniere_visite: Date | null;
};

type AccountMatch = {
  id: string;
  profil_client_id: string | null;
};

@Injectable()
export class ClientsMagasinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async list(
    userId: string,
    storeId: string,
    query: ClientsMagasinQueryDto,
  ) {
    await this.authorize(userId, storeId, 'clients.read');
    const search = query.q?.trim();
    const where: Prisma.ClientMagasinWhereInput = {
      magasin_id: storeId,
      supprime_le: null,
      ...(query.source ? { source: query.source } : {}),
      ...(search
        ? {
            OR: [
              { prenom: { contains: search, mode: 'insensitive' } },
              { nom: { contains: search, mode: 'insensitive' } },
              { telephone: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    return this.prisma.$transaction(async (tx) => {
      const [clients, total] = await Promise.all([
        tx.clientMagasin.findMany({
          where,
          select: clientListSelect,
          orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }],
          skip: query.skip,
          take: query.limit,
        }),
        tx.clientMagasin.count({ where }),
      ]);
      const metrics = await this.metricsForClients(
        tx,
        storeId,
        clients.map((client) => client.id),
      );
      const byId = new Map(metrics.map((item) => [item.client_id, item]));
      const data = clients.map((client) => ({
        ...client,
        ...(byId.get(client.id) ?? {
          nb_commandes: 0,
          total_depense: new Prisma.Decimal(0),
          derniere_visite: null,
          solde_du: new Prisma.Decimal(0),
        }),
      }));
      return paginated(data, total, query.page, query.limit);
    });
  }

  async get(userId: string, storeId: string, clientId: string) {
    await this.authorize(userId, storeId, 'clients.read');
    const client = await this.prisma.clientMagasin.findFirst({
      where: { id: clientId, magasin_id: storeId, supprime_le: null },
      select: {
        ...clientListSelect,
        date_naissance: true,
        adresse_ligne: true,
        adresse_ville: true,
        identifiant_fiscal: true,
        numero_cnam: true,
        mutuelle: true,
        notes: true,
        cree_par_id: true,
        modifie_le: true,
        utilisateur_id: true,
        commandes: {
          where: { magasin_id: storeId },
          select: {
            id: true,
            numero_commande: true,
            statut: true,
            devise: true,
            sous_total: true,
            total_remise: true,
            total_livraison: true,
            total_general: true,
            passee_le: true,
            terminee_le: true,
            cree_le: true,
            paiements: {
              select: {
                id: true,
                fournisseur: true,
                statut: true,
                montant: true,
                devise: true,
                paye_le: true,
                remboursements: {
                  select: {
                    id: true,
                    montant: true,
                    devise: true,
                    statut: true,
                    traite_le: true,
                  },
                },
              },
              orderBy: { cree_le: 'desc' },
            },
          },
          orderBy: { cree_le: 'desc' },
        },
        rendez_vous: {
          where: { magasin_id: storeId },
          select: {
            id: true,
            statut: true,
            type_service: true,
            commence_le: true,
            termine_le: true,
            note_interne: true,
            cree_le: true,
          },
          orderBy: { commence_le: 'desc' },
        },
      },
    });
    if (!client) throw new NotFoundException('Client introuvable.');
    const { utilisateur_id: linkedUserId, ...clientData } = client;
    const [metrics] = await this.metricsForClients(
      this.prisma,
      storeId,
      [clientId],
    );
    return {
      ...clientData,
      compte_lie: linkedUserId !== null,
      nb_commandes: metrics?.nb_commandes ?? 0,
      total_depense: metrics?.total_depense ?? new Prisma.Decimal(0),
      solde_du: metrics?.solde_du ?? new Prisma.Decimal(0),
      derniere_visite: metrics?.derniere_visite ?? null,
    };
  }

  async create(
    userId: string,
    storeId: string,
    input: CreateClientMagasinDto,
    source: SourceClientMagasin = SourceClientMagasin.COMPTOIR,
  ) {
    await this.authorize(userId, storeId, 'clients.write');
    const contact = this.normalizeContact(input.telephone, input.email);
    if (!contact.telephone && !contact.email) {
      throw new BadRequestException('Un téléphone ou un e-mail est obligatoire.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const duplicate = await this.findDuplicate(tx, storeId, contact);
        if (duplicate) throw this.duplicateException(duplicate);
        const created = await tx.clientMagasin.create({
          data: {
            magasin_id: storeId,
            prenom: input.prenom.trim(),
            nom: input.nom.trim(),
            telephone: contact.telephone,
            email: contact.email,
            date_naissance: input.date_naissance
              ? this.dateOnly(input.date_naissance)
              : null,
            adresse_ligne: input.adresse_ligne?.trim() || null,
            adresse_ville: input.adresse_ville?.trim() || null,
            identifiant_fiscal: input.identifiant_fiscal?.trim() || null,
            numero_cnam: input.numero_cnam?.trim() || null,
            mutuelle: input.mutuelle?.trim() || null,
            notes: input.notes?.trim() || null,
            source,
            consentement_donnees_le: input.consentement_donnees
              ? new Date()
              : null,
            consentement_communications_le: input.consentement_communications
              ? new Date()
              : null,
            cree_par_id: userId,
          },
          select: clientListSelect,
        });
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'client.created',
          entityType: 'client',
          entityId: created.id,
          description: `Fiche client ${created.prenom} ${created.nom} créée`,
          after: {
            source: created.source,
            hasPhone: Boolean(created.telephone),
            hasEmail: Boolean(created.email),
          },
        });
        if (!input.lier_compte_avec_consentement) return created;
        const linked = await this.linkByContactInTransaction(
          tx,
          userId,
          storeId,
          created.id,
          true,
        );
        return linked;
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const duplicate = await this.findDuplicate(
          this.prisma,
          storeId,
          contact,
        );
        if (duplicate) throw this.duplicateException(duplicate);
      }
      throw error;
    }
  }

  async update(
    userId: string,
    storeId: string,
    clientId: string,
    input: UpdateClientMagasinDto,
  ) {
    await this.authorize(userId, storeId, 'clients.write');
    const data: Prisma.ClientMagasinUpdateInput = {
      ...(input.prenom !== undefined ? { prenom: input.prenom.trim() } : {}),
      ...(input.nom !== undefined ? { nom: input.nom.trim() } : {}),
      ...(input.telephone !== undefined
        ? { telephone: this.normalizePhone(input.telephone) }
        : {}),
      ...(input.email !== undefined
        ? { email: this.normalizeEmail(input.email) }
        : {}),
      ...(input.date_naissance !== undefined
        ? {
            date_naissance: input.date_naissance
              ? this.dateOnly(input.date_naissance)
              : null,
          }
        : {}),
      ...(input.adresse_ligne !== undefined
        ? { adresse_ligne: input.adresse_ligne?.trim() || null }
        : {}),
      ...(input.adresse_ville !== undefined
        ? { adresse_ville: input.adresse_ville?.trim() || null }
        : {}),
      ...(input.identifiant_fiscal !== undefined
        ? { identifiant_fiscal: input.identifiant_fiscal?.trim() || null }
        : {}),
      ...(input.numero_cnam !== undefined
        ? { numero_cnam: input.numero_cnam?.trim() || null }
        : {}),
      ...(input.mutuelle !== undefined
        ? { mutuelle: input.mutuelle?.trim() || null }
        : {}),
      ...(input.notes !== undefined
        ? { notes: input.notes?.trim() || null }
        : {}),
      ...(input.consentement_donnees !== undefined
        ? {
            consentement_donnees_le: input.consentement_donnees
              ? new Date()
              : null,
          }
        : {}),
      ...(input.consentement_communications !== undefined
        ? {
            consentement_communications_le: input.consentement_communications
              ? new Date()
              : null,
          }
        : {}),
    };
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Au moins un champ doit être renseigné.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await this.findActiveClient(tx, storeId, clientId);
        const telephone =
          input.telephone === undefined
            ? before.telephone
            : this.normalizePhone(input.telephone);
        const email =
          input.email === undefined
            ? before.email
            : this.normalizeEmail(input.email);
        if (!before.utilisateur_id && !telephone && !email) {
          throw new BadRequestException(
            'Un téléphone ou un e-mail est obligatoire pour un client sans compte.',
          );
        }
        const contact = { telephone, email };
        const duplicate = await this.findDuplicate(
          tx,
          storeId,
          contact,
          clientId,
        );
        if (duplicate) throw this.duplicateException(duplicate);
        const updated = await tx.clientMagasin.update({
          where: { id: clientId },
          data,
          select: clientListSelect,
        });
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'client.updated',
          entityType: 'client',
          entityId: clientId,
          description: `Fiche client ${updated.prenom} ${updated.nom} modifiée`,
          before: { modifiedFields: Object.keys(data) },
          after: {
            modifiedFields: Object.keys(data),
            consentementDonnees: updated.consentement_donnees_le !== null,
            consentementCommunications:
              updated.consentement_communications_le !== null,
          },
        });
        return updated;
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const contact = this.normalizeContact(input.telephone, input.email);
        const duplicate = await this.findDuplicate(
          this.prisma,
          storeId,
          contact,
          clientId,
        );
        if (duplicate) throw this.duplicateException(duplicate);
      }
      throw error;
    }
  }

  async remove(userId: string, storeId: string, clientId: string) {
    await this.authorize(userId, storeId, 'clients.write');
    return this.prisma.$transaction(async (tx) => {
      const client = await this.findActiveClient(tx, storeId, clientId);
      const unfinished = await tx.commande.findFirst({
        where: {
          magasin_id: storeId,
          client_magasin_id: clientId,
          statut: {
            notIn: [
              StatutCommande.TERMINE,
              StatutCommande.ANNULE,
              StatutCommande.REMBOURSE,
              StatutCommande.PARTIELLEMENT_REMBOURSE,
            ],
          },
        },
        select: { id: true },
      });
      if (unfinished) {
        throw new ConflictException(
          'Ce client a des commandes en cours et ne peut pas être supprimé.',
        );
      }
      await tx.clientMagasin.update({
        where: { id: clientId },
        data: { supprime_le: new Date() },
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'client.deleted',
        entityType: 'client',
        entityId: clientId,
        description: `Fiche client ${client.prenom} ${client.nom} supprimée`,
      });
      return { success: true };
    });
  }

  async upsertDepuisUtilisateur(
    magasinId: string,
    utilisateurId: string,
    source: SourceClientMagasin = SourceClientMagasin.EN_LIGNE,
  ) {
    return this.prisma.$transaction((tx) =>
      this.upsertDansTransaction(tx, magasinId, utilisateurId, source),
    );
  }

  async upsertDansTransaction(
    tx: Prisma.TransactionClient,
    magasinId: string,
    utilisateurId: string,
    source: SourceClientMagasin = SourceClientMagasin.EN_LIGNE,
  ) {
    const existing = await tx.clientMagasin.findUnique({
      where: {
        magasin_id_utilisateur_id: {
          magasin_id: magasinId,
          utilisateur_id: utilisateurId,
        },
      },
    });
    if (existing) {
      if (existing.supprime_le) {
        return tx.clientMagasin.update({
          where: { id: existing.id },
          data: { supprime_le: null },
        });
      }
      return existing;
    }

    const user = await tx.utilisateur.findFirst({
      where: { id: utilisateurId, supprime_le: null },
      select: {
        id: true,
        prenom: true,
        nom: true,
        telephone: true,
        email: true,
        profil_client: { select: { id: true, date_naissance: true } },
      },
    });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');

    const telephone = this.normalizePhone(user.telephone);
    const email = this.normalizeEmail(user.email);
    const contactConflict = await tx.clientMagasin.findFirst({
      where: {
        magasin_id: magasinId,
        OR: [
          ...(telephone ? [{ telephone }] : []),
          ...(email ? [{ email }] : []),
        ],
      },
      select: { id: true },
    });
    const client = await tx.clientMagasin.upsert({
      where: {
        magasin_id_utilisateur_id: {
          magasin_id: magasinId,
          utilisateur_id: utilisateurId,
        },
      },
      create: {
        magasin_id: magasinId,
        utilisateur_id: utilisateurId,
        profil_client_id: user.profil_client?.id ?? null,
        prenom: user.prenom,
        nom: user.nom,
        telephone: contactConflict ? null : telephone,
        email: contactConflict ? null : email,
        date_naissance: user.profil_client?.date_naissance ?? null,
        source,
      },
      update: {},
    });
    await this.audit.record(tx, {
      storeId: magasinId,
      actorId: utilisateurId,
      action: 'client.online_upserted',
      entityType: 'client',
      entityId: client.id,
      description: 'Fiche client créée depuis une activité en ligne',
      metadata: { source },
    });
    return client;
  }

  async linkAccount(
    userId: string,
    storeId: string,
    clientId: string,
    consentementExplicite: boolean,
  ) {
    await this.authorize(userId, storeId, 'clients.write');
    if (!consentementExplicite) {
      throw new ForbiddenException(
        'Le consentement explicite du client est requis pour lier son compte.',
      );
    }
    return this.prisma.$transaction((tx) =>
      this.linkByContactInTransaction(tx, userId, storeId, clientId, true),
    );
  }

  async listPrescriptions(userId: string, storeId: string, clientId: string) {
    await this.authorizePrescriptionData(userId, storeId, 'clients.read');
    return this.prisma.$transaction(async (tx) => {
      const client = await this.findActiveClient(tx, storeId, clientId);
      this.requireHealthDataConsent(client.consentement_donnees_le);
      const prescriptions = await tx.ordonnance.findMany({
        where: {
          client_magasin_id: clientId,
          magasin_prescripteur_id: storeId,
        },
        select: prescriptionSelect,
        orderBy: [{ prescrit_le: 'desc' }, { cree_le: 'desc' }],
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'client.prescriptions.viewed',
        entityType: 'client',
        entityId: client.id,
        description: `Ordonnances du client ${client.prenom} ${client.nom} consultées`,
        metadata: { count: prescriptions.length },
      });
      return prescriptions;
    });
  }

  async createPrescription(
    userId: string,
    storeId: string,
    clientId: string,
    input: CreateClientPrescriptionDto,
  ) {
    await this.authorizePrescriptionData(userId, storeId, 'clients.write');
    return this.prisma.$transaction(async (tx) => {
      const client = await this.findActiveClient(tx, storeId, clientId);
      this.requireHealthDataConsent(client.consentement_donnees_le);
      this.validateEyes(input.yeux);
      const prescription = await tx.ordonnance.create({
        data: {
          client_magasin_id: clientId,
          magasin_prescripteur_id: storeId,
          profil_client_id: client.profil_client_id,
          titre: input.titre?.trim() || null,
          prescrit_le: input.prescrit_le
            ? this.dateOnly(input.prescrit_le)
            : null,
          expire_le: input.expire_le ? this.dateOnly(input.expire_le) : null,
          notes: input.notes?.trim() || null,
          yeux: { create: input.yeux.map((eye) => this.eyeData(eye)) },
        },
        select: prescriptionSelect,
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'client.prescription.created',
        entityType: 'prescription',
        entityId: prescription.id,
        description: `Ordonnance créée pour le client ${client.prenom} ${client.nom}`,
      });
      return prescription;
    });
  }

  async updatePrescription(
    userId: string,
    storeId: string,
    clientId: string,
    prescriptionId: string,
    input: UpdateClientPrescriptionDto,
  ) {
    await this.authorizePrescriptionData(userId, storeId, 'clients.write');
    return this.prisma.$transaction(async (tx) => {
      const client = await this.findActiveClient(tx, storeId, clientId);
      this.requireHealthDataConsent(client.consentement_donnees_le);
      const current = await tx.ordonnance.findFirst({
        where: {
          id: prescriptionId,
          client_magasin_id: clientId,
          magasin_prescripteur_id: storeId,
        },
        select: { id: true },
      });
      if (!current) throw new NotFoundException('Ordonnance introuvable.');
      this.validateEyes(input.yeux);
      const updated = await tx.ordonnance.update({
        where: { id: prescriptionId },
        data: {
          ...(input.titre !== undefined
            ? { titre: input.titre?.trim() || null }
            : {}),
          ...(input.prescrit_le !== undefined
            ? {
                prescrit_le: input.prescrit_le
                  ? this.dateOnly(input.prescrit_le)
                  : null,
              }
            : {}),
          ...(input.expire_le !== undefined
            ? {
                expire_le: input.expire_le
                  ? this.dateOnly(input.expire_le)
                  : null,
              }
            : {}),
          ...(input.notes !== undefined
            ? { notes: input.notes?.trim() || null }
            : {}),
          ...(input.yeux
            ? {
                yeux: {
                  deleteMany: {},
                  create: input.yeux.map((eye) => this.eyeData(eye)),
                },
              }
            : {}),
        },
        select: prescriptionSelect,
      });
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'client.prescription.updated',
        entityType: 'prescription',
        entityId: prescriptionId,
        description: `Ordonnance du client ${client.prenom} ${client.nom} modifiée`,
        metadata: { modifiedFields: Object.keys(input) },
      });
      return updated;
    });
  }

  async removePrescription(
    userId: string,
    storeId: string,
    clientId: string,
    prescriptionId: string,
  ) {
    await this.authorizePrescriptionData(userId, storeId, 'clients.write');
    return this.prisma.$transaction(async (tx) => {
      const client = await this.findActiveClient(tx, storeId, clientId);
      const prescription = await tx.ordonnance.findFirst({
        where: {
          id: prescriptionId,
          client_magasin_id: clientId,
          magasin_prescripteur_id: storeId,
        },
        select: { id: true },
      });
      if (!prescription) throw new NotFoundException('Ordonnance introuvable.');
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'client.prescription.deleted',
        entityType: 'prescription',
        entityId: prescriptionId,
        description: `Ordonnance du client ${client.prenom} ${client.nom} supprimée`,
      });
      await tx.ordonnance.delete({ where: { id: prescriptionId } });
      return { success: true };
    });
  }

  async exportClient(userId: string, storeId: string, clientId: string) {
    await this.authorize(userId, storeId, 'clients.read');
    const [client, prescriptions] = await Promise.all([
      this.get(userId, storeId, clientId),
      this.listPrescriptions(userId, storeId, clientId),
    ]);
    return { client, ordonnances: prescriptions };
  }

  async importCsv(userId: string, storeId: string, csv: string) {
    await this.authorize(userId, storeId, 'clients.write');
    const rows = this.parseCsv(csv.replace(/^\uFEFF/, ''));
    if (rows.length === 0) {
      throw new BadRequestException('Le fichier CSV est vide.');
    }
    const headers = rows[0].map((value) => value.trim().toLowerCase());
    const requiredHeaders = ['prenom', 'nom', 'telephone', 'email'];
    const positions = new Map(
      headers.map((header, index) => [header, index]),
    );
    if (requiredHeaders.some((header) => !positions.has(header))) {
      throw new BadRequestException(
        'Le CSV doit contenir les colonnes prenom, nom, telephone et email.',
      );
    }

    const duplicates: Array<{ ligne: number; client: unknown }> = [];
    const invalides: Array<{ ligne: number; raison: string }> = [];
    let created = 0;
    for (const [index, row] of rows.slice(1).entries()) {
      const lineNumber = index + 2;
      if (row.every((value) => !value.trim())) continue;
      const value = (key: string) => {
        const position = positions.get(key);
        return position === undefined ? '' : (row[position] ?? '').trim();
      };
      const prenom = value('prenom');
      const nom = value('nom');
      const telephone = value('telephone');
      const email = value('email');
      if (!prenom || !nom || (!telephone && !email)) {
        invalides.push({
          ligne: lineNumber,
          raison: 'Prénom, nom et téléphone ou e-mail sont requis.',
        });
        continue;
      }
      if (
        prenom.length > 100 ||
        nom.length > 100 ||
        telephone.length > 30 ||
        email.length > 255 ||
        (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      ) {
        invalides.push({
          ligne: lineNumber,
          raison: 'Une valeur dépasse sa longueur maximale ou l’e-mail est invalide.',
        });
        continue;
      }
      const contact = this.normalizeContact(telephone, email);
      const duplicate = await this.findDuplicate(this.prisma, storeId, contact);
      if (duplicate) {
        duplicates.push({ ligne: lineNumber, client: duplicate });
        continue;
      }
      try {
        await this.create(
          userId,
          storeId,
          { prenom, nom, telephone, email },
          SourceClientMagasin.IMPORT,
        );
        created += 1;
      } catch (error) {
        if (error instanceof ConflictException) {
          duplicates.push({ ligne: lineNumber, client: null });
          continue;
        }
        throw error;
      }
    }
    return { created, duplicates, invalides };
  }

  private async metricsForClients(
    tx: Prisma.TransactionClient,
    storeId: string,
    clientIds: string[],
  ) {
    if (clientIds.length === 0) return [] as ClientMetrics[];
    const clientIdsSql = Prisma.join(
      clientIds.map((id) => Prisma.sql`${id}::uuid`),
    );
    return tx.$queryRaw<ClientMetrics[]>(Prisma.sql`
      WITH order_metrics AS (
        SELECT
          orders."client_magasin_id" AS client_id,
          COUNT(*)::INTEGER AS nb_commandes,
          COALESCE(SUM(GREATEST(
            COALESCE(payments.total, 0) - COALESCE(refunds.total, 0),
            0
          )), 0)::numeric(12, 3) AS total_depense,
          COALESCE(SUM(
            CASE
              WHEN orders."status"::text NOT IN ('CANCELLED', 'REFUNDED')
              THEN GREATEST(
                orders."grand_total" - COALESCE(payments.total, 0) + COALESCE(refunds.total, 0),
                0
              )
              ELSE 0
            END
          ), 0)::numeric(12, 3) AS solde_du,
          MAX(orders."completed_at") FILTER (
            WHERE orders."status"::text = 'COMPLETED'
          ) AS derniere_commande
        FROM "commandes" orders
        LEFT JOIN LATERAL (
          SELECT SUM(payment."amount") AS total
          FROM "paiements" payment
          WHERE payment."order_id" = orders."id"
            AND payment."status"::text IN ('SUCCEEDED', 'REFUNDED', 'PARTIALLY_REFUNDED')
        ) payments ON TRUE
        LEFT JOIN LATERAL (
          SELECT SUM(refund."amount") AS total
          FROM "remboursements" refund
          WHERE refund."order_id" = orders."id"
            AND refund."status"::text = 'SUCCEEDED'
        ) refunds ON TRUE
        WHERE orders."magasin_id" = ${storeId}::uuid
          AND orders."client_magasin_id" IN (${clientIdsSql})
        GROUP BY orders."client_magasin_id"
      ),
      visits AS (
        SELECT
          appointment."client_magasin_id" AS client_id,
          MAX(appointment."starts_at") AS derniere_visite
        FROM "rendez_vous" appointment
        WHERE appointment."magasin_id" = ${storeId}::uuid
          AND appointment."status"::text = 'COMPLETED'
          AND appointment."client_magasin_id" IN (${clientIdsSql})
        GROUP BY appointment."client_magasin_id"
      )
      SELECT
        clients.id AS client_id,
        COALESCE(order_metrics.nb_commandes, 0)::INTEGER AS nb_commandes,
        COALESCE(order_metrics.total_depense, 0)::numeric(12, 3) AS total_depense,
        COALESCE(order_metrics.solde_du, 0)::numeric(12, 3) AS solde_du,
        GREATEST(order_metrics.derniere_commande, visits.derniere_visite) AS derniere_visite
      FROM "clients_magasins" clients
      LEFT JOIN order_metrics ON order_metrics.client_id = clients.id
      LEFT JOIN visits ON visits.client_id = clients.id
      WHERE clients."magasin_id" = ${storeId}::uuid
        AND clients.id IN (${clientIdsSql})
    `);
  }

  private parseCsv(input: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    for (let index = 0; index < input.length; index += 1) {
      const character = input[index];
      if (character === '"') {
        if (quoted && input[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = !quoted;
        }
      } else if (character === ',' && !quoted) {
        row.push(cell);
        cell = '';
      } else if ((character === '\n' || character === '\r') && !quoted) {
        if (character === '\r' && input[index + 1] === '\n') index += 1;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += character;
      }
    }
    if (quoted) throw new BadRequestException('Le CSV contient un champ entre guillemets non fermé.');
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  private async findActiveClient(
    tx: Prisma.TransactionClient,
    storeId: string,
    clientId: string,
  ) {
    const client = await tx.clientMagasin.findFirst({
      where: { id: clientId, magasin_id: storeId, supprime_le: null },
    });
    if (!client) throw new NotFoundException('Client introuvable.');
    return client;
  }

  private async findDuplicate(
    tx: Prisma.TransactionClient | PrismaService,
    storeId: string,
    contact: { telephone: string | null; email: string | null },
    exceptId?: string,
  ) {
    const OR: Prisma.ClientMagasinWhereInput[] = [
      ...(contact.telephone ? [{ telephone: contact.telephone }] : []),
      ...(contact.email ? [{ email: contact.email }] : []),
    ];
    if (OR.length === 0) return null;
    return tx.clientMagasin.findFirst({
      where: {
        magasin_id: storeId,
        ...(exceptId ? { id: { not: exceptId } } : {}),
        OR,
      },
      select: { ...clientListSelect, supprime_le: true },
    });
  }

  private duplicateException(
    client: Prisma.ClientMagasinGetPayload<{
      select: typeof clientListSelect & { supprime_le: true };
    }>,
  ) {
    if (client.supprime_le) {
      return new ConflictException(
        'Ces coordonnées sont déjà associées à une fiche supprimée de cette boutique.',
      );
    }
    const { supprime_le: _deletedAt, ...activeClient } = client;
    return new ConflictException({
      message: 'Un client avec ce téléphone ou cet e-mail existe déjà.',
      client: activeClient,
    });
  }

  private async linkByContactInTransaction(
    tx: Prisma.TransactionClient,
    actorId: string,
    storeId: string,
    clientId: string,
    consentementExplicite: boolean,
  ) {
    if (!consentementExplicite) {
      throw new ForbiddenException(
        'Le consentement explicite du client est requis pour lier son compte.',
      );
    }
    const client = await this.findActiveClient(tx, storeId, clientId);
    if (client.utilisateur_id) {
      return { id: client.id, compte_lie: true };
    }
    const match = await this.matchAccountByContact(tx, client);
    if (!match) return { id: client.id, compte_lie: false };

    const existing = await tx.clientMagasin.findUnique({
      where: {
        magasin_id_utilisateur_id: {
          magasin_id: storeId,
          utilisateur_id: match.id,
        },
      },
    });
    if (existing && existing.id !== clientId) {
      await tx.commande.updateMany({
        where: { magasin_id: storeId, client_magasin_id: existing.id },
        data: { client_magasin_id: clientId },
      });
      await tx.rendezVous.updateMany({
        where: { magasin_id: storeId, client_magasin_id: existing.id },
        data: { client_magasin_id: clientId },
      });
      await tx.ordonnance.updateMany({
        where: {
          client_magasin_id: existing.id,
          magasin_prescripteur_id: storeId,
        },
        data: { client_magasin_id: clientId },
      });
      await this.audit.record(tx, {
        storeId,
        actorId,
        action: 'client.account_duplicate_merged',
        entityType: 'client',
        entityId: existing.id,
        description: `Fiche client en ligne fusionnée après consentement dans la fiche ${clientId}`,
        metadata: { mergedIntoClientId: clientId },
      });
      await tx.clientMagasin.delete({ where: { id: existing.id } });
    }
    const linked = await tx.clientMagasin.update({
      where: { id: clientId },
      data: {
        utilisateur_id: match.id,
        profil_client_id: match.profil_client_id,
      },
      select: clientListSelect,
    });
    await this.audit.record(tx, {
      storeId,
      actorId,
      action: 'client.account_linked',
      entityType: 'client',
      entityId: clientId,
      description: `Compte plateforme lié à la fiche client ${client.prenom} ${client.nom} avec consentement`,
    });
    return { id: linked.id, compte_lie: true };
  }

  private async matchAccountByContact(
    tx: Prisma.TransactionClient,
    client: { telephone: string | null; email: string | null },
  ): Promise<AccountMatch | null> {
    const OR: Prisma.UtilisateurWhereInput[] = [
      ...(client.telephone ? [{ telephone: client.telephone }] : []),
      ...(client.email ? [{ email: client.email }] : []),
    ];
    if (OR.length === 0) return null;
    const users = await tx.utilisateur.findMany({
      where: { supprime_le: null, OR },
      select: {
        id: true,
        profil_client: { select: { id: true } },
      },
      take: 2,
    });
    if (users.length > 1) {
      throw new ConflictException(
        'Les coordonnées correspondent à plusieurs comptes. Vérifiez-les avec le client.',
      );
    }
    const user = users[0];
    return user
      ? { id: user.id, profil_client_id: user.profil_client?.id ?? null }
      : null;
  }

  private async authorize(
    userId: string,
    storeId: string,
    permission: 'clients.read' | 'clients.write',
  ) {
    return this.storeAuthorization.requirePermission(
      userId,
      storeId,
      permission,
    );
  }

  private async authorizePrescriptionData(
    userId: string,
    storeId: string,
    permission: 'clients.read' | 'clients.write',
  ) {
    await this.authorize(userId, storeId, permission);
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'inventory.view_prescription_data',
    );
  }

  private normalizeContact(telephone?: string | null, email?: string | null) {
    return {
      telephone: this.normalizePhone(telephone),
      email: this.normalizeEmail(email),
    };
  }

  private normalizePhone(value?: string | null) {
    const normalized = value?.trim().replace(/[\s().-]/g, '') ?? '';
    return normalized || null;
  }

  private normalizeEmail(value?: string | null) {
    const normalized = value?.trim().toLowerCase() ?? '';
    return normalized || null;
  }

  private dateOnly(value: string) {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }

  private requireHealthDataConsent(consentDate: Date | null) {
    if (!consentDate) {
      throw new ForbiddenException(
        'Le consentement au traitement des données de santé est requis avant de saisir une ordonnance.',
      );
    }
  }

  private validateEyes(eyes: ClientPrescriptionEyeDto[] | undefined) {
    if (!eyes) return;
    const sides = new Set(eyes.map((eye) => eye.cote));
    if (sides.size !== eyes.length) {
      throw new BadRequestException(
        'Une ordonnance ne peut contenir qu’une seule mesure par œil.',
      );
    }
  }

  private eyeData(eye: ClientPrescriptionEyeDto) {
    return {
      cote: eye.cote as CoteOeil,
      sphere: eye.sphere ? new Prisma.Decimal(eye.sphere) : null,
      cylindre: eye.cylindre ? new Prisma.Decimal(eye.cylindre) : null,
      axe: eye.axe ?? null,
      addition: eye.addition ? new Prisma.Decimal(eye.addition) : null,
      ecart_pupillaire: eye.ecart_pupillaire
        ? new Prisma.Decimal(eye.ecart_pupillaire)
        : null,
    };
  }

  private isUniqueViolation(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}
