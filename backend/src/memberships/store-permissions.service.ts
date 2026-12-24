import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { RoleMembre, StatutAdhesion, StatutMagasin } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import {
  STORE_PERMISSION_CATALOG,
  STORE_PERMISSION_PRESETS,
  isCollaboratorPermissionCode,
  isStorePermissionCode,
  isStorePermissionPreset,
  canAssignStoreRole,
  resolveStorePermissions,
} from '../common/guards/store-permissions';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateMemberPermissionsDto } from './dto/update-member-permissions.dto';

@Injectable()
export class StorePermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: StoreAuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async catalog(userId: string, storeId: string) {
    const membership = await this.authorization.requireActiveMembership(
      userId,
      storeId,
    );
    const assignablePermissions =
      this.authorization.effectivePermissions(membership);
    return {
      permissions: STORE_PERMISSION_CATALOG.filter(
        ({ code }) =>
          isCollaboratorPermissionCode(code) &&
          assignablePermissions.has(code),
      ),
      presets: Object.entries(STORE_PERMISSION_PRESETS)
        .filter(
          ([code, permissions]) =>
            code === 'custom' ||
            permissions.every(
              (permission) =>
                isCollaboratorPermissionCode(permission) &&
                assignablePermissions.has(permission),
            ),
        )
        .map(([code, permissions]) => ({ code, permissions })),
      assignableRoles: [
        RoleMembre.GERANT,
        RoleMembre.OPTICIEN,
        RoleMembre.EMPLOYE,
      ].filter((role) => canAssignStoreRole(membership.role, role)),
    };
  }

  async employeeMe(userId: string) {
    const memberships = await this.prisma.membreMagasin.findMany({
      where: {
        utilisateur_id: userId,
        statut: StatutAdhesion.ACTIVE,
        magasin: {
          is: { statut: { not: StatutMagasin.FERME }, supprime_le: null },
        },
      },
      select: {
        id: true,
        magasin_id: true,
        role: true,
        permission_preset: true,
        permissions_modifie_le: true,
        assistant_ia_active: true,
        magasin: {
          select: {
            id: true,
            nom: true,
            slug: true,
            devise: true,
            offre_vendeur_snapshot: true,
          },
        },
        permissions: { select: { code: true, autorise: true } },
      },
      orderBy: { cree_le: 'asc' },
    });

    return {
      stores: memberships.map((membership) => {
        const effective = resolveStorePermissions(
          membership.role,
          membership.permission_preset,
          membership.permissions.map(({ code, autorise }) => ({
            code,
            allowed: autorise,
          })),
        );
        return {
          membershipId: membership.id,
          storeId: membership.magasin_id,
          store: {
            id: membership.magasin.id,
            nom: membership.magasin.nom,
            slug: membership.magasin.slug,
            devise: membership.magasin.devise,
          },
          features: storeFeatureFlags(
            membership.magasin.offre_vendeur_snapshot,
          ),
          assistantEnabled:
            membership.role === RoleMembre.PROPRIETAIRE ||
            membership.assistant_ia_active,
          role: membership.role,
          preset: membership.permission_preset,
          permissions: [...effective],
          permissionsUpdatedAt: membership.permissions_modifie_le,
        };
      }),
    };
  }

  async memberPermissions(actorId: string, storeId: string, memberId: string) {
    const actor = await this.assertPermissionManager(actorId, storeId);
    const member = await this.prisma.membreMagasin.findFirst({
      where: { id: memberId, magasin_id: storeId },
      select: {
        id: true,
        role: true,
        permission_preset: true,
        assistant_ia_active: true,
        permissions_modifie_le: true,
        permissions_modifie_par: true,
        utilisateur: {
          select: { id: true, prenom: true, nom: true, nom_utilisateur: true },
        },
        permissions: {
          select: {
            code: true,
            autorise: true,
            modifie_par: true,
            modifie_le: true,
          },
          orderBy: { code: 'asc' },
        },
      },
    });
    if (!member) throw new NotFoundException('Adhésion à la boutique introuvable.');
    if (
      member.role === RoleMembre.PROPRIETAIRE &&
      actor.role !== RoleMembre.PROPRIETAIRE
    ) {
      throw new ForbiddenException('Les autorisations du propriétaire sont limitées.');
    }
    const updater = member.permissions_modifie_par
      ? await this.prisma.utilisateur.findUnique({
          where: { id: member.permissions_modifie_par },
          select: { prenom: true, nom: true, nom_utilisateur: true },
        })
      : null;
    return {
      member: {
        id: member.id,
        role: member.role,
        user: member.utilisateur,
      },
      preset: member.permission_preset,
      assistantEnabled: member.assistant_ia_active,
      overrides: member.permissions.map((override) => ({
        code: override.code,
        allowed: override.autorise,
        updatedBy: override.modifie_par,
        updatedAt: override.modifie_le,
      })),
      effectivePermissions: [
        ...resolveStorePermissions(
          member.role,
          member.permission_preset,
          member.permissions.map(({ code, autorise }) => ({
            code,
            allowed: autorise,
          })),
        ),
      ],
      updatedAt: member.permissions_modifie_le,
      updatedBy: updater
        ? [updater.prenom, updater.nom].filter(Boolean).join(' ') ||
          updater.nom_utilisateur
        : member.permissions_modifie_par
          ? 'Membre supprimé'
          : null,
    };
  }

  async updateMemberPermissions(
    actorId: string,
    storeId: string,
    memberId: string,
    input: UpdateMemberPermissionsDto,
  ) {
    const actor = await this.assertPermissionManager(actorId, storeId);
    const target = await this.prisma.membreMagasin.findFirst({
      where: { id: memberId, magasin_id: storeId },
      select: {
        id: true,
        utilisateur_id: true,
        role: true,
        statut: true,
        permission_preset: true,
        assistant_ia_active: true,
        permissions: { select: { code: true, autorise: true } },
      },
    });
    if (!target) throw new NotFoundException('Adhésion à la boutique introuvable.');
    if (
      target.role === RoleMembre.PROPRIETAIRE ||
      target.utilisateur_id === actorId
    ) {
      throw new ForbiddenException(
        'Les autorisations du propriétaire et les vôtres ne peuvent pas être modifiées ici.',
      );
    }
    if (target.statut === StatutAdhesion.RETIRE) {
      throw new ForbiddenException(
        'Les adhésions supprimées ne peuvent pas recevoir d’autorisations.',
      );
    }
    if (!isStorePermissionPreset(input.preset)) {
      throw new BadRequestException('Modèle d’autorisations inconnu.');
    }

    const seen = new Set<string>();
    for (const override of input.overrides) {
      if (!isStorePermissionCode(override.code)) {
        throw new BadRequestException(`Autorisation inconnue : ${override.code}`);
      }
      if (!isCollaboratorPermissionCode(override.code)) {
        throw new BadRequestException(
          `Cette autorisation ne peut pas être attribuée à un collaborateur : ${override.code}`,
        );
      }
      if (seen.has(override.code)) {
        throw new BadRequestException(
          `Remplacement d’autorisation en double : ${override.code}`,
        );
      }
      seen.add(override.code);
    }

    const actorPermissions = this.authorization.effectivePermissions(actor);
    const requestedEffective = resolveStorePermissions(
      target.role,
      input.preset,
      input.overrides,
    );
    if (
      actor.role !== RoleMembre.PROPRIETAIRE &&
      [...requestedEffective].some((code) => !actorPermissions.has(code))
    ) {
      throw new ForbiddenException(
        'Vous ne pouvez pas déléguer des autorisations que vous ne possédez pas.',
      );
    }

    const before = {
      preset: target.permission_preset,
      assistantEnabled: target.assistant_ia_active,
      overrides: target.permissions.map(({ code, autorise }) => ({
        code,
        allowed: autorise,
      })),
      effectivePermissions: [
        ...resolveStorePermissions(
          target.role,
          target.permission_preset,
          target.permissions.map(({ code, autorise }) => ({
            code,
            allowed: autorise,
          })),
        ),
      ],
    };
    const updatedAt = new Date();
    return this.prisma.$transaction(async (tx) => {
      const actorProfile = await tx.utilisateur.findUnique({
        where: { id: actorId },
        select: { prenom: true, nom: true, nom_utilisateur: true },
      });
      const updatedBy = actorProfile
        ? [actorProfile.prenom, actorProfile.nom].filter(Boolean).join(' ') ||
          actorProfile.nom_utilisateur
        : 'Membre supprimé';
      await tx.membreMagasin.update({
        where: { id: memberId },
        data: {
          permission_preset: input.preset,
          ...(input.assistantEnabled !== undefined
            ? { assistant_ia_active: input.assistantEnabled }
            : {}),
          permissions_modifie_le: updatedAt,
          permissions_modifie_par: actorId,
        },
      });
      await tx.permissionMembreMagasin.deleteMany({
        where: { membre_magasin_id: memberId },
      });
      if (input.overrides.length) {
        await tx.permissionMembreMagasin.createMany({
          data: input.overrides.map(({ code, allowed }) => ({
            membre_magasin_id: memberId,
            code,
            autorise: allowed,
            modifie_par: actorId,
            cree_le: updatedAt,
            modifie_le: updatedAt,
          })),
        });
      }

      const after = {
        preset: input.preset,
        assistantEnabled:
          input.assistantEnabled ?? target.assistant_ia_active,
        overrides: input.overrides.map(({ code, allowed }) => ({
          code,
          allowed,
        })),
        effectivePermissions: [...requestedEffective],
      };
      await this.audit.record(tx, {
        storeId,
        actorId,
        action: 'employee.permissions_changed',
        entityType: 'store_membership',
        entityId: memberId,
        description: 'Autorisations de l’employé modifiées',
        before,
        after,
      });
      return {
        memberId,
        ...after,
        updatedAt,
        updatedBy,
      };
    });
  }

  private async assertPermissionManager(actorId: string, storeId: string) {
    const actor = await this.authorization.requireActiveMembership(
      actorId,
      storeId,
    );
    if (actor.role !== RoleMembre.PROPRIETAIRE) {
      throw new ForbiddenException(
        'Seul le propriétaire peut gérer les accès des collaborateurs.',
      );
    }
    return actor;
  }
}

function storeFeatureFlags(snapshot: unknown) {
  if (
    typeof snapshot !== 'object' ||
    snapshot === null ||
    Array.isArray(snapshot) ||
    !('features' in snapshot) ||
    typeof snapshot.features !== 'object' ||
    snapshot.features === null ||
    Array.isArray(snapshot.features)
  ) {
    return { stock_management: false, ai_assistant: false };
  }
  const features = snapshot.features as Record<string, unknown>;
  return {
    stock_management: features.stock_management === true,
    ai_assistant: features.ai_assistant === true,
  };
}
