import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  RoleMembre,
  StatutAdhesion,
  StatutMagasin,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  StorePermissionCode,
  resolveStorePermissions,
} from './store-permissions';

export interface ActiveStoreMembership {
  id: string;
  role: RoleMembre;
  permission_preset: string | null;
  permissions: Array<{ code: string; autorise: boolean }>;
}

@Injectable()
export class StoreAuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  async requireMembership(
    userId: string,
    storeId: string,
    allowedRoles: RoleMembre[],
  ): Promise<{ role: RoleMembre }> {
    const membership = await this.prisma.membreMagasin.findFirst({
      where: {
        utilisateur_id: userId,
        magasin_id: storeId,
        statut: StatutAdhesion.ACTIVE,
        role: { in: allowedRoles },
        magasin: {
          is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
        },
      },
      select: { role: true },
    });
    if (!membership) {
      throw new ForbiddenException('Une adhésion active à la boutique est obligatoire.');
    }
    return membership;
  }

  async requireActiveMembership(
    userId: string,
    storeId: string,
  ): Promise<ActiveStoreMembership> {
    const membership = await this.prisma.membreMagasin.findFirst({
      where: {
        utilisateur_id: userId,
        magasin_id: storeId,
        statut: StatutAdhesion.ACTIVE,
        magasin: {
          is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
        },
      },
      select: {
        id: true,
        role: true,
        permission_preset: true,
        permissions: { select: { code: true, autorise: true } },
      },
    });
    if (!membership) {
      throw new ForbiddenException('Une adhésion active à la boutique est obligatoire.');
    }
    return {
      id: membership.id,
      role: membership.role,
      permission_preset: membership.permission_preset,
      permissions: membership.permissions,
    };
  }

  effectivePermissions(membership: ActiveStoreMembership): Set<string> {
    const permissions = resolveStorePermissions(
      membership.role,
      membership.permission_preset,
      membership.permissions.map(({ code, autorise }) => ({
        code,
        allowed: autorise,
      })),
    );
    return permissions;
  }

  async requirePermission(
    userId: string,
    storeId: string,
    required: StorePermissionCode | readonly StorePermissionCode[],
  ): Promise<ActiveStoreMembership> {
    const membership = await this.requireActiveMembership(userId, storeId);
    const permissions = this.effectivePermissions(membership);
    const requiredPermissions = Array.isArray(required) ? required : [required];
    if (
      !requiredPermissions.some((permission) => permissions.has(permission))
    ) {
      throw new ForbiddenException('Une autorisation de la boutique est obligatoire.');
    }
    if (
      requiredPermissions.some(
        (permission) => permission !== 'shop.update' && permission !== 'shop.view',
      )
    ) {
      await this.requireFeature(storeId, 'stock_management');
    }
    for (const permission of requiredPermissions) {
      if (!permissions.has(permission)) continue;
      if (permission === 'shop.manage_products') {
        await this.requireFeature(storeId, 'glasses_sales');
      }
    }
    return membership;
  }

  async requireStorefrontProductPermission(
    userId: string,
    storeId: string,
  ): Promise<ActiveStoreMembership> {
    const membership = await this.requireActiveMembership(userId, storeId);
    if (!this.effectivePermissions(membership).has('shop.manage_products')) {
      throw new ForbiddenException('Une autorisation de la boutique est obligatoire.');
    }
    return membership;
  }

  async requireFeature(storeId: string, featureKey: string): Promise<void> {
    if (featureKey === 'glasses_sales') return;
    const owner = await this.prisma.membreMagasin.findFirst({
      where: {
        magasin_id: storeId,
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
        magasin: {
          is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
        },
      },
      select: {
        utilisateur: {
          select: { offre_vendeur_snapshot: true },
        },
      },
    });
    const snapshot = owner?.utilisateur.offre_vendeur_snapshot;
    if (
      typeof snapshot !== 'object' ||
      snapshot === null ||
      Array.isArray(snapshot) ||
      !('features' in snapshot) ||
      typeof snapshot.features !== 'object' ||
      snapshot.features === null ||
      Array.isArray(snapshot.features) ||
      !(featureKey in snapshot.features) ||
      snapshot.features[featureKey] !== true
    ) {
      throw new ForbiddenException(
        featureKey === 'stock_management'
          ? 'L’accès à l’Espace Pro n’est pas inclus dans l’offre vendeur.'
          : 'Cette fonctionnalité n’est pas incluse dans l’offre vendeur.',
      );
    }
  }

  async permissionSet(
    userId: string,
    storeId: string,
  ): Promise<{ membership: ActiveStoreMembership; permissions: Set<string> }> {
    const membership = await this.requireActiveMembership(userId, storeId);
    return { membership, permissions: this.effectivePermissions(membership) };
  }
}
