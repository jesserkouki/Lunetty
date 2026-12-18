import { ForbiddenException } from '@nestjs/common';
import { RoleMembre, StatutAdhesion } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OpticiansService } from './opticians.service';

describe('OpticiansService', () => {
  const profilOpticien = { upsert: jest.fn(), findUnique: jest.fn() };
  const tx = { profilOpticien };
  const prisma = {
    membreMagasin: { findFirst: jest.fn() },
    profilOpticien,
    $transaction: jest.fn(),
  };
  const audit = { record: jest.fn() };
  const service = new OpticiansService(
    prisma as unknown as PrismaService,
    audit as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (operation: (transaction: typeof tx) => Promise<unknown>) =>
        operation(tx),
    );
    profilOpticien.findUnique.mockResolvedValue(null);
  });

  it('requires an active owner or optician membership before creating a profile', async () => {
    prisma.membreMagasin.findFirst.mockResolvedValue(null);

    await expect(
      service.updateMe('user-id', { titre_professionnel: 'Optician' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          utilisateur_id: 'user-id',
          role: { in: [RoleMembre.PROPRIETAIRE, RoleMembre.OPTICIEN] },
          statut: StatutAdhesion.ACTIVE,
        },
      }),
    );
    expect(prisma.profilOpticien.upsert).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('allows an active store owner to update their global optician profile', async () => {
    prisma.membreMagasin.findFirst.mockResolvedValue({
      id: 'membership-id',
    });
    prisma.profilOpticien.upsert.mockResolvedValue({
      id: 'profile-id',
      utilisateur_id: 'user-id',
    });

    await service.updateMe('user-id', { titre_professionnel: 'Optician' });

    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          utilisateur_id: 'user-id',
          role: { in: [RoleMembre.PROPRIETAIRE, RoleMembre.OPTICIEN] },
          statut: StatutAdhesion.ACTIVE,
        },
      }),
    );
    expect(prisma.profilOpticien.upsert).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorId: 'user-id',
        action: 'optician.profile_updated',
        entityId: 'profile-id',
      }),
    );
    const auditEvent = audit.record.mock.calls[0][1] as Record<string, unknown>;
    expect(auditEvent).not.toHaveProperty('storeId');
  });

  it('upserts only the authenticated optician profile', async () => {
    prisma.membreMagasin.findFirst.mockResolvedValue({
      id: 'membership-id',
    });
    prisma.profilOpticien.upsert.mockResolvedValue({
      id: 'profile-id',
      utilisateur_id: 'user-id',
    });

    await service.updateMe('user-id', { titre_professionnel: 'Optician' });

    expect(prisma.profilOpticien.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { utilisateur_id: 'user-id' },
        create: expect.objectContaining({
          utilisateur: { connect: { id: 'user-id' } },
          titre_professionnel: 'Optician',
        }),
        update: { titre_professionnel: 'Optician' },
      }),
    );
  });
});
