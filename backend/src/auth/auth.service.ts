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
  url_image_profil: true,
  statut: true,
  doit_changer_mot_de_passe: true,
  langue_preferee: true,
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

  async register(input: unknown) {
    if (!isRecord(input)) {
      throw new BadRequestException('Un objet JSON est obligatoire.');
    }
    const prenom = requiredString(input.prenom, 'prenom', 100);
    const nom = requiredString(input.nom, 'nom', 100);
    const email = requiredString(input.email, 'email', 255).toLowerCase();
    const password = requiredString(input.password, 'password', 1024);
    const role = this.registrationRole(input.accountType);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Une adresse e-mail valide est obligatoire.');
    }
    if (password.length < 12) {
      throw new BadRequestException('Le mot de passe doit comporter au moins 12 caractères.');
    }

    try {
      const user = await this.prisma.utilisateur.create({
        data: {
          role,
          prenom,
          nom,
          email,
          empreinte_mot_de_passe: await this.passwordHasher.hash(password),
          statut: StatutUtilisateur.ACTIVE,
        },
        select: userSelect,
      });
      return {
        user,
        accessToken: this.tokens.issue({ id: user.id, role: user.role }),
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Un compte existe déjà pour cette adresse e-mail ou ce nom d’utilisateur.',
        );
      }
      throw error;
    }
  }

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
      },
    });
    if (!user) {
      throw new UnauthorizedException('Ce compte est indisponible.');
    }
    return {
      accountType:
        user.role === RolePlateforme.OPTICIEN || user.adhesions.length > 0
          ? 'OPTICIAN'
          : 'CLIENT',
    } as const;
  }

  private registrationRole(value: unknown): RolePlateforme {
    if (value === undefined || value === null || value === 'CLIENT') {
      return RolePlateforme.USER;
    }
    if (value === 'OPTICIAN' || value === 'OPTICIEN') {
      return RolePlateforme.OPTICIEN;
    }
    throw new BadRequestException('accountType doit être CLIENT ou OPTICIAN.');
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
