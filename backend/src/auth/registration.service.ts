import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CanalCodeVerification,
  EtapeInscription,
  ModeInscription,
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutAdhesion,
  StatutDemandeVendeur,
  StatutMagasin,
  StatutUtilisateur,
  TypeAdresse,
} from '@prisma/client';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordHasher } from './password-hasher.service';
import { JwtTokenService } from './jwt-token.service';
import { ClerkIdentityService } from './clerk-identity.service';
import { VerificationDeliveryService } from './verification-delivery.service';
import { registrationDraftExpiryCutoff } from './registration-draft-expiry';
import { createStoreSlug } from '../stores/store-slug';
import { assertCanCreateOwnedStore } from '../stores/store-owner-create.guard';

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_RESEND_MS = 60 * 1000;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_CODE_ATTEMPTS = 5;
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENTS = 5;
const DOCUMENT_KEY_PATTERN = /^[a-f0-9]{32}\.(?:pdf|jpg|png)$/;

const registrationSelect = {
  id: true,
  role: true,
  prenom: true,
  nom: true,
  email: true,
  telephone: true,
  clerk_user_id: true,
  mode_inscription: true,
  email_verifie_le: true,
  telephone_verifie_le: true,
  empreinte_mot_de_passe: true,
  offre_vendeur_id: true,
  offre_vendeur_snapshot: true,
  etape: true,
  modifie_le: true,
} satisfies Prisma.InscriptionEnCoursSelect;

const userSelect = {
  id: true,
  role: true,
  prenom: true,
  nom: true,
  nom_utilisateur: true,
  email: true,
  telephone: true,
  url_image_profil: true,
  statut: true,
  doit_changer_mot_de_passe: true,
  langue_preferee: true,
  offre_vendeur_snapshot: true,
} satisfies Prisma.UtilisateurSelect;

export interface SellerDocumentUploadFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

@Injectable()
export class RegistrationService {
  private readonly documentDirectory = resolve(
    process.cwd(),
    'uploads',
    'seller-applications',
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: JwtTokenService,
    private readonly clerkIdentity: ClerkIdentityService,
    private readonly delivery: VerificationDeliveryService,
  ) {}

  signupConfiguration() {
    return { emailVerificationRequired: emailVerificationRequired() };
  }

  async startEmailRegistration(input: unknown, ip: string) {
    assertVerificationSecretConfigured();
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }

    const role = registrationRole(input.role);
    const prenom = requiredString(input.prenom, 'prenom', 100);
    const nom = requiredString(input.nom, 'nom', 100);
    const email = normalizeEmail(input.email);
    const telephone = normalizePhone(input.telephone);
    const password = requiredString(input.password, 'password', 1024);
    if (password.length < 12) {
      throw new BadRequestException(
        'Le mot de passe doit comporter au moins 12 caractères.',
      );
    }

    const now = new Date();
    if (emailVerificationRequired() || phoneVerificationEnabled()) {
      await this.reserveSendLimits(email, telephone, ip, now);
    }
    await this.deleteExpiredRegistrations();
    await this.assertNoExistingAccount(email, telephone);
    const token = randomBytes(32).toString('base64url');
    let registration;
    try {
      registration = await this.prisma.inscriptionEnCours.create({
        data: {
          jeton_hash: hashToken(token),
          role,
          prenom,
          nom,
          email,
          telephone,
          mode_inscription: ModeInscription.EMAIL,
          empreinte_mot_de_passe: await this.passwordHasher.hash(password),
          etape: emailVerificationRequired()
            ? EtapeInscription.EMAIL
            : phoneVerificationEnabled()
              ? EtapeInscription.TELEPHONE
              : role === RolePlateforme.VENDEUR
                ? EtapeInscription.VENDEUR
                : EtapeInscription.DETAILS,
        },
        select: registrationSelect,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Une inscription est déjà en cours avec cette adresse e-mail ou ce numéro.',
        );
      }
      throw error;
    }

    if (emailVerificationRequired()) {
      try {
        await this.issueCode(
          registration,
          CanalCodeVerification.EMAIL,
          ip,
          true,
        );
      } catch (error) {
        await this.prisma.inscriptionEnCours.delete({
          where: { id: registration.id },
        });
        throw error;
      }
      return this.startedResponse(registration.id, token, 'EMAIL');
    }

