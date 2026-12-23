import { ConflictException } from '@nestjs/common';
import {
  RoleMembre,
  RolePlateforme,
  StatutAdhesion,
  StatutUtilisateur,
  StatutMagasin,
} from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertCanCreateOwnedStore } from '../src/stores/store-owner-create.guard';

describe('Store owner creation concurrency (PostgreSQL integration)', () => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  let prisma: PrismaService;
  const userId = '00000000-0000-4000-8000-000000000001';
  const storeIds = [
    '00000000-0000-4000-8000-000000000101',
    '00000000-0000-4000-8000-000000000102',
  ];

  beforeAll(() => {
    if (!databaseUrl) return;
    const configuredDatabaseUrl = process.env.DATABASE_URL;
    if (!configuredDatabaseUrl || configuredDatabaseUrl !== databaseUrl) {
      throw new Error(
        'DATABASE_URL must exactly match TEST_DATABASE_URL for this integration test.',
      );
    }
    const parsedUrl = new URL(databaseUrl);
    const isLocalComposeEndpoint =
      (parsedUrl.hostname === 'postgres' && parsedUrl.port === '5432') ||
      (parsedUrl.hostname === '127.0.0.1' && parsedUrl.port === '5433');
    if (
      !isLocalComposeEndpoint ||
      parsedUrl.pathname !== '/lunetty_invoice_test'
    ) {
      throw new Error(
        'This integration test only runs against local lunetty_invoice_test.',
      );
    }
    prisma = new PrismaService();
  });

  const cleanup = async () => {
    if (!prisma) return;
    await prisma.membreMagasin.deleteMany({
      where: { utilisateur_id: userId },
    });
    await prisma.magasin.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.utilisateur.deleteMany({ where: { id: userId } });
  };

  afterEach(async () => {
    await cleanup();
  });

  it('allows only one simultaneous owner-store reservation', async () => {
    if (!databaseUrl) {
      console.warn(
        'TEST_DATABASE_URL is not configured; integration test skipped.',
      );
      return;
    }

    await cleanup();
    await prisma.utilisateur.create({
      data: {
        id: userId,
        role: RolePlateforme.VENDEUR,
        prenom: 'Owner',
        nom: 'Test',
        email: 'owner-store-test@example.test',
        empreinte_mot_de_passe: 'test',
        statut: StatutUtilisateur.ACTIVE,
      },
    });
    await prisma.magasin.createMany({
      data: [
        {
          id: storeIds[0],
          nom: 'Test Store One',
          slug: 'test-store-one',
          statut: StatutMagasin.ACTIVE,
        },
        {
          id: storeIds[1],
          nom: 'Test Store Two',
          slug: 'test-store-two',
          statut: StatutMagasin.ACTIVE,
        },
      ],
    });

    const attempts = await Promise.allSettled([
      prisma.$transaction(
        async (tx) => {
          await assertCanCreateOwnedStore(tx, userId);
          await tx.membreMagasin.create({
            data: {
              magasin_id: storeIds[0],
              utilisateur_id: userId,
              role: RoleMembre.PROPRIETAIRE,
              statut: StatutAdhesion.ACTIVE,
            },
          });
        },
        { maxWait: 30_000, timeout: 30_000 },
      ),
      prisma.$transaction(
        async (tx) => {
          await assertCanCreateOwnedStore(tx, userId);
          await tx.membreMagasin.create({
            data: {
              magasin_id: storeIds[1],
              utilisateur_id: userId,
              role: RoleMembre.PROPRIETAIRE,
              statut: StatutAdhesion.ACTIVE,
            },
          });
        },
        { maxWait: 30_000, timeout: 30_000 },
      ),
    ]);

    expect(
      attempts.filter((attempt) => attempt.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      attempts.filter(
        (attempt) =>
          attempt.status === 'rejected' &&
          attempt.reason instanceof ConflictException,
      ),
    ).toHaveLength(1);
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });
});
