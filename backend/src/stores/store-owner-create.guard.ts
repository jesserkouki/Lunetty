import { ConflictException } from '@nestjs/common';
import { Prisma, RoleMembre } from '@prisma/client';

export async function assertCanCreateOwnedStore(
  transaction: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await transaction.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtext(${`lunetty:owner-store:${userId}`})
    ) IS NOT NULL AS lock_acquired
  `;
  const ownershipCount = await transaction.membreMagasin.count({
    where: {
      utilisateur_id: userId,
      role: RoleMembre.PROPRIETAIRE,
    },
  });
  if (ownershipCount > 0) {
    throw new ConflictException(
      'Une boutique existe déjà pour ce propriétaire. Réactivez ou utilisez la boutique existante.',
    );
  }
}