    if (phoneVerificationEnabled()) {
      try {
        await this.issueCode(
          registration,
          CanalCodeVerification.SMS,
          ip,
          true,
        );
      } catch (error) {
        await this.prisma.inscriptionEnCours.delete({
          where: { id: registration.id },
        });
        throw error;
      }
      return {
        ...this.startedResponse(registration.id, token, 'SMS'),
        registration: this.publicRegistration(registration),
      };
    }

    if (role === RolePlateforme.CLIENT) {
      return this.completeClientRegistration(registration, null);
    }
    return {
      ...this.startedResponse(registration.id, token, 'VENDEUR'),
      registration: this.publicRegistration(registration),
    };
  }

  async startGoogleRegistration(
    token: string,
    input: unknown,
    ip: string,
  ) {
    assertVerificationSecretConfigured();
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const role = registrationRole(input.role);
    const clerkUserId = await this.clerkIdentity.verifySessionToken(token);
    const profile = await this.clerkIdentity.getVerifiedProfile(clerkUserId);
    const email = normalizeEmail(profile.email);
    await this.reserveSendLimits(email, null, ip, new Date());
    await this.deleteExpiredRegistrations();
    await this.assertNoExistingAccount(email);

    const registrationToken = randomBytes(32).toString('base64url');
    try {
      const registration = await this.prisma.inscriptionEnCours.create({
        data: {
          jeton_hash: hashToken(registrationToken),
          role,
          prenom: profile.firstName?.trim().slice(0, 100) ?? '',
          nom: profile.lastName?.trim().slice(0, 100) ?? '',
          email,
          clerk_user_id: clerkUserId,
          mode_inscription: ModeInscription.GOOGLE,
          email_verifie_le: new Date(),
          etape: EtapeInscription.DETAILS,
        },
        select: registrationSelect,
      });
      return this.startedResponse(registration.id, registrationToken, 'DETAILS');
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const pendingRegistration =
          await this.prisma.inscriptionEnCours.findFirst({
            where: { email: { equals: email, mode: 'insensitive' } },
            select: { id: true },
          });
        if (pendingRegistration) {
          const registration =
            await this.prisma.inscriptionEnCours.update({
              where: { id: pendingRegistration.id },
              data: {
                jeton_hash: hashToken(registrationToken),
                role,
                prenom: profile.firstName?.trim().slice(0, 100) ?? '',
                nom: profile.lastName?.trim().slice(0, 100) ?? '',
                clerk_user_id: clerkUserId,
                mode_inscription: ModeInscription.GOOGLE,
                email_verifie_le: new Date(),
                etape: EtapeInscription.DETAILS,
              },
              select: { id: true },
            });
          return this.startedResponse(
            registration.id,
            registrationToken,
            'DETAILS',
          );
        }
        throw new ConflictException(
          'Un compte ou une inscription existe déjà pour cette adresse e-mail.',
        );
      }
      throw error;
    }
  }

  async getRegistration(id: string, token: string) {
    const registration = await this.requireRegistration(id, token);
    return this.publicRegistration(registration);
  }

  async cancelRegistration(id: string, token: string) {
    const registration = await this.requireRegistration(id, token);
    await this.prisma.inscriptionEnCours.delete({
      where: { id: registration.id },
    });
    return { cancelled: true };
  }

  async addPhone(
    id: string,
    token: string,
    input: unknown,
    ip: string,
  ) {
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const registration = await this.requireRegistration(id, token);
    if (
      registration.etape !== EtapeInscription.DETAILS ||
      !registration.clerk_user_id ||
      !registration.email_verifie_le
    ) {
      throw new ConflictException(
        'Cette inscription ne peut pas encore ajouter un numéro de téléphone.',
      );
    }

    const telephone = normalizePhone(input.telephone);
    const prenom = requiredString(input.prenom, 'prenom', 100);
    const nom = requiredString(input.nom, 'nom', 100);
    await this.assertPhoneAvailable(telephone, registration.id);

    const updated = await this.prisma.inscriptionEnCours.update({
      where: { id: registration.id },
      data: {
        telephone,
        prenom,
        nom,
        etape: phoneVerificationEnabled()
          ? EtapeInscription.TELEPHONE
          : registration.role === RolePlateforme.VENDEUR
            ? EtapeInscription.VENDEUR
            : EtapeInscription.DETAILS,
      },
      select: registrationSelect,
    });
    if (phoneVerificationEnabled()) {
      await this.issueCode(updated, CanalCodeVerification.SMS, ip);
      return this.startedResponse(updated.id, token, 'SMS');
    }
    if (registration.role === RolePlateforme.VENDEUR) {
      return {
        nextStep: 'VENDEUR' as const,
        registration: this.publicRegistration(updated),
      };
    }
    return this.completeClientRegistration(updated, null);
  }

  async verifyEmail(id: string, token: string, input: unknown, ip: string) {
    if (!emailVerificationRequired()) {
      throw new ConflictException('La vérification de l’e-mail est désactivée.');
    }
    const code = requiredCode(input);
    const registration = await this.requireRegistration(id, token);
    if (registration.etape !== EtapeInscription.EMAIL) {
      throw new ConflictException('Cette adresse e-mail a déjà été vérifiée.');
    }
    await this.verifyCode(registration, CanalCodeVerification.EMAIL, code);

    const updated = await this.prisma.inscriptionEnCours.update({
      where: { id: registration.id },
      data: {
        email_verifie_le: new Date(),
        etape: phoneVerificationEnabled()
          ? EtapeInscription.TELEPHONE
          : registration.role === RolePlateforme.VENDEUR
            ? EtapeInscription.VENDEUR
            : EtapeInscription.DETAILS,
      },
      select: registrationSelect,
    });
    if (!phoneVerificationEnabled()) {
      if (registration.role === RolePlateforme.VENDEUR) {
        return {
          nextStep: 'VENDEUR' as const,
          registration: this.publicRegistration(updated),
        };
      }
      return this.completeClientRegistration(updated, null);
    }

    await this.issueCode(updated, CanalCodeVerification.SMS, ip);
    return {
      nextStep: 'TELEPHONE',
      registration: this.publicRegistration(updated),
    };
  }

  async verifyPhone(id: string, token: string, input: unknown) {
    if (!phoneVerificationEnabled()) {
      throw new ConflictException('La vérification du téléphone est désactivée.');
    }
    const code = requiredCode(input);
    const registration = await this.requireRegistration(id, token);
    if (
      registration.etape !== EtapeInscription.TELEPHONE ||
      !registration.telephone ||
      (emailVerificationRequired() &&
        registration.mode_inscription !== ModeInscription.GOOGLE &&
        !registration.email_verifie_le)
    ) {
      throw new ConflictException(
        'Cette inscription ne peut pas encore vérifier son numéro.',
      );
    }
    await this.verifyCode(registration, CanalCodeVerification.SMS, code);

    const verifiedAt = new Date();
    if (registration.role === RolePlateforme.VENDEUR) {
      const updated = await this.prisma.inscriptionEnCours.update({
        where: { id: registration.id },
        data: {
          telephone_verifie_le: verifiedAt,
          etape: EtapeInscription.VENDEUR,
        },
        select: registrationSelect,
      });
      return { nextStep: 'VENDEUR', registration: this.publicRegistration(updated) };
    }

    return this.completeClientRegistration(registration, verifiedAt);
  }

  async continueRegistration(id: string, token: string, ip: string) {
    const registration = await this.requireRegistration(id, token);
    if (
      !emailVerificationRequired() &&
      registration.etape === EtapeInscription.EMAIL &&
      registration.mode_inscription !== ModeInscription.GOOGLE
    ) {
      if (phoneVerificationEnabled()) {
        if (!registration.telephone) {
          throw new ConflictException('Un numéro de téléphone est obligatoire.');
        }
        const updated = await this.prisma.inscriptionEnCours.update({
          where: { id: registration.id },
          data: { etape: EtapeInscription.TELEPHONE },
          select: registrationSelect,
        });
        await this.issueCode(updated, CanalCodeVerification.SMS, ip);
        return {
          nextStep: 'SMS' as const,
          registration: this.publicRegistration(updated),
        };
      }
      const updated = await this.prisma.inscriptionEnCours.update({
        where: { id: registration.id },
        data: {
          etape:
            registration.role === RolePlateforme.VENDEUR
              ? EtapeInscription.VENDEUR
              : EtapeInscription.DETAILS,
        },
        select: registrationSelect,
      });
      if (registration.role === RolePlateforme.VENDEUR) {
        return {
          nextStep: 'VENDEUR' as const,
          registration: this.publicRegistration(updated),
        };
      }
      return this.completeClientRegistration(updated, null);
    }
    if (phoneVerificationEnabled()) {
      throw new ConflictException('La vérification du téléphone est activée.');
    }
    if (
      registration.etape !== EtapeInscription.TELEPHONE ||
      !registration.telephone ||
      (emailVerificationRequired() && !registration.email_verifie_le)
    ) {
      throw new ConflictException('Cette inscription ne peut pas continuer.');
    }

    const updated = await this.prisma.inscriptionEnCours.update({
      where: { id: registration.id },
      data: {
        etape:
          registration.role === RolePlateforme.VENDEUR
            ? EtapeInscription.VENDEUR
            : EtapeInscription.DETAILS,
      },
      select: registrationSelect,
    });
    if (registration.role === RolePlateforme.VENDEUR) {
      return {
        nextStep: 'VENDEUR' as const,
        registration: this.publicRegistration(updated),
      };
    }
    return this.completeClientRegistration(updated, null);
  }

  async resendCode(
    id: string,
    token: string,
    input: unknown,
    ip: string,
  ) {
    if (isRecord(input) && input.channel === 'EMAIL' && !emailVerificationRequired()) {
      throw new ConflictException('La vérification de l’e-mail est désactivée.');
    }
    if (
      !isRecord(input) ||
      (input.channel !== 'EMAIL' && input.channel !== 'SMS') ||
      (input.channel === 'EMAIL' && !emailVerificationRequired()) ||
      (input.channel === 'SMS' && !phoneVerificationEnabled())
    ) {
      throw new BadRequestException(
        phoneVerificationEnabled()
          ? 'channel doit être EMAIL ou SMS.'
          : 'Seuls les codes e-mail sont disponibles.',
      );
    }
    const registration = await this.requireRegistration(id, token);
    const channel =
      input.channel === 'EMAIL'
        ? CanalCodeVerification.EMAIL
        : CanalCodeVerification.SMS;
    if (
      (channel === CanalCodeVerification.EMAIL &&
        registration.etape !== EtapeInscription.EMAIL) ||
      (channel === CanalCodeVerification.SMS &&
        (registration.etape !== EtapeInscription.TELEPHONE ||
          !registration.telephone))
    ) {
      throw new ConflictException('Ce code n’est pas disponible pour cette étape.');
    }
    await this.issueCode(registration, channel, ip);
    return { sent: true, retryAfterSeconds: CODE_RESEND_MS / 1000 };
  }

  async submitSellerApplication(
    id: string,
    token: string,
    input: unknown,
    files: SellerDocumentUploadFile[],
  ) {
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const registration = await this.requireRegistration(id, token);
    if (
      registration.role !== RolePlateforme.VENDEUR ||
      (registration.etape !== EtapeInscription.VENDEUR &&
        registration.etape !== EtapeInscription.OFFRE) ||
      (emailVerificationRequired() &&
        registration.mode_inscription !== ModeInscription.GOOGLE &&
        !registration.email_verifie_le) ||
      !registration.telephone ||
      (phoneVerificationEnabled() && !registration.telephone_verifie_le)
    ) {
      throw new ConflictException(
        phoneVerificationEnabled()
          ? 'Les deux coordonnées doivent être vérifiées avant de créer votre boutique.'
          : 'L’adresse e-mail et le numéro de téléphone sont obligatoires avant de créer votre boutique.',
      );
    }
    if (files.length > MAX_DOCUMENTS) {
      throw new BadRequestException(
        `Vous pouvez ajouter jusqu’à ${MAX_DOCUMENTS} justificatifs.`,
      );
    }
    const submittedStoreName = optionalString(input.nom_magasin, 160);
    const submittedAddress = optionalString(input.adresse_ligne_1, 255);
    const submittedCity = optionalString(input.adresse_ville, 100);
    const profileStoreName = `${registration.prenom} ${registration.nom}`
      .trim()
      .slice(0, 160);
    const application = {
      nom_magasin:
        submittedStoreName ??
        (profileStoreName || registration.email.split('@')[0]),
      adresse_ligne_1: submittedAddress ?? 'Adresse à compléter',
      adresse_ville: submittedCity ?? 'Ville à compléter',
      adresse_region: optionalString(input.adresse_region, 100),
      adresse_code_postal: optionalString(input.adresse_code_postal, 20),
    };
    const withoutPaidOffer = input.without_offer === 'true';
    const storedFiles = files.map(validateSellerDocument);
    const applicationId = randomUUID();
    const directory = resolve(this.documentDirectory, applicationId);
    if (storedFiles.length > 0) {
      await mkdir(directory, { recursive: true });
    }

    const documentRows = storedFiles.map((file) => ({
      cle_stockage: `${randomBytes(16).toString('hex')}${file.extension}`,
      nom_fichier: safeFileName(file.originalname),
      type_fichier: file.contentType,
      taille_octets: file.buffer.length,
    }));
    try {
      await Promise.all(
        storedFiles.map((file, index) =>
          writeFile(
            resolve(directory, documentRows[index].cle_stockage),
            file.buffer,
            { flag: 'wx' },
          ),
        ),
      );
      const result = await this.prisma.$transaction(async (transaction) => {
        await this.assertNoExistingAccount(
          registration.email,
          registration.telephone,
          transaction,
        );
        const user = await transaction.utilisateur.create({
          data: {
            role: RolePlateforme.VENDEUR,
            prenom: registration.prenom,
            nom: registration.nom,
            email: registration.email,
            telephone: registration.telephone,
            mode_inscription: registration.mode_inscription,
            email_verifie_le: registration.email_verifie_le,
            telephone_verifie_le: registration.telephone_verifie_le,
            clerk_user_id: registration.clerk_user_id,
            offre_vendeur_id: withoutPaidOffer
              ? null
              : registration.offre_vendeur_id,
            offre_vendeur_snapshot:
              !withoutPaidOffer &&
              registration.offre_vendeur_snapshot &&
              isRecord(registration.offre_vendeur_snapshot)
                ? (registration.offre_vendeur_snapshot as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            empreinte_mot_de_passe:
              registration.empreinte_mot_de_passe ??
              (await this.passwordHasher.hash(
                randomBytes(48).toString('base64url'),
              )),
            statut: StatutUtilisateur.ACTIVE,
          },
          select: userSelect,
        });
        await assertCanCreateOwnedStore(transaction, user.id);
        const store = await transaction.magasin.create({
          data: {
            nom: application.nom_magasin,
            slug: createStoreSlug(application.nom_magasin),
            statut: StatutMagasin.ACTIVE,
            email: registration.email,
            telephone: registration.telephone,
            offre_vendeur_id: withoutPaidOffer
              ? null
              : registration.offre_vendeur_id,
            offre_vendeur_snapshot:
              !withoutPaidOffer &&
              registration.offre_vendeur_snapshot &&
              isRecord(registration.offre_vendeur_snapshot)
                ? (registration.offre_vendeur_snapshot as Prisma.InputJsonValue)
                : Prisma.JsonNull,
          },
          select: { id: true },
        });
        if (submittedAddress && submittedCity) {
          await transaction.adresse.create({
            data: {
              magasin_id: store.id,
              type: TypeAdresse.STORE,
              ligne_1: submittedAddress,
              ville: submittedCity,
              region: application.adresse_region,
              code_postal: application.adresse_code_postal,
            },
          });
        }
        await transaction.membreMagasin.create({
          data: {
            magasin_id: store.id,
            utilisateur_id: user.id,
            role: RoleMembre.PROPRIETAIRE,
            statut: StatutAdhesion.ACTIVE,
            rejoint_le: new Date(),
          },
        });
        await transaction.demandeVendeur.create({
          data: {
            utilisateur_id: user.id,
            magasin_id: store.id,
            ...application,
            statut: StatutDemandeVendeur.APPROUVEE,
            documents: { create: documentRows },
          },
        });
        await transaction.inscriptionEnCours.delete({
          where: { id: registration.id },
        });
        return user;
      });
      return {
        result: 'ACTIVE',
        user: result,
        accessToken: this.tokens.issue({ id: result.id, role: result.role }),
      };
    } catch (error) {
      await rm(directory, { recursive: true, force: true });
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Un compte existe déjà pour cette adresse e-mail ou ce numéro.',
        );
      }
      throw error;
    }
  }

  private async completeClientRegistration(
    registration: Prisma.InscriptionEnCoursGetPayload<{
      select: typeof registrationSelect;
    }>,
    verifiedAt: Date | null,
  ) {
    if (
      registration.role !== RolePlateforme.CLIENT ||
      !registration.telephone ||
      (emailVerificationRequired() &&
        registration.mode_inscription !== ModeInscription.GOOGLE &&
        !registration.email_verifie_le) ||
      (phoneVerificationEnabled() && !verifiedAt)
    ) {
      throw new ConflictException('Cette inscription client est incomplète.');
    }
    try {
      const user = await this.prisma.$transaction(async (transaction) => {
        await this.assertNoExistingAccount(
          registration.email,
          registration.telephone,
          transaction,
        );
        const created = await transaction.utilisateur.create({
          data: {
            role: RolePlateforme.CLIENT,
            prenom: registration.prenom,
            nom: registration.nom,
            email: registration.email,
            telephone: registration.telephone,
            mode_inscription: registration.mode_inscription,
            email_verifie_le: registration.email_verifie_le,
            telephone_verifie_le: verifiedAt,
            clerk_user_id: registration.clerk_user_id,
            empreinte_mot_de_passe:
              registration.empreinte_mot_de_passe ??
              (await this.passwordHasher.hash(
                randomBytes(48).toString('base64url'),
              )),
            statut: StatutUtilisateur.ACTIVE,
          },
          select: userSelect,
        });
        await transaction.inscriptionEnCours.delete({
          where: { id: registration.id },
        });
        return created;
      });
      return {
        result: 'ACTIVE',
        user,
        accessToken: this.tokens.issue({ id: user.id, role: user.role }),
      };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Un compte existe déjà pour cette adresse e-mail ou ce numéro.',
        );
      }
      throw error;
    }
  }

  private async requireRegistration(id: string, token: string) {
    if (!token || token.length > 200) {
      throw new UnauthorizedException('Le jeton d’inscription est invalide.');
    }
    const registration = await this.prisma.inscriptionEnCours.findFirst({
      where: { id, jeton_hash: hashToken(token) },
      select: registrationSelect,
    });
    if (!registration) {
      throw new UnauthorizedException('Cette inscription est introuvable.');
    }
    const expiresBefore = registrationDraftExpiryCutoff();
    if (registration.modifie_le.getTime() <= expiresBefore.getTime()) {
      await this.prisma.inscriptionEnCours.deleteMany({
        where: {
          id: registration.id,
          modifie_le: { lte: expiresBefore },
        },
      });
      throw new GoneException(
        'Cette inscription a expiré. Recommencez votre inscription.',
      );
    }
    return registration;
  }

  private async deleteExpiredRegistrations() {
    await this.prisma.inscriptionEnCours.deleteMany({
      where: { modifie_le: { lte: registrationDraftExpiryCutoff() } },
    });
  }

  private publicRegistration(
    registration: Prisma.InscriptionEnCoursGetPayload<{
      select: typeof registrationSelect;
    }>,
  ) {
    return {
      id: registration.id,
      role: registration.role === RolePlateforme.CLIENT ? 'client' : 'vendeur',
      prenom: registration.prenom,
      nom: registration.nom,
      email: registration.email,
      telephone: registration.telephone,
      emailVerifie: Boolean(registration.email_verifie_le),
      telephoneVerifie: Boolean(registration.telephone_verifie_le),
      phoneVerificationRequired: phoneVerificationEnabled(),
      step: registration.etape,
      offerSnapshot: registration.offre_vendeur_snapshot,
    };
  }

  private startedResponse(
    id: string,
    token: string,
    nextStep: 'EMAIL' | 'SMS' | 'DETAILS' | 'VENDEUR',
  ) {
    return {
      registrationId: id,
      registrationToken: token,
      nextStep,
      retryAfterSeconds: CODE_RESEND_MS / 1000,
      phoneVerificationRequired: phoneVerificationEnabled(),
    };
  }

  private async assertNoExistingAccount(
    email: string,
    telephone?: string | null,
    database: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const matches = await database.utilisateur.findFirst({
      where: {
        OR: [
          { email: { equals: email, mode: 'insensitive' } },
          ...(telephone ? [{ telephone }] : []),
        ],
      },
      select: { id: true },
    });
    if (matches) {
      throw new ConflictException(
        'Un compte existe déjà pour cette adresse e-mail ou ce numéro.',
      );
    }
  }

  private async assertPhoneAvailable(telephone: string, registrationId: string) {
    await this.assertNoExistingAccount(
      '',
      telephone,
    );
    const otherRegistration = await this.prisma.inscriptionEnCours.findFirst({
      where: { telephone, id: { not: registrationId } },
      select: { id: true },
    });
    if (otherRegistration) {
      throw new ConflictException(
        'Une inscription est déjà en cours avec ce numéro de téléphone.',
      );
    }
  }

  private async issueCode(
    registration: Prisma.InscriptionEnCoursGetPayload<{
      select: typeof registrationSelect;
    }>,
    channel: CanalCodeVerification,
    ip: string,
    limitsReserved = false,
  ) {
    const target =
      channel === CanalCodeVerification.EMAIL
        ? registration.email
        : registration.telephone;
    if (!target) {
      throw new BadRequestException('Une coordonnée vérifiable est obligatoire.');
    }
    const now = new Date();
    const existing = await this.prisma.codeVerification.findUnique({
      where: {
        inscription_id_canal: {
          inscription_id: registration.id,
          canal: channel,
        },
      },
      select: { envoye_le: true, consomme_le: true },
    });
    if (
      existing?.consomme_le === null &&
      now.getTime() - existing.envoye_le.getTime() < CODE_RESEND_MS
    ) {
      const seconds = Math.ceil(
        (CODE_RESEND_MS - (now.getTime() - existing.envoye_le.getTime())) / 1000,
      );
      throw new HttpException(
        `Vous pourrez demander un nouveau code dans ${seconds} secondes.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!limitsReserved) {
      await this.reserveSendLimits(
        registration.email,
        registration.telephone,
        ip,
        now,
      );
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const codeHash = hashCode(code);
    await this.prisma.codeVerification.upsert({
      where: {
        inscription_id_canal: {
          inscription_id: registration.id,
          canal: channel,
        },
      },
      create: {
        inscription_id: registration.id,
        canal: channel,
        empreinte_code: codeHash,
        expire_le: new Date(now.getTime() + CODE_TTL_MS),
        tentatives: 0,
        envoye_le: now,
      },
      update: {
        empreinte_code: codeHash,
        expire_le: new Date(now.getTime() + CODE_TTL_MS),
        tentatives: 0,
        envoye_le: now,
        consomme_le: null,
      },
    });

    if (channel === CanalCodeVerification.EMAIL) {
      await this.delivery.sendEmailCode(target, code);
    } else {
      await this.delivery.sendSmsCode(target, code);
    }
  }

  private async reserveSendLimits(
    email: string,
    telephone: string | null,
    ip: string,
    now: Date,
  ) {
    const keys = [
      `email:${email}`,
      ...(telephone ? [`phone:${telephone}`] : []),
      `ip:${ip || 'unknown'}`,
    ].map(hashRateLimitKey);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await this.prisma.$transaction(
          async (transaction) => {
            for (const key of keys) {
              const existing =
                await transaction.limiteEnvoiCode.findUnique({
                  where: { cle_hash: key },
                });
              if (!existing) {
                await transaction.limiteEnvoiCode.create({
                  data: {
                    cle_hash: key,
                    fenetre_debut: now,
                    nombre_envois: 1,
                    dernier_envoi_le: now,
                  },
                });
              } else if (
                now.getTime() - existing.fenetre_debut.getTime() >=
                RATE_WINDOW_MS
              ) {
                await transaction.limiteEnvoiCode.update({
                  where: { cle_hash: key },
                  data: {
                    fenetre_debut: now,
                    nombre_envois: 1,
                    dernier_envoi_le: now,
                  },
                });
              } else if (existing.nombre_envois >= MAX_SENDS_PER_WINDOW) {
                throw new HttpException(
                  'Trop de codes ont été envoyés. Réessayez plus tard.',
                  HttpStatus.TOO_MANY_REQUESTS,
                );
              } else {
                await transaction.limiteEnvoiCode.update({
                  where: { cle_hash: key },
                  data: {
                    nombre_envois: { increment: 1 },
                    dernier_envoi_le: now,
                  },
                });
              }
            }
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
        return;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === 'P2034' || error.code === 'P2002') &&
          attempt < 2
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new HttpException(
      'Trop de demandes simultanées. Réessayez dans quelques instants.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private async verifyCode(
    registration: Prisma.InscriptionEnCoursGetPayload<{
      select: typeof registrationSelect;
    }>,
    channel: CanalCodeVerification,
    code: string,
  ) {
    const verification = await this.prisma.codeVerification.findUnique({
      where: {
        inscription_id_canal: {
          inscription_id: registration.id,
          canal: channel,
        },
      },
    });
    if (
      !verification ||
      verification.consomme_le ||
      verification.expire_le.getTime() <= Date.now()
    ) {
      throw new GoneException('Le code est expiré ou a déjà été utilisé.');
    }
    if (verification.tentatives >= MAX_CODE_ATTEMPTS) {
      throw new HttpException(
        'Le nombre maximal de tentatives est atteint. Demandez un nouveau code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const suppliedHash = Buffer.from(hashCode(code), 'hex');
    const expectedHash = Buffer.from(verification.empreinte_code, 'hex');
    if (!timingSafeEqual(suppliedHash, expectedHash)) {
      await this.prisma.codeVerification.updateMany({
        where: {
          id: verification.id,
          consomme_le: null,
          tentatives: { lt: MAX_CODE_ATTEMPTS },
        },
        data: { tentatives: { increment: 1 } },
      });
      throw new UnauthorizedException('Le code saisi est incorrect.');
    }

    const consumed = await this.prisma.codeVerification.updateMany({
      where: {
        id: verification.id,
        consomme_le: null,
        expire_le: { gt: new Date() },
        tentatives: { lt: MAX_CODE_ATTEMPTS },
      },
      data: { consomme_le: new Date() },
    });
    if (!consumed.count) {
      throw new GoneException('Le code est expiré ou a déjà été utilisé.');
    }
  }
}

function registrationRole(value: unknown): RolePlateforme {
  if (value === 'client') return RolePlateforme.CLIENT;
  if (value === 'vendeur') return RolePlateforme.VENDEUR;
  throw new BadRequestException('role doit être client ou vendeur.');
}

function phoneVerificationEnabled() {
  return process.env.PHONE_VERIFICATION_ENABLED === 'true';
}

function emailVerificationRequired() {
  return process.env.EMAIL_VERIFICATION_REQUIRED === 'true';
}

function normalizeEmail(value: unknown) {
  const email = requiredString(value, 'email', 255).toLowerCase();
  const [localPart, ...domainParts] = email.split('@');
  const domain = domainParts.join('@');
  if (
    email.length > 254 ||
    localPart.length > 64 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(localPart) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(
      domain,
    )
  ) {
    throw new BadRequestException('Une adresse e-mail valide est obligatoire.');
  }
  return email;
}

function normalizePhone(value: unknown) {
  const source = requiredString(value, 'telephone', 30);
  const compact = source.replace(/[\s().-]/g, '');
  const phone = /^\d{8}$/.test(compact)
    ? `+216${compact}`
    : /^00216\d{8}$/.test(compact)
      ? `+${compact.slice(2)}`
      : /^216\d{8}$/.test(compact)
        ? `+${compact}`
        : compact;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new BadRequestException(
      'Saisissez un numéro de téléphone valide au format international.',
    );
  }
  return phone;
}

function requiredCode(input: unknown) {
  if (!isRecord(input) || typeof input.code !== 'string' || !/^\d{6}$/.test(input.code)) {
    throw new BadRequestException('Saisissez le code à 6 chiffres reçu.');
  }
  return input.code;
}

function requiredString(
  value: unknown,
  field: string,
  maximumLength: number,
): string {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > maximumLength
  ) {
    throw new BadRequestException(
      `${field} doit être une chaîne non vide de ${maximumLength} caractères maximum.`,
    );
  }
  return value.trim();
}

function optionalString(value: unknown, maximumLength: number) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > maximumLength) {
    throw new BadRequestException(
      `La valeur doit contenir au maximum ${maximumLength} caractères.`,
    );
  }
  return value.trim() || null;
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function hashCode(code: string) {
  const secret = process.env.VERIFICATION_CODE_SECRET;
  if (!secret) {
    throw new ServiceUnavailableException(
      'Le service de vérification est indisponible.',
    );
  }
  return createHmac('sha256', secret).update(code).digest('hex');
}

function validateSellerDocument(file: SellerDocumentUploadFile) {
  const buffer = file.buffer;
  if (!buffer.length || buffer.length > MAX_DOCUMENT_BYTES) {
    throw new BadRequestException('Chaque justificatif doit peser au maximum 10 Mo.');
  }
  if (file.mimetype === 'application/pdf' && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { ...file, extension: '.pdf', contentType: 'application/pdf' };
  }
  if (file.mimetype === 'image/jpeg' && buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ...file, extension: '.jpg', contentType: 'image/jpeg' };
  }
  if (file.mimetype === 'image/png' && buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ...file, extension: '.png', contentType: 'image/png' };
  }
  throw new BadRequestException('Seuls les justificatifs PDF, JPG ou PNG valides sont acceptés.');
}

function safeFileName(name: string) {
  const cleaned = basename(name).replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 255);
  return cleaned || 'justificatif';
}

function hashRateLimitKey(key: string) {
  const secret = process.env.VERIFICATION_CODE_SECRET;
  if (!secret) {
    throw new ServiceUnavailableException(
      'Le service de vérification est indisponible.',
    );
  }

  return createHmac('sha256', secret).update(key).digest('hex');
}

function assertVerificationSecretConfigured() {
  if (!process.env.VERIFICATION_CODE_SECRET) {
    throw new ServiceUnavailableException(
      'Le service de vérification est indisponible.',
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}
