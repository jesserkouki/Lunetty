import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtTokenService } from './jwt-token.service';
import { PasswordHasher } from './password-hasher.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  RolePlateforme,
  StatutDemandeVendeur,
  StatutUtilisateur,
} from '@prisma/client';

describe('AuthService', () => {
  it('logs in with a normalized e-mail and returns a user token', async () => {
    const user = {
      id: 'user-id',
      role: RolePlateforme.CLIENT,
      empreinte_mot_de_passe: 'password-hash',
      statut: StatutUtilisateur.ACTIVE,
    };
    const safeUser = {
      id: 'user-id',
      role: RolePlateforme.CLIENT,
      prenom: 'Lun',
      nom: 'User',
      email: 'lun.user@example.test',
      telephone: '+21620123456',
    };
    const prisma = {
      utilisateur: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(user)
          .mockResolvedValueOnce(safeUser),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      { verify: jest.fn().mockResolvedValue(true) } as unknown as PasswordHasher,
      { issue: jest.fn().mockReturnValue('access-token') } as unknown as JwtTokenService,
    );

    await expect(
      service.login({ email: 'Lun.User@example.test', password: 'passphrase' }),
    ).resolves.toEqual({ user: safeUser, accessToken: 'access-token' });
    expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith({
      where: { email: 'lun.user@example.test', supprime_le: null },
    });
    expect(prisma.utilisateur.update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { derniere_connexion_le: expect.any(Date) },
    });
  });

  it.each([
    [RolePlateforme.VENDEUR, [], null, 'VENDEUR'],
    [RolePlateforme.CLIENT, [{ id: 'active-membership' }], null, 'VENDEUR'],
    [RolePlateforme.CLIENT, [], null, 'CLIENT'],
    [
      RolePlateforme.VENDEUR,
      [],
      { statut: StatutDemandeVendeur.EN_ATTENTE },
      'VENDEUR_PENDING',
    ],
    [
      RolePlateforme.VENDEUR,
      [],
      { statut: StatutDemandeVendeur.REFUSEE },
      'VENDEUR_REJECTED',
    ],
  ])(
    'resolves %s with memberships %p and seller application %p to %s',
    async (role, adhesions, demande_vendeur, accountType) => {
      const prisma = {
        utilisateur: {
          findFirst: jest.fn().mockResolvedValue({
            role,
            adhesions,
            demande_vendeur,
          }),
        },
      };
      const service = new AuthService(
        prisma as unknown as PrismaService,
        {} as PasswordHasher,
        {} as JwtTokenService,
      );

      await expect(service.accountType('user-id')).resolves.toEqual({
        accountType,
      });
    },
  );

  it('replaces the temporary password and clears the required-change flag', async () => {
    const user = {
      id: 'employee-id',
      role: 'CLIENT',
      doit_changer_mot_de_passe: false,
    };
    const prisma = {
      utilisateur: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ empreinte_mot_de_passe: 'old-hash' })
          .mockResolvedValueOnce(user),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const passwordHasher = {
      verify: jest
        .fn()
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false),
      hash: jest.fn().mockResolvedValue('new-hash'),
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      passwordHasher as unknown as PasswordHasher,
      {} as JwtTokenService,
    );

    await expect(
      service.changePassword('employee-id', {
        currentPassword: 'temporary-password',
        newPassword: 'employee-owned-password',
      }),
    ).resolves.toEqual(user);

    expect(prisma.utilisateur.update).toHaveBeenCalledWith({
      where: { id: 'employee-id' },
      data: {
        empreinte_mot_de_passe: 'new-hash',
        doit_changer_mot_de_passe: false,
      },
    });
  });

  it('rejects a password change with an incorrect temporary password', async () => {
    const prisma = {
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          empreinte_mot_de_passe: 'old-hash',
        }),
        update: jest.fn(),
      },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {
        verify: jest.fn().mockResolvedValue(false),
        hash: jest.fn(),
      } as unknown as PasswordHasher,
      {} as JwtTokenService,
    );

    await expect(
      service.changePassword('employee-id', {
        currentPassword: 'wrong-password',
        newPassword: 'employee-owned-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('rejects reusing a temporary password', async () => {
    const prisma = {
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          empreinte_mot_de_passe: 'old-hash',
        }),
        update: jest.fn(),
      },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {
        verify: jest.fn().mockResolvedValue(true),
        hash: jest.fn(),
      } as unknown as PasswordHasher,
      {} as JwtTokenService,
    );

    await expect(
      service.changePassword('employee-id', {
        currentPassword: 'same-password',
        newPassword: 'same-password',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });
});
