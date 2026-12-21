import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  Prisma,
  RolePlateforme,
  StatutAdhesion,
  StatutDemandeVendeur,
  StatutUtilisateur,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtTokenService } from './jwt-token.service';
import { PasswordHasher } from './password-hasher.service';

const userSelect = {
  id: true,
  role: true,
  prenom: true,
  nom: true,
  nom_utilisateur: true,
  email: true,
  telephone: true,
  rib: true,
  url_image_profil: true,
  statut: true,
  doit_changer_mot_de_passe: true,
  langue_preferee: true,
  offre_vendeur_snapshot: true,
  cree_le: true,
  modifie_le: true,
} satisfies Prisma.UtilisateurSelect;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: JwtTokenService,
  ) {}

  async login(input: unknown) {
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const email = requiredString(input.email, 'email', 255).toLowerCase();
    const password = requiredString(input.password, 'password', 1024);
    const user = await this.prisma.utilisateur.findFirst({
      where: { email, supprime_le: null },
    });

    if (
      !user ||
      !(await this.passwordHasher.verify(password, user.empreinte_mot_de_passe))
    ) {
      throw new UnauthorizedException('Adresse e-mail ou mot de passe invalide.');
    }
    if (user.statut !== StatutUtilisateur.ACTIVE) {
      throw new UnauthorizedException('Ce compte n’est pas actif.');
    }

    await this.prisma.utilisateur.update({
      where: { id: user.id },
      data: { derniere_connexion_le: new Date() },
    });
    return {
      user: await this.getSafeUser(user.id),
      accessToken: this.tokens.issue({ id: user.id, role: user.role }),
    };
  }

  async changePassword(id: string, input: unknown) {
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const currentPassword = requiredString(
      input.currentPassword,
      'currentPassword',
      1024,
    );
    const newPassword = requiredString(input.newPassword, 'newPassword', 1024);
    if (newPassword.length < 12) {
      throw new BadRequestException('Le mot de passe doit comporter au moins 12 caractères.');
    }

    const user = await this.prisma.utilisateur.findFirst({
      where: { id, supprime_le: null, statut: StatutUtilisateur.ACTIVE },
      select: { empreinte_mot_de_passe: true },
    });
    if (
      !user ||
      !(await this.passwordHasher.verify(
        currentPassword,
        user.empreinte_mot_de_passe,
      ))
    ) {
      throw new UnauthorizedException('Le mot de passe actuel est incorrect.');
    }
    if (
      await this.passwordHasher.verify(newPassword, user.empreinte_mot_de_passe)
    ) {
      throw new BadRequestException(
        'Le nouveau mot de passe doit être différent du mot de passe temporaire.',
      );
    }

    await this.prisma.utilisateur.update({
      where: { id },
      data: {
        empreinte_mot_de_passe: await this.passwordHasher.hash(newPassword),
        doit_changer_mot_de_passe: false,
      },
    });
    return this.getSafeUser(id);
  }

  async getSafeUser(id: string) {
    const user = await this.prisma.utilisateur.findFirst({
      where: { id, supprime_le: null },
      select: userSelect,
    });
    if (!user) {
      throw new UnauthorizedException('Ce compte est indisponible.');
    }
    return user;
  }

  async accountType(id: string) {
    const user = await this.prisma.utilisateur.findFirst({
      where: { id, supprime_le: null, statut: StatutUtilisateur.ACTIVE },
      select: {
        role: true,
        adhesions: {
          where: { statut: StatutAdhesion.ACTIVE },
          select: { id: true },
          take: 1,
        },
        demande_vendeur: { select: { statut: true } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Ce compte est indisponible.');
    }
    const applicationStatus = user.demande_vendeur?.statut;
    let accountType:
      | 'CLIENT'
      | 'VENDEUR'
      | 'VENDEUR_PENDING'
      | 'VENDEUR_REJECTED' =
      user.role === RolePlateforme.VENDEUR || user.adhesions.length > 0
        ? 'VENDEUR'
        : 'CLIENT';
    if (
      user.role === RolePlateforme.VENDEUR &&
      applicationStatus === StatutDemandeVendeur.EN_ATTENTE
    ) {
      accountType = 'VENDEUR_PENDING';
    } else if (
      user.role === RolePlateforme.VENDEUR &&
      applicationStatus === StatutDemandeVendeur.REFUSEE
    ) {
      accountType = 'VENDEUR_REJECTED';
    }
    return {
      accountType,
    } as const;
  }

  async updateProfile(id: string, input: unknown) {
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const allowedFields = [
      'prenom',
      'nom',
      'nom_utilisateur',
      'telephone',
      'rib',
      'url_image_profil',
      'langue_preferee',
    ] as const;
    const data: Prisma.UtilisateurUpdateManyMutationInput = {};

    for (const field of allowedFields) {
      if (Object.hasOwn(input, field)) {
        const value = input[field];
        if (value !== null && typeof value !== 'string') {
          throw new BadRequestException(`${field} doit être une chaîne de caractères`);
        }
        if (field === 'rib' && value !== null && !/^[0-9]{20}$/.test(value)) {
          throw new BadRequestException(
            'Le RIB doit contenir exactement 20 chiffres.',
          );
        }
        Object.assign(data, { [field]: value });
      }
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException(
        'Aucun champ de profil pris en charge n’a été fourni.',
      );
    }

    try {
      await this.prisma.utilisateur.updateMany({
        where: { id, supprime_le: null },
        data,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ce nom d’utilisateur est déjà utilisé.');
      }
      throw error;
    }
    return this.getSafeUser(id);
  }

  async deactivate(id: string) {
    const result = await this.prisma.utilisateur.updateMany({
      where: { id, supprime_le: null },
      data: { supprime_le: new Date(), statut: StatutUtilisateur.DESACTIVE },
    });
    if (result.count === 0) {
      throw new UnauthorizedException('Ce compte est indisponible.');
    }
    return { success: true };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
      `${field} doit être une chaîne non vide de ${maximumLength} caractères maximum`,
    );
  }
  return value.trim();
}
