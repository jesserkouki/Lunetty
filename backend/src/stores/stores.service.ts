import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  RoleMembre,
  StatutAdhesion,
  StatutMagasin,
  StatutUtilisateur,
  TypeAdresse,
} from '@prisma/client';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { extname, resolve } from 'node:path';
import { PasswordHasher } from '../auth/password-hasher.service';
import { ClerkIdentityService } from '../auth/clerk-identity.service';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationDto, paginated } from '../common/dto/pagination.dto';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import {
  isCollaboratorPermissionCode,
  isStorePermissionCode,
  isStorePermissionPreset,
  canAssignStoreRole,
  resolveStorePermissions,
} from '../common/guards/store-permissions';
import { CreateStoreDto } from './dto/create-store.dto';
import { CreateStoreMemberDto } from './dto/create-store-member.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { UpdateStoreMemberDto } from './dto/update-store-member.dto';
import { RneVerificationService } from './rne-verification.service';
import { createStoreSlug } from './store-slug';
import { assertCanCreateOwnedStore } from './store-owner-create.guard';

const publicStoreSelect = {
  id: true,
  nom: true,
  slug: true,
  description: true,
  url_logo: true,
  url_image_couverture: true,
  email: true,
  telephone: true,
  url_site_web: true,
  fuseau_horaire: true,
  devise: true,
  options_verres: true,
  adresses: {
    where: { type: TypeAdresse.STORE },
    take: 1,
    select: {
      ligne_1: true,
      ville: true,
      region: true,
      code_postal: true,
    },
  },
} satisfies Prisma.MagasinSelect;

const managedStoreSelect = {
  ...publicStoreSelect,
  code_enregistrement: true,
} satisfies Prisma.MagasinSelect;

export interface StoreImageFile {
  buffer: Buffer;
  mimetype: string;
}

function hasValidImageSignature(file: StoreImageFile) {
  const { buffer, mimetype } = file;
  switch (mimetype) {
    case 'image/png':
      return buffer.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
    case 'image/jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP'
      );
    case 'image/avif': {
      const brand = buffer.toString('ascii', 8, 12);
      return (
        buffer.length >= 12 &&
        buffer.toString('ascii', 4, 8) === 'ftyp' &&
        (brand === 'avif' || brand === 'avis')
      );
    }
    default:
      return false;
  }
}

@Injectable()
export class StoresService {
  private readonly logger = new Logger(StoresService.name);
  private readonly brandingDirectory = resolve(
    process.cwd(),
    'uploads',
    'store-branding',
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
    private readonly passwordHasher: PasswordHasher,
    private readonly rneVerification: RneVerificationService =
      new RneVerificationService(),
    @Optional() private readonly clerkIdentity?: ClerkIdentityService,
  ) {}

