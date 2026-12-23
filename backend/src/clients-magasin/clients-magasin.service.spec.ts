import { ConflictException, ForbiddenException } from '@nestjs/common';
import { SourceClientMagasin } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClientsMagasinService } from './clients-magasin.service';
import { ClientsMagasinQueryDto } from './dto/clients-magasin-query.dto';

describe('ClientsMagasinService', () => {
  it('requires the dedicated health-data permission before reading prescriptions', async () => {
    const authorization = {
      requirePermission: jest
        .fn()
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new ForbiddenException()),
    };
    const prisma = {
      $transaction: jest.fn(),
      ordonnance: { findMany: jest.fn() },
    };
    const service = new ClientsMagasinService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
    );

    await expect(
      service.listPrescriptions('staff-id', 'store-id', 'client-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authorization.requirePermission).toHaveBeenNthCalledWith(
      1,
      'staff-id',
      'store-id',
      'clients.read',
    );
    expect(authorization.requirePermission).toHaveBeenNthCalledWith(
      2,
      'staff-id',
      'store-id',
      'inventory.view_prescription_data',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.ordonnance.findMany).not.toHaveBeenCalled();
  });

  it('scopes the client list to the authorized store', async () => {
    const tx = {
      clientMagasin: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({}),
    };
    const service = new ClientsMagasinService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as AuditService,
    );

    await service.list('staff-id', 'store-b', new ClientsMagasinQueryDto());

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'staff-id',
      'store-b',
      'clients.read',
    );
    expect(tx.clientMagasin.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          magasin_id: 'store-b',
          supprime_le: null,
        }),
      }),
    );
  });

  it('returns a conflict when the same store already has the phone number', async () => {
    const tx = {
      clientMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'existing-client',
          prenom: 'Amel',
          nom: 'Ben Ali',
          telephone: '+21612345678',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new ClientsMagasinService(
      prisma as unknown as PrismaService,
      { requirePermission: jest.fn().mockResolvedValue({}) } as unknown as StoreAuthorizationService,
      {} as AuditService,
    );

    await expect(
      service.create('staff-id', 'store-a', {
        prenom: 'Amel',
        nom: 'Ben Ali',
        telephone: '+216 12 345 678',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.clientMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          magasin_id: 'store-a',
          OR: [{ telephone: '+21612345678' }],
        }),
      }),
    );
  });

  it('upserts an online client once per store and user', async () => {
    const onlineClient = {
      id: 'store-client',
      magasin_id: 'store-a',
      utilisateur_id: 'platform-user',
      supprime_le: null,
    };
    const tx = {
      clientMagasin: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(onlineClient),
        findFirst: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue(onlineClient),
      },
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'platform-user',
          prenom: 'Sami',
          nom: 'Trabelsi',
          telephone: '+21612345678',
          email: 'sami@example.test',
          profil_client: null,
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new ClientsMagasinService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      audit as unknown as AuditService,
    );

    await service.upsertDepuisUtilisateur(
      'store-a',
      'platform-user',
      SourceClientMagasin.EN_LIGNE,
    );
    await service.upsertDepuisUtilisateur(
      'store-a',
      'platform-user',
      SourceClientMagasin.EN_LIGNE,
    );

    expect(tx.clientMagasin.upsert).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });
});
