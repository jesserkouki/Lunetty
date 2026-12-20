import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleMembre, StatutAdhesion } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateOpticianProfileDto } from './dto/update-optician-profile.dto';

const profileSelect = {
  id: true,
  utilisateur_id: true,
  titre_professionnel: true,
  numero_professionnel: true,
  biographie: true,
  cree_le: true,
  modifie_le: true,
} satisfies Prisma.ProfilOpticienSelect;

@Injectable()
export class OpticiansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findMe(userId: string) {
    await this.requireOpticianMembership(userId);
    const profile = await this.prisma.profilOpticien.findUnique({
      where: { utilisateur_id: userId },
      select: profileSelect,
    });
    if (!profile) {
      throw new NotFoundException('Profil vendeur introuvable.');
    }
    return profile;
  }

  async updateMe(userId: string, input: UpdateOpticianProfileDto) {
    await this.requireOpticianMembership(userId);
    const data: Prisma.ProfilOpticienUpdateInput = {
      ...(input.titre_professionnel !== undefined
        ? { titre_professionnel: input.titre_professionnel }
        : {}),
      ...(input.numero_professionnel !== undefined
        ? { numero_professionnel: input.numero_professionnel }
        : {}),
      ...(input.biographie !== undefined ? { biographie: input.biographie } : {}),
    };
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Au moins un champ du profil vendeur doit être renseigné.');
    }
    const createData: Prisma.ProfilOpticienCreateInput = {
      utilisateur: { connect: { id: userId } },
      ...(input.titre_professionnel !== undefined
        ? { titre_professionnel: input.titre_professionnel }
        : {}),
      ...(input.numero_professionnel !== undefined
        ? { numero_professionnel: input.numero_professionnel }
        : {}),
      ...(input.biographie !== undefined ? { biographie: input.biographie } : {}),
    };
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.profilOpticien.findUnique({
        where: { utilisateur_id: userId },
        select: profileSelect,
      });
      const profile = await tx.profilOpticien.upsert({
        where: { utilisateur_id: userId },
        create: createData,
        update: data,
        select: profileSelect,
      });
      await this.audit.record(tx, {
        actorId: userId,
        action: 'optician.profile_updated',
        entityType: 'optician_profile',
        entityId: profile.id,
        description: 'Profil professionnel du vendeur modifié',
        before: before
          ? {
              title: before.titre_professionnel,
              professionalNumber: before.numero_professionnel,
              biography: before.biographie,
            }
          : {},
        after: {
          title: profile.titre_professionnel,
          professionalNumber: profile.numero_professionnel,
          biography: profile.biographie,
        },
      });
      return profile;
    });
  }

  private async requireOpticianMembership(userId: string) {
    const membership = await this.prisma.membreMagasin.findFirst({
      where: {
        utilisateur_id: userId,
        role: { in: [RoleMembre.PROPRIETAIRE, RoleMembre.OPTICIEN] },
        statut: StatutAdhesion.ACTIVE,
      },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Une adhésion active de vendeur à la boutique est obligatoire.',
      );
    }
  }
}
