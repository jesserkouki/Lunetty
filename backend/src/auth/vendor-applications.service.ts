import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  RoleMembre,
  StatutAdhesion,
  StatutDemandeVendeur,
  StatutMagasin,
  TypeAdresse,
} from '@prisma/client';
import { createReadStream, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { createStoreSlug } from '../stores/store-slug';
import { assertCanCreateOwnedStore } from '../stores/store-owner-create.guard';

const DOCUMENT_KEY_PATTERN = /^[a-f0-9]{32}\.(?:pdf|jpg|png)$/;

@Injectable()
export class VendorApplicationsService {
  private readonly documentDirectory = resolve(
    process.cwd(),
    'uploads',
    'seller-applications',
  );

  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.demandeVendeur.findMany({
      where: { statut: StatutDemandeVendeur.EN_ATTENTE },
      select: {
        id: true,
        nom_magasin: true,
        adresse_ligne_1: true,
        adresse_ville: true,
        adresse_region: true,
        adresse_code_postal: true,
        statut: true,
        cree_le: true,
        utilisateur: {
          select: {
            id: true,
            prenom: true,
            nom: true,
            email: true,
            telephone: true,
            offre_vendeur_snapshot: true,
          },
        },
        documents: {
          select: {
            id: true,
            nom_fichier: true,
            type_fichier: true,
            taille_octets: true,
          },
          orderBy: { cree_le: 'asc' },
        },
      },
      orderBy: { cree_le: 'asc' },
    });
  }

  async getDocument(applicationId: string, documentId: string) {
    const document = await this.prisma.documentDemandeVendeur.findFirst({
      where: { id: documentId, demande_id: applicationId },
      select: {
        demande_id: true,
        cle_stockage: true,
        nom_fichier: true,
        type_fichier: true,
      },
    });
    if (!document || !DOCUMENT_KEY_PATTERN.test(document.cle_stockage)) {
      throw new NotFoundException('Justificatif introuvable.');
    }

    const filePath = resolve(
      this.documentDirectory,
      applicationId,
      document.cle_stockage,
    );
    if (!existsSync(filePath)) {
      throw new NotFoundException('Justificatif introuvable.');
    }
    return {
      stream: createReadStream(filePath),
      contentType: document.type_fichier,
      fileName: document.nom_fichier,
    };
  }

  async review(
    actorId: string,
    applicationId: string,
    input: unknown,
  ) {
    if (!isRecord(input)) {
      throw new ConflictException('Une décision d’examen est obligatoire.');
    }
    if (input.status !== 'APPROVED' && input.status !== 'REJECTED') {
      throw new ConflictException(
        'status doit être APPROVED ou REJECTED.',
      );
    }
    const reason = requiredString(input.reason, 'reason', 1000);

    return this.prisma.$transaction(async (transaction) => {
      const application = await transaction.demandeVendeur.findUnique({
        where: { id: applicationId },
        select: {
          id: true,
          statut: true,
          nom_magasin: true,
          adresse_ligne_1: true,
          adresse_ville: true,
          adresse_region: true,
          adresse_code_postal: true,
          utilisateur_id: true,
          utilisateur: {
            select: {
              offre_vendeur_id: true,
              offre_vendeur_snapshot: true,
            },
          },
        },
      });
      if (!application) {
        throw new NotFoundException('Demande vendeur introuvable.');
      }
      if (application.statut !== StatutDemandeVendeur.EN_ATTENTE) {
        throw new ConflictException('Cette demande a déjà été examinée.');
      }

      let magasinId: string | null = null;
      if (input.status === 'APPROVED') {
        await assertCanCreateOwnedStore(
          transaction,
          application.utilisateur_id,
        );
        const slug = createStoreSlug(application.nom_magasin);
        const store = await transaction.magasin.create({
          data: {
            nom: application.nom_magasin,
            slug,
            statut: StatutMagasin.ACTIVE,
            offre_vendeur_id: application.utilisateur.offre_vendeur_id,
            offre_vendeur_snapshot:
              application.utilisateur.offre_vendeur_snapshot &&
              typeof application.utilisateur.offre_vendeur_snapshot === 'object' &&
              !Array.isArray(application.utilisateur.offre_vendeur_snapshot)
                ? (application.utilisateur
                    .offre_vendeur_snapshot as Prisma.InputJsonValue)
                : Prisma.JsonNull,
          },
          select: { id: true },
        });
        await transaction.adresse.create({
          data: {
            magasin_id: store.id,
            type: TypeAdresse.STORE,
            ligne_1: application.adresse_ligne_1,
            ville: application.adresse_ville,
            region: application.adresse_region,
            code_postal: application.adresse_code_postal,
          },
        });
        await transaction.membreMagasin.create({
          data: {
            magasin_id: store.id,
            utilisateur_id: application.utilisateur_id,
            role: RoleMembre.PROPRIETAIRE,
            statut: StatutAdhesion.ACTIVE,
            rejoint_le: new Date(),
          },
        });
        magasinId = store.id;
      }

      const updated = await transaction.demandeVendeur.update({
        where: { id: application.id },
        data: {
          statut:
            input.status === 'APPROVED'
              ? StatutDemandeVendeur.APPROUVEE
              : StatutDemandeVendeur.REFUSEE,
          magasin_id: magasinId,
          motif_refus: input.status === 'REJECTED' ? reason : null,
          modere_par_id: actorId,
          modere_le: new Date(),
        },
        select: {
          id: true,
          statut: true,
          magasin_id: true,
          motif_refus: true,
          modere_le: true,
        },
      });
      return updated;
    });
  }
}

function requiredString(
  value: unknown,
  field: string,
  maximumLength: number,
) {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > maximumLength
  ) {
    throw new ConflictException(
      `${field} doit être une chaîne non vide de ${maximumLength} caractères maximum.`,
    );
  }
  return value.trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