  async list(pagination: PaginationDto) {
    const where: Prisma.MagasinWhereInput = {
      statut: StatutMagasin.ACTIVE,
      supprime_le: null,
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.magasin.findMany({
        where,
        select: publicStoreSelect,
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.magasin.count({ where }),
    ]);
    return paginated(data, total, pagination.page, pagination.limit);
  }

  async owned(userId: string) {
    const memberships = await this.prisma.membreMagasin.findMany({
      where: {
        utilisateur_id: userId,
        role: RoleMembre.PROPRIETAIRE,
      },
      select: {
        id: true,
        magasin: {
          select: {
            id: true,
            nom: true,
            slug: true,
            statut: true,
            supprime_le: true,
          },
        },
      },
      orderBy: { cree_le: 'asc' },
    });

    return {
      stores: memberships.map(({ id, magasin }) => ({
        membershipId: id,
        storeId: magasin.id,
        store: {
          id: magasin.id,
          nom: magasin.nom,
          slug: magasin.slug,
        },
        status: magasin.statut,
        deletedAt: magasin.supprime_le,
      })),
    };
  }

  async create(userId: string, input: CreateStoreDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await assertCanCreateOwnedStore(tx, userId);
        const platformControls = await tx.parametresPlateforme.findUnique({
          where: { id: 'global' },
          select: { inscriptions_magasins: true },
        });
        if (platformControls && !platformControls.inscriptions_magasins) {
          throw new ForbiddenException(
            'Les nouvelles inscriptions de boutiques sont temporairement désactivées.',
          );
        }
        const ownerOffer = await tx.utilisateur.findUnique({
          where: { id: userId },
          select: {
            offre_vendeur_id: true,
            offre_vendeur_snapshot: true,
          },
        });
        const store = await tx.magasin.create({
          data: {
            nom: input.nom,
            slug: input.slug ?? createStoreSlug(input.nom),
            statut: StatutMagasin.ACTIVE,
            code_enregistrement: input.code_enregistrement,
            description: input.description,
            email: input.email,
            telephone: input.telephone,
            url_site_web: input.url_site_web,
            url_logo: input.url_logo,
            url_image_couverture: input.url_image_couverture,
            fuseau_horaire: input.fuseau_horaire,
            devise: input.devise,
            offre_vendeur_id: ownerOffer?.offre_vendeur_id ?? null,
            offre_vendeur_snapshot:
              ownerOffer?.offre_vendeur_snapshot !== null &&
              ownerOffer?.offre_vendeur_snapshot !== undefined
                ? (ownerOffer.offre_vendeur_snapshot as Prisma.InputJsonValue)
                : Prisma.JsonNull,
          },
          select: managedStoreSelect,
        });
        await tx.adresse.create({
          data: {
            magasin_id: store.id,
            type: TypeAdresse.STORE,
            ligne_1: input.adresse_ligne_1,
            ville: input.adresse_ville,
            region: input.adresse_region,
            code_postal: input.adresse_code_postal,
          },
        });
        await tx.membreMagasin.create({
          data: {
            magasin_id: store.id,
            utilisateur_id: userId,
            role: RoleMembre.PROPRIETAIRE,
            statut: StatutAdhesion.ACTIVE,
            rejoint_le: new Date(),
          },
        });
        await this.audit.record(tx, {
          storeId: store.id,
          actorId: userId,
          action: 'store.created',
          entityType: 'store',
          entityId: store.id,
          description: 'Boutique créée',
          after: {
            name: store.nom,
            slug: store.slug,
            status: StatutMagasin.ACTIVE,
          },
        });
        return tx.magasin.findUniqueOrThrow({
          where: { id: store.id },
          select: managedStoreSelect,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const target = error.meta?.target;
        if (
          Array.isArray(target) &&
          target.some((field) => String(field).includes('registration_code'))
        ) {
          throw new ConflictException('Ce code RNE est déjà associé à une boutique.');
        }
        throw new ConflictException(
          'Le code RNE ou l’adresse de boutique est déjà associé à une boutique.',
        );
      }
      throw error;
    }
  }

  verifyRegistrationCode(code: string) {
    return this.rneVerification.verifyRegistrationCode(code);
  }

  async find(storeId: string) {
    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        supprime_le: null,
        statut: StatutMagasin.ACTIVE,
      },
      select: publicStoreSelect,
    });
    if (!store) {
      throw new NotFoundException('Boutique introuvable.');
    }
    return store;
  }

  async findForMember(userId: string, storeId: string) {
    await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'shop.view',
    );
    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        supprime_le: null,
        statut: { not: StatutMagasin.FERME },
      },
      select: managedStoreSelect,
    });
    if (!store) {
      throw new NotFoundException('Boutique introuvable.');
    }
    return store;
  }

  async update(userId: string, storeId: string, input: UpdateStoreDto) {
    const membership = await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'shop.update',
    );
    if (membership.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException(
        'Seuls les propriétaires peuvent modifier les paramètres de la boutique.',
      );
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.magasin.findFirst({
          where: {
            id: storeId,
            supprime_le: null,
            statut: { not: StatutMagasin.FERME },
          },
          select: publicStoreSelect,
        });
        if (!before) throw new NotFoundException('Boutique introuvable.');
        const {
          adresse_ligne_1,
          adresse_ville,
          adresse_region,
          adresse_code_postal,
          options_verres,
          ...storeInput
        } = input;
        const storeUpdate: Prisma.MagasinUpdateInput = {
          ...storeInput,
          ...(options_verres !== undefined
            ? {
                options_verres: options_verres.map(
                  (option): Prisma.InputJsonObject => ({
                    id: option.id,
                    ...(option.label !== undefined
                      ? { label: option.label }
                      : {}),
                    ...(option.category !== undefined
                      ? { category: option.category }
                      : {}),
                    enabled: option.enabled,
                    supplement: option.supplement,
                  }),
                ),
              }
            : {}),
        };
        await tx.magasin.update({
          where: { id: storeId },
          data: storeUpdate,
          select: { id: true },
        });
        if (
          adresse_ligne_1 !== undefined ||
          adresse_ville !== undefined ||
          adresse_region !== undefined ||
          adresse_code_postal !== undefined
        ) {
          const address = await tx.adresse.findFirst({
            where: { magasin_id: storeId, type: TypeAdresse.STORE },
            select: { id: true },
          });
          const addressInput = {
            ...(adresse_ligne_1 !== undefined ? { ligne_1: adresse_ligne_1 } : {}),
            ...(adresse_ville !== undefined ? { ville: adresse_ville } : {}),
            ...(adresse_region !== undefined ? { region: adresse_region } : {}),
            ...(adresse_code_postal !== undefined
              ? { code_postal: adresse_code_postal }
              : {}),
          };
          if (address) {
            await tx.adresse.update({
              where: { id: address.id },
              data: addressInput,
            });
          } else if (adresse_ligne_1 && adresse_ville) {
            await tx.adresse.create({
              data: {
                magasin_id: storeId,
                type: TypeAdresse.STORE,
                ligne_1: adresse_ligne_1,
                ville: adresse_ville,
                region: adresse_region,
                code_postal: adresse_code_postal,
              },
            });
          } else {
            throw new BadRequestException(
              'La rue et la ville sont obligatoires pour créer une adresse de boutique.',
            );
          }
        }
        const updated = await tx.magasin.findUniqueOrThrow({
          where: { id: storeId },
          select: publicStoreSelect,
        });
        const changedFields = Object.keys(input).filter(
          (field) =>
            before[field as keyof typeof before] !==
            updated[field as keyof typeof updated],
        );
        if (
          JSON.stringify(before.adresses) !== JSON.stringify(updated.adresses) &&
          !changedFields.includes('adresses')
        ) {
          changedFields.push('adresses');
        }
        if (changedFields.length > 0) {
          await this.audit.record(tx, {
            storeId,
            actorId: userId,
            action: 'store.profile_updated',
            entityType: 'store',
            entityId: storeId,
            description: 'Informations de la boutique mises à jour',
            before: Object.fromEntries(
              changedFields.map((field) => [
                field,
                before[field as keyof typeof before],
              ]),
            ) as Prisma.InputJsonValue,
            after: Object.fromEntries(
              changedFields.map((field) => [
                field,
                updated[field as keyof typeof updated],
              ]),
            ) as Prisma.InputJsonValue,
          });
        }
        return updated;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Boutique introuvable.');
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Cet identifiant d’URL de boutique est déjà utilisé.');
      }
      throw error;
    }
  }

  async uploadBrandingImage(
    userId: string,
    storeId: string,
    imageType: string,
    file: StoreImageFile,
  ) {
    const membership = await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'shop.update',
    );
    if (membership.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException(
        'Seul le propriétaire peut modifier les images de la boutique.',
      );
    }
    if (imageType !== 'logo' && imageType !== 'cover') {
      throw new BadRequestException('Le type d’image doit être logo ou cover.');
    }

    const extensions: Record<string, string> = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'image/avif': '.avif',
    };
    const extension = extensions[file.mimetype];
    if (!extension) {
      throw new BadRequestException('Type d’image non pris en charge.');
    }
    if (!file.buffer.length || !hasValidImageSignature(file)) {
      throw new BadRequestException('Le contenu de l’image ne correspond pas au type de fichier.');
    }

    const filename = `${randomUUID().replace(/-/g, '')}${extension}`;
    const storeDirectory = resolve(this.brandingDirectory, storeId);
    await mkdir(storeDirectory, { recursive: true });
    await writeFile(resolve(storeDirectory, filename), file.buffer, {
      flag: 'wx',
    });

    return { url: `/api/v1/stores/${storeId}/branding/${filename}` };
  }

  getBrandingImage(storeId: string, filename: string) {
    if (!/^[a-f0-9]{32}\.(?:png|jpe?g|webp|avif)$/i.test(filename)) {
      throw new NotFoundException('Image de la boutique introuvable.');
    }
    const filePath = resolve(this.brandingDirectory, storeId, filename);
    if (!existsSync(filePath)) {
      throw new NotFoundException('Image de la boutique introuvable.');
    }
    const contentTypes: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
    };
    return {
      stream: createReadStream(filePath),
      contentType: contentTypes[extname(filename).toLowerCase()],
    };
  }

  async archive(userId: string, storeId: string) {
    await this.storeAuthorization.requireMembership(userId, storeId, [
      RoleMembre.PROPRIETAIRE,
    ]);
    try {
      await this.prisma.$transaction(async (tx) => {
        const store = await tx.magasin.findFirst({
          where: {
            id: storeId,
            supprime_le: null,
            statut: { not: StatutMagasin.FERME },
          },
          select: { id: true, statut: true },
        });
        if (!store) throw new NotFoundException('Boutique introuvable.');
        await tx.magasin.update({
          where: { id: storeId },
          data: { statut: StatutMagasin.FERME },
        });
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'store.archived',
          entityType: 'store',
          entityId: storeId,
          description: 'Boutique archivée',
          before: { status: store.statut },
          after: { status: StatutMagasin.FERME },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Boutique introuvable.');
      }
      throw error;
    }
    return { success: true };
  }

  async reactivate(userId: string, storeId: string) {
    return this.prisma.$transaction(async (tx) => {
      const membership = await tx.membreMagasin.findFirst({
        where: {
          utilisateur_id: userId,
          magasin_id: storeId,
          role: RoleMembre.PROPRIETAIRE,
        },
        select: {
          id: true,
          statut: true,
          magasin: {
            select: {
              id: true,
              nom: true,
              statut: true,
              supprime_le: true,
            },
          },
        },
      });
      if (!membership) {
        throw new ForbiddenException(
          'Seul le propriétaire peut réactiver cette boutique.',
        );
      }

      const { magasin } = membership;
      if (magasin.statut === StatutMagasin.SUSPENDU) {
        throw new ForbiddenException(
          'Cette boutique a été suspendue par un administrateur.',
        );
      }
      if (magasin.statut !== StatutMagasin.FERME) {
        throw new ConflictException('Cette boutique n’est pas fermée.');
      }

      const closure = await tx.journalAudit.findFirst({
        where: {
          magasin_id: storeId,
          type_entite: 'store',
          entite_id: storeId,
          action: { in: ['store.archived', 'store.status_changed'] },
        },
        orderBy: { cree_le: 'desc' },
        select: { action: true, acteur_id: true },
      });
      if (closure?.action !== 'store.archived' || closure.acteur_id !== userId) {
        throw new ForbiddenException(
          'Seul le propriétaire ayant fermé cette boutique peut la réactiver.',
        );
      }

      const updatedStore = await tx.magasin.update({
        where: { id: storeId },
        data: {
          statut: StatutMagasin.ACTIVE,
          supprime_le: null,
        },
        select: {
          id: true,
          nom: true,
          slug: true,
          statut: true,
        },
      });
      if (membership.statut !== StatutAdhesion.ACTIVE) {
        await tx.membreMagasin.update({
          where: { id: membership.id },
          data: { statut: StatutAdhesion.ACTIVE },
        });
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'store.reactivated',
        entityType: 'store',
        entityId: storeId,
        description: 'Boutique réactivée',
        before: {
          status: magasin.statut,
          deletedAt: magasin.supprime_le,
        },
        after: { status: StatutMagasin.ACTIVE, deletedAt: null },
      });
      return updatedStore;
    });
  }

  async listMembers(
    userId: string,
    storeId: string,
    pagination: PaginationDto,
  ) {
    const membership = await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'employees.view',
    );
    if (membership.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException(
        'Seul le propriétaire peut gérer les collaborateurs.',
      );
    }
    const where = { magasin_id: storeId };
    const employeeWhere = {
      magasin_id: storeId,
      role: { not: RoleMembre.PROPRIETAIRE },
      statut: { not: StatutAdhesion.RETIRE },
    };
    const [data, total, employeeCount, storePlan] = await this.prisma.$transaction([
      this.prisma.membreMagasin.findMany({
        where,
        select: {
          id: true,
          role: true,
          statut: true,
          permission_preset: true,
          permissions_modifie_le: true,
          permissions_modifie_par: true,
          invite_le: true,
          rejoint_le: true,
          utilisateur: {
            select: {
              id: true,
              prenom: true,
              nom: true,
              email: true,
              nom_utilisateur: true,
              url_image_profil: true,
            },
          },
        },
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.membreMagasin.count({ where }),
      this.prisma.membreMagasin.count({ where: employeeWhere }),
      this.prisma.magasin.findUnique({
        where: { id: storeId },
        select: {
          plateforme_abonnement: {
            select: { plan: { select: { max_employes: true } } },
          },
        },
      }),
    ]);
    return {
      ...paginated(data, total, pagination.page, pagination.limit),
      employeeQuota: {
        current: employeeCount,
        limit: storePlan?.plateforme_abonnement?.plan.max_employes ?? null,
      },
    };
  }

  async createEmployee(
    actorId: string,
    storeId: string,
    input: CreateStoreMemberDto,
  ) {
    const membership = await this.storeAuthorization.requirePermission(
      actorId,
      storeId,
      'employees.create',
    );
    if (membership.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException(
        'Seul le propriétaire peut créer des collaborateurs.',
      );
    }
    const actor = membership;
    if (!canAssignStoreRole(actor.role, input.role)) {
      throw new ForbiddenException(
        'Vous ne pouvez pas attribuer un rôle égal ou supérieur au vôtre.',
      );
    }
    const preset = input.preset ?? 'read_only';
    if (!isStorePermissionPreset(preset)) {
      throw new BadRequestException('Modèle d’autorisations inconnu.');
    }
    const overrides = input.overrides ?? [];
    const seenPermissions = new Set<string>();
    for (const override of overrides) {
      if (!isStorePermissionCode(override.code)) {
        throw new BadRequestException(`Autorisation inconnue : ${override.code}`);
      }
      if (!isCollaboratorPermissionCode(override.code)) {
        throw new BadRequestException(
          `Cette autorisation ne peut pas être attribuée à un collaborateur : ${override.code}`,
        );
      }
      if (seenPermissions.has(override.code)) {
        throw new BadRequestException(
          `Remplacement d’autorisation en double : ${override.code}`,
        );
      }
      seenPermissions.add(override.code);
    }
    const effectivePermissions = resolveStorePermissions(
      input.role,
      preset,
      overrides,
    );
    const actorPermissions = this.storeAuthorization.effectivePermissions(actor);
    const unauthorizedPermissions = [
      ...new Set([
        ...effectivePermissions,
        ...overrides.map(({ code }) => code),
      ]),
    ].filter((code) => !actorPermissions.has(code));
    if (unauthorizedPermissions.length) {
      throw new ForbiddenException(
        'Vous ne pouvez attribuer que les autorisations que vous possédez.',
      );
    }
    const prenom = input.prenom.trim();
    const nom = input.nom.trim();
    const temporaryPassword = input.temporaryPassword;
    if (!prenom || !nom) {
      throw new BadRequestException('Le nom de l’employé est obligatoire.');
    }
    if (temporaryPassword.length < 12 || !temporaryPassword.trim()) {
      throw new BadRequestException(
        'Le mot de passe temporaire doit comporter au moins 12 caractères.',
      );
    }
    const passwordHash = await this.passwordHasher.hash(
      temporaryPassword,
    );
    if (!this.clerkIdentity) {
      throw new InternalServerErrorException(
        'Le service de création des comptes de connexion est indisponible.',
      );
    }
    const email = input.email.trim().toLowerCase();
    const existingUser = await this.prisma.utilisateur.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException('Cette adresse a déjà un compte.');
    }
    const { clerkUserId } = await this.clerkIdentity.createEmployeeIdentity({
      email,
      password: temporaryPassword,
      firstName: prenom,
      lastName: nom,
    });
    const now = new Date();
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT "id" FROM "magasins"
          WHERE "id" = ${storeId}::uuid
          FOR UPDATE
        `;
        const storePlan = await tx.magasin.findUnique({
          where: { id: storeId },
          select: {
            plateforme_abonnement: {
              select: { plan: { select: { max_employes: true } } },
            },
          },
        });
        const employeeCount = await tx.membreMagasin.count({
          where: {
            magasin_id: storeId,
            role: { not: RoleMembre.PROPRIETAIRE },
            statut: { not: StatutAdhesion.RETIRE },
          },
        });
        const employeeLimit =
          storePlan?.plateforme_abonnement?.plan.max_employes ?? null;
        if (employeeLimit !== null && employeeCount >= employeeLimit) {
          const employeeLabel = employeeLimit === 1 ? 'employé' : 'employés';
          throw new ConflictException(
            `La limite de ${employeeLimit} ${employeeLabel} de votre offre est atteinte.`,
          );
        }
        const user = await tx.utilisateur.create({
          data: {
            prenom,
            nom,
            email,
            clerk_user_id: clerkUserId,
            empreinte_mot_de_passe: passwordHash,
            doit_changer_mot_de_passe: true,
            statut: StatutUtilisateur.ACTIVE,
          },
          select: { id: true, prenom: true, nom: true, email: true },
        });
        const member = await tx.membreMagasin.create({
          data: {
            magasin_id: storeId,
            utilisateur_id: user.id,
            role: input.role,
            statut: StatutAdhesion.ACTIVE,
            rejoint_le: now,
            permission_preset: preset,
            permissions_modifie_le: now,
            permissions_modifie_par: actorId,
          },
          select: {
            id: true,
            role: true,
            statut: true,
            rejoint_le: true,
            utilisateur: {
              select: { id: true, prenom: true, nom: true, email: true },
            },
          },
        });
        if (overrides.length) {
          await tx.permissionMembreMagasin.createMany({
            data: overrides.map(({ code, allowed }) => ({
              membre_magasin_id: member.id,
              code,
              autorise: allowed,
              modifie_par: actorId,
              cree_le: now,
              modifie_le: now,
            })),
          });
        }
        await this.audit.record(tx, {
          storeId,
          actorId,
          action: 'employee.created',
          entityType: 'store_membership',
          entityId: member.id,
          description: 'Compte employé créé pour la boutique',
          after: {
            role: member.role,
            status: member.statut,
            userId: user.id,
            email: user.email,
            permissionPreset: preset,
            permissionOverrides: overrides.map(({ code, allowed }) => ({
              code,
              allowed,
            })),
            effectivePermissions: [...effectivePermissions],
          },
        });
        return member;
      });
    } catch (error) {
      let cleanupFailed = false;
      try {
        await this.clerkIdentity.deleteIdentity(clerkUserId);
      } catch {
        cleanupFailed = true;
        this.logger.error(
          `Impossible de supprimer le compte Clerk compensatoire ${clerkUserId}.`,
        );
      }
      if (cleanupFailed) {
        throw new InternalServerErrorException(
          'La création n’a pas pu être finalisée. Contactez le support avant de réessayer.',
        );
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Un compte existe déjà pour cette adresse e-mail.');
      }
      throw error;
    }
  }

  async updateMember(
    actorId: string,
    storeId: string,
    memberId: string,
    input: UpdateStoreMemberDto,
  ) {
    const member = await this.prisma.membreMagasin.findFirst({
      where: { id: memberId, magasin_id: storeId },
      select: { id: true, utilisateur_id: true, role: true, statut: true },
    });
    if (!member) {
      throw new NotFoundException('Adhésion à la boutique introuvable.');
    }

    const isSelfAcceptingInvite =
      member.utilisateur_id === actorId &&
      member.statut === StatutAdhesion.INVITE &&
      input.statut === StatutAdhesion.ACTIVE &&
      input.role === undefined;
    if (member.utilisateur_id === actorId && !isSelfAcceptingInvite) {
      throw new ForbiddenException(
        'Vous ne pouvez pas modifier votre propre adhésion à la boutique.',
      );
    }
    const actor = isSelfAcceptingInvite
      ? null
      : await this.storeAuthorization.requireActiveMembership(actorId, storeId);
    if (!isSelfAcceptingInvite) {
      if (actor?.role !== RoleMembre.PROPRIETAIRE) {
        throw new ForbiddenException(
          'Seul le propriétaire peut gérer les adhésions des collaborateurs.',
        );
      }
      if (
        actor?.role !== RoleMembre.PROPRIETAIRE &&
        member.role === RoleMembre.GERANT
      ) {
        throw new ForbiddenException(
          'Seul le propriétaire de la boutique peut modifier l’adhésion d’un gérant.',
        );
      }
      if (member.role === RoleMembre.PROPRIETAIRE) {
        throw new ForbiddenException('L’adhésion du propriétaire ne peut pas être modifiée ici.');
      }
      if (input.role === RoleMembre.PROPRIETAIRE) {
        throw new ForbiddenException(
          'Utilisez une opération explicite de transfert de propriété.',
        );
      }
      if (
        input.role === RoleMembre.GERANT &&
        actor?.role !== RoleMembre.PROPRIETAIRE
      ) {
        throw new ForbiddenException(
          'Seul le propriétaire de la boutique peut attribuer le rôle de gérant.',
        );
      }
    }

    const data: Prisma.MembreMagasinUpdateInput = {};
    if (input.role !== undefined) data.role = input.role;
    if (input.statut !== undefined) {
      data.statut = input.statut;
      if (input.statut === StatutAdhesion.ACTIVE) data.rejoint_le = new Date();
    }
    if (Object.keys(data).length === 0) {
      throw new ConflictException('Au moins un champ de l’adhésion doit être renseigné.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.membreMagasin.update({
        where: { id: memberId },
        data,
        select: {
          id: true,
          role: true,
          statut: true,
          invite_le: true,
          rejoint_le: true,
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId,
        action: input.role
          ? 'employee.role_changed'
          : 'employee.status_changed',
        entityType: 'store_membership',
        entityId: memberId,
        description: 'Adhésion de l’employé à la boutique modifiée',
        before: { role: member.role, status: member.statut },
        after: { role: updated.role, status: updated.statut },
      });
      return updated;
    });
  }

  async resetMemberAccess(
    actorId: string,
    storeId: string,
    memberId: string,
  ) {
    const actor =
      await this.storeAuthorization.requireActiveMembership(actorId, storeId);
    if (actor.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException(
        'Seul le propriétaire peut réinitialiser l’accès d’un collaborateur.',
      );
    }
    const member = await this.prisma.membreMagasin.findFirst({
      where: {
        id: memberId,
        magasin_id: storeId,
        role: { not: RoleMembre.PROPRIETAIRE },
        statut: { not: StatutAdhesion.RETIRE },
      },
      select: {
        id: true,
        utilisateur: {
          select: {
            id: true,
            clerk_user_id: true,
            statut: true,
            doit_changer_mot_de_passe: true,
          },
        },
      },
    });
    if (!member) {
      throw new NotFoundException('Collaborateur introuvable dans cette boutique.');
    }
    if (member.utilisateur.statut !== StatutUtilisateur.ACTIVE) {
      throw new ForbiddenException(
        'Le compte utilisateur est désactivé et ne peut pas être réinitialisé ici.',
      );
    }
    const temporaryPassword = randomBytes(32).toString('base64url');
    const passwordHash = await this.passwordHasher.hash(temporaryPassword);
    if (member.utilisateur.clerk_user_id) {
      if (!this.clerkIdentity) {
        throw new InternalServerErrorException(
          'Le service de réinitialisation des comptes de connexion est indisponible.',
        );
      }
      await this.clerkIdentity.resetEmployeePassword(
        member.utilisateur.clerk_user_id,
        temporaryPassword,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.utilisateur.update({
        where: { id: member.utilisateur.id },
        data: {
          empreinte_mot_de_passe: passwordHash,
          doit_changer_mot_de_passe: true,
        },
      });
      await this.audit.record(tx, {
        storeId,
        actorId,
        action: 'employee.access_reset',
        entityType: 'store_membership',
        entityId: member.id,
        description: 'Accès du collaborateur réinitialisé',
        before: {
          mustChangePassword: member.utilisateur.doit_changer_mot_de_passe,
        },
        after: { mustChangePassword: true },
      });
      return {
        memberId: member.id,
        temporaryPassword,
      };
    });
  }

  async removeMember(actorId: string, storeId: string, memberId: string) {
    const actorMembership =
      await this.storeAuthorization.requireActiveMembership(actorId, storeId);
    const member = await this.prisma.membreMagasin.findFirst({
      where: { id: memberId, magasin_id: storeId },
      select: { id: true, utilisateur_id: true, role: true },
    });
    if (!member) {
      throw new NotFoundException('Adhésion à la boutique introuvable.');
    }
    if (
      member.utilisateur_id !== actorId &&
      actorMembership.role !== RoleMembre.PROPRIETAIRE
    ) {
      throw new ForbiddenException(
        'Seul le propriétaire peut retirer un collaborateur.',
      );
    }
    if (
      member.utilisateur_id !== actorId &&
      member.role === RoleMembre.GERANT &&
      actorMembership.role !== RoleMembre.PROPRIETAIRE
    ) {
      throw new ForbiddenException('Seul le propriétaire de la boutique peut retirer un gérant.');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "magasins" WHERE "id" = ${storeId}::uuid FOR UPDATE`;
      const currentMember = await tx.membreMagasin.findFirst({
        where: { id: memberId, magasin_id: storeId },
        select: { id: true, utilisateur_id: true, role: true, statut: true },
      });
      if (!currentMember)
        throw new NotFoundException('Adhésion à la boutique introuvable.');
      if (
        currentMember.role === RoleMembre.PROPRIETAIRE &&
        currentMember.statut === StatutAdhesion.ACTIVE
      ) {
        const ownerCount = await tx.membreMagasin.count({
          where: {
            magasin_id: storeId,
            role: RoleMembre.PROPRIETAIRE,
            statut: StatutAdhesion.ACTIVE,
          },
        });
        if (ownerCount <= 1) {
          throw new ConflictException('La boutique doit conserver un propriétaire actif.');
        }
      }
      await tx.membreMagasin.delete({ where: { id: memberId } });
      await this.audit.record(tx, {
        storeId,
        actorId,
        action: 'employee.removed',
        entityType: 'store_membership',
        entityId: memberId,
        description: 'Employé retiré de la boutique',
        before: {
          userId: currentMember.utilisateur_id,
          role: currentMember.role,
        },
      });
      return { success: true };
    });
  }
}
