import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertCanCreateOwnedStore } from './store-owner-create.guard';

describe('assertCanCreateOwnedStore', () => {
  it('locks and allows a first store for an owner', async () => {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      membreMagasin: { count: jest.fn().mockResolvedValue(0) },
    };

    await expect(
      assertCanCreateOwnedStore(
        transaction as unknown as Prisma.TransactionClient,
        'owner-id',
      ),
    ).resolves.toBeUndefined();
    expect(transaction.$queryRaw).toHaveBeenCalled();
    expect(transaction.membreMagasin.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        utilisateur_id: 'owner-id',
      }),
    });
  });

  it('refuses a second owner store even if the existing store is closed or archived', async () => {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      membreMagasin: { count: jest.fn().mockResolvedValue(1) },
    };

    await expect(
      assertCanCreateOwnedStore(
        transaction as unknown as Prisma.TransactionClient,
        'owner-id',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('counts an owner membership after its store is closed or archived', async () => {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      membreMagasin: { count: jest.fn().mockResolvedValue(1) },
    };

    await expect(
      assertCanCreateOwnedStore(
        transaction as unknown as Prisma.TransactionClient,
        'owner-id',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.membreMagasin.count).toHaveBeenCalledWith({
      where: {
        utilisateur_id: 'owner-id',
        role: 'PROPRIETAIRE',
      },
    });
  });
});
