import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtTokenService } from './jwt-token.service';
import { PasswordHasher } from './password-hasher.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  RoleMembre,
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
    [RolePlateforme.CLIENT, [{ role: RoleMembre.EMPLOYE }], null, 'COLLABORATEUR'],
    [RolePlateforme.CLIENT, [{ role: RoleMembre.PROPRIETAIRE }], null, 'VENDEUR'],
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

  it('does not expose a collaborator as a seller when they belong to a store', async () => {
    const prisma = {
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          role: RolePlateforme.CLIENT,
          adhesions: [{ role: RoleMembre.EMPLOYE }],
          demande_vendeur: null,
        }),
      },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {} as PasswordHasher,
      {} as JwtTokenService,
    );

    await expect(service.accountType('employee-id')).resolves.toEqual({
      accountType: 'COLLABORATEUR',
    });
  });

  it('does not return seller subscription details to a collaborator-only account', async () => {
    const snapshot = { planName: 'Private offer', totalPrice: 200 };
    const prisma = {
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'employee-id',
          role: RolePlateforme.VENDEUR,
          offre_vendeur_snapshot: snapshot,
        }),
      },
      membreMagasin: {
        findMany: jest.fn().mockResolvedValue([{ role: RoleMembre.EMPLOYE }]),
      },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {} as PasswordHasher,
      {} as JwtTokenService,
    );

    const employee = await service.getSafeUser('employee-id');
    expect(employee).not.toHaveProperty('offre_vendeur_snapshot');
    expect(employee).not.toHaveProperty('rib');
  });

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
          .mockResolvedValueOnce({
            empreinte_mot_de_passe: 'old-hash',
            clerk_user_id: null,
          })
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
        newPassword: 'Lunetty!Employee42',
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
          clerk_user_id: null,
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
        newPassword: 'Lunetty!Employee42',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('rejects reusing a temporary password', async () => {
    const prisma = {
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          empreinte_mot_de_passe: 'old-hash',
          clerk_user_id: null,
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
        currentPassword: 'Lunetty!SamePassword42',
        newPassword: 'Lunetty!SamePassword42',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('rejects a password missing any required complexity criterion', async () => {
    const prisma = {
      utilisateur: { findFirst: jest.fn(), update: jest.fn() },
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      {} as PasswordHasher,
      {} as JwtTokenService,
    );

    await expect(
      service.changePassword('employee-id', {
        currentPassword: 'temporary-password',
        newPassword: 'onlylowercase12',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.utilisateur.findFirst).not.toHaveBeenCalled();
  });

  it('updates the linked Clerk password before clearing the temporary-password flag', async () => {
    const user = {
      id: 'employee-id',
      role: 'CLIENT',
      doit_changer_mot_de_passe: false,
    };
    const prisma = {
      utilisateur: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            empreinte_mot_de_passe: 'old-hash',
            clerk_user_id: 'clerk-employee-id',
          })
          .mockResolvedValueOnce(user),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const passwordHasher = {
      verify: jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
      hash: jest.fn().mockResolvedValue('new-hash'),
    };
    const clerkIdentity = { changeEmployeePassword: jest.fn().mockResolvedValue(undefined) };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      passwordHasher as unknown as PasswordHasher,
      {} as JwtTokenService,
      clerkIdentity as never,
    );

    await service.changePassword('employee-id', {
      currentPassword: 'temporary-password',
      newPassword: 'Lunetty!Employee42',
    });

    expect(clerkIdentity.changeEmployeePassword).toHaveBeenCalledWith(
      'clerk-employee-id',
      'Lunetty!Employee42',
    );
    expect(prisma.utilisateur.update).toHaveBeenCalledWith({
      where: { id: 'employee-id' },
      data: {
        empreinte_mot_de_passe: 'new-hash',
        doit_changer_mot_de_passe: false,
      },
    });
  });
});
