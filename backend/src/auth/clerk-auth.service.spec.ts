import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ClerkAuthService } from './clerk-auth.service';
import { ClerkIdentityService } from './clerk-identity.service';

const profile = {
  clerkUserId: 'user_clerk-1',
  email: 'new.member@example.com',
  firstName: 'New',
  lastName: 'Member',
  imageUrl: 'https://images.example.com/avatar.png',
};

describe('ClerkAuthService', () => {
  it('does not create an application account outside verified registration', async () => {
    const transaction = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new ClerkAuthService(
      prisma as unknown as PrismaService,
      {
        verifySessionToken: jest.fn().mockResolvedValue(profile.clerkUserId),
        getVerifiedProfile: jest.fn().mockResolvedValue(profile),
      } as unknown as ClerkIdentityService,
    );

    await expect(service.synchronize('clerk-session-token')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(transaction.utilisateur.create).not.toHaveBeenCalled();
  });

  it('links a verified Clerk identity to the matching unlinked email account', async () => {
    const emailUser = {
      id: 'db-user-1',
      clerk_user_id: null,
      email: profile.email,
      email_verifie_le: null,
      statut: 'ACTIVE',
      supprime_le: null,
    };
    const transaction = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(emailUser),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: emailUser.id }),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new ClerkAuthService(
      prisma as unknown as PrismaService,
      {
        verifySessionToken: jest.fn().mockResolvedValue(profile.clerkUserId),
        getVerifiedProfile: jest.fn().mockResolvedValue(profile),
      } as unknown as ClerkIdentityService,
    );

    await expect(service.synchronize('clerk-session-token')).resolves.toEqual({
      id: emailUser.id,
    });
    expect(transaction.utilisateur.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: emailUser.id, clerk_user_id: null },
        data: expect.objectContaining({ clerk_user_id: profile.clerkUserId }),
      }),
    );
    expect(transaction.utilisateur.create).not.toHaveBeenCalled();
  });

  it('reuses the existing Clerk-linked user without creating a duplicate', async () => {
    const linkedUser = {
      id: 'db-user-1',
      clerk_user_id: profile.clerkUserId,
      email: profile.email,
      email_verifie_le: null,
      statut: 'ACTIVE',
      supprime_le: null,
    };
    const transaction = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValueOnce(linkedUser),
        update: jest.fn().mockResolvedValue({ id: linkedUser.id }),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new ClerkAuthService(
      prisma as unknown as PrismaService,
      {
        verifySessionToken: jest.fn().mockResolvedValue(profile.clerkUserId),
        getVerifiedProfile: jest.fn().mockResolvedValue(profile),
      } as unknown as ClerkIdentityService,
    );

    await expect(service.synchronize('clerk-session-token')).resolves.toEqual({
      id: linkedUser.id,
    });
    expect(transaction.utilisateur.create).not.toHaveBeenCalled();
  });

  it('does not attach a Clerk identity to an email already linked elsewhere', async () => {
    const transaction = {
      utilisateur: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({
            id: 'db-user-1',
            clerk_user_id: 'user_different-clerk',
            statut: 'ACTIVE',
            supprime_le: null,
          }),
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new ClerkAuthService(
      prisma as unknown as PrismaService,
      {
        verifySessionToken: jest.fn().mockResolvedValue(profile.clerkUserId),
        getVerifiedProfile: jest.fn().mockResolvedValue(profile),
      } as unknown as ClerkIdentityService,
    );

    await expect(
      service.synchronize('clerk-session-token'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.utilisateur.create).not.toHaveBeenCalled();
  });
});
