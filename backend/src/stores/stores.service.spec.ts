import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { RoleMembre, StatutAdhesion, StatutMagasin } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { StoresService } from './stores.service';
import { UpdateStoreDto } from './dto/update-store.dto';
import { STORE_PERMISSION_CATALOG } from '../common/guards/store-permissions';

describe('StoresService', () => {
  const passwordHasher = {
    hash: jest.fn().mockResolvedValue('hashed-temporary-password'),
  };

  it('accepts edits to a store name and address', async () => {
    const input = plainToInstance(UpdateStoreDto, {
      nom: 'Autre nom',
      adresse_ligne_1: 'Nouvelle adresse',
      adresse_ville: 'Sfax',
      description: 'Description modifiable',
    });

    const errors = await validate(input, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts unique configured lens options with non-negative supplements', async () => {
    const input = plainToInstance(UpdateStoreDto, {
      options_verres: [
        { id: 'design_unifocal', enabled: true, supplement: 25.5 },
        { id: 'treatment_anti_reflective', enabled: false, supplement: 10 },
        {
          id: 'custom-123e4567-e89b-42d3-a456-426614174000',
          label: 'Verre amincissant',
          category: 'design',
          enabled: true,
          supplement: 18.5,
        },
      ],
    });

    const errors = await validate(input, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(0);
  });

  it('requires a label and category for custom lens options', async () => {
    const input = plainToInstance(UpdateStoreDto, {
      options_verres: [
        {
          id: 'custom-123e4567-e89b-42d3-a456-426614174000',
          enabled: true,
          supplement: 5,
        },
      ],
    });

    const errors = await validate(input, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('options_verres');
    expect(errors[0].children?.[0].children?.map((error) => error.property)).toEqual(
      expect.arrayContaining(['label', 'category']),
    );
  });

  it('rejects duplicate, unknown, and negative-priced lens options', async () => {
    const input = plainToInstance(UpdateStoreDto, {
      options_verres: [
        { id: 'design_unifocal', enabled: true, supplement: 25 },
        { id: 'design_unifocal', enabled: false, supplement: 0 },
        { id: 'custom_option', enabled: true, supplement: 5 },
        { id: 'treatment_blue_light', enabled: true, supplement: -1 },
      ],
    });

    const errors = await validate(input, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('options_verres');
    expect(errors[0].constraints).toHaveProperty('arrayUnique');
    expect(errors[0].children?.length).toBeGreaterThan(0);
  });

  it('updates public shop details and its registered address together', async () => {
    const before = {
      id: 'store-id',
      nom: 'Optique',
      slug: 'optique',
      description: null,
      url_logo: null,
      url_image_couverture: null,
      email: null,
      telephone: null,
      url_site_web: null,
      fuseau_horaire: 'Africa/Tunis',
      devise: 'TND',
      adresses: [
        {
          ligne_1: '10 rue de la République',
          ville: 'Tunis',
          region: null,
          code_postal: null,
        },
      ],
    };
    const after = { ...before, nom: 'Optique du Centre' };
    const tx = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue(before),
        update: jest.fn().mockResolvedValue(after),
        findUniqueOrThrow: jest.fn().mockResolvedValue(after),
      },
      adresse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'address-id' }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        role: RoleMembre.PROPRIETAIRE,
      }),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
      passwordHasher as never,
    );

    await expect(
      service.update('owner-id', 'store-id', {
        nom: 'Optique du Centre',
        adresse_ligne_1: '12 avenue Habib Bourguiba',
        adresse_ville: 'Tunis',
        options_verres: [
          {
            id: 'custom-123e4567-e89b-42d3-a456-426614174000',
            label: 'Verre amincissant',
            category: 'design',
            enabled: true,
            supplement: 18.5,
          },
        ],
      }),
    ).resolves.toEqual(after);

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
      'shop.update',
    );
    expect(tx.magasin.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'store-id' },
        data: expect.objectContaining({
          nom: 'Optique du Centre',
          options_verres: [
            {
              id: 'custom-123e4567-e89b-42d3-a456-426614174000',
              label: 'Verre amincissant',
              category: 'design',
              enabled: true,
              supplement: 18.5,
            },
          ],
        }),
      }),
    );
    expect(tx.adresse.update).toHaveBeenCalledWith({
      where: { id: 'address-id' },
      data: {
        ligne_1: '12 avenue Habib Bourguiba',
        ville: 'Tunis',
      },
    });
  });

  it('blocks verification until the official RNE integration is configured', async () => {
    const service = new StoresService(
      {} as PrismaService,
      {} as StoreAuthorizationService,
      {} as never,
      passwordHasher as never,
    );

    await expect(service.verifyRegistrationCode('RNE-123456')).rejects.toThrow(
      'La vérification auprès du RNE tunisien n’est pas encore configurée.',
    );
  });

  it.each([RoleMembre.EMPLOYE, RoleMembre.GERANT])(
    'does not allow %s to update store settings',
    async (role) => {
      const prisma = { $transaction: jest.fn() };
      const authorization = {
        requirePermission: jest.fn().mockResolvedValue({ role }),
      };
      const service = new StoresService(
        prisma as unknown as PrismaService,
        authorization as unknown as StoreAuthorizationService,
        { record: jest.fn() } as never,
        passwordHasher as never,
      );

      await expect(
        service.update('member-id', 'store-id', { description: 'Updated' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('rejects uploaded image data that does not match its declared type', async () => {
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        role: RoleMembre.PROPRIETAIRE,
      }),
    };
    const service = new StoresService(
      {} as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as never,
      passwordHasher as never,
    );

    await expect(
      service.uploadBrandingImage('owner-id', 'store-id', 'logo', {
        mimetype: 'image/png',
        buffer: Buffer.from('not an image'),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
      'shop.update',
    );
  });

  it('does not allow collaborators to upload store branding', async () => {
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        role: RoleMembre.EMPLOYE,
      }),
    };
    const service = new StoresService(
      {} as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as never,
      passwordHasher as never,
    );

    await expect(
      service.uploadBrandingImage('employee-id', 'store-id', 'logo', {
        mimetype: 'image/png',
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'employee-id',
      'store-id',
      'shop.update',
    );
  });

  it('lets an owner read their draft store through the management path', async () => {
    const store = { id: 'store-id', nom: 'Optique', slug: 'optique' };
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue(store) },
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        role: RoleMembre.PROPRIETAIRE,
      }),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.findForMember('owner-id', 'store-id'),
    ).resolves.toEqual(store);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'owner-id',
      'store-id',
      'shop.view',
    );
    expect(prisma.magasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'store-id',
          supprime_le: null,
          statut: { not: StatutMagasin.FERME },
        },
      }),
    );
  });

  it('creates the store and owner membership atomically', async () => {
    const store = { id: 'store-id', nom: 'Optique', slug: 'optique' };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      utilisateur: { findUnique: jest.fn().mockResolvedValue(null) },
      parametresPlateforme: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      magasin: {
        create: jest.fn().mockResolvedValue(store),
        findUniqueOrThrow: jest.fn().mockResolvedValue(store),
      },
      adresse: { create: jest.fn().mockResolvedValue({}) },
      membreMagasin: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {} as StoreAuthorizationService;
    const service = new StoresService(
      prisma as unknown as PrismaService,
      authorization,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
      passwordHasher as never,
    );

    await expect(
      service.create('owner-id', {
        nom: 'Optique',
        slug: 'optique',
        code_enregistrement: 'RNE-123456',
        adresse_ligne_1: '10 rue de la République',
        adresse_ville: 'Tunis',
      }),
    ).resolves.toEqual(store);

    expect(tx.magasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code_enregistrement: 'RNE-123456',
          statut: StatutMagasin.ACTIVE,
        }),
      }),
    );
    expect(tx.adresse.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        magasin_id: 'store-id',
        ligne_1: '10 rue de la République',
        ville: 'Tunis',
      }),
    });
    expect(tx.membreMagasin.create).toHaveBeenCalledWith({
      data: {
        magasin_id: 'store-id',
        utilisateur_id: 'owner-id',
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
        rejoint_le: expect.any(Date),
      },
    });
  });

  it('creates a shop without an RNE code while verification is bypassed', async () => {
    const store = { id: 'store-id', nom: 'Optique', slug: 'optique' };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      utilisateur: { findUnique: jest.fn().mockResolvedValue(null) },
      parametresPlateforme: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      magasin: {
        create: jest.fn().mockResolvedValue(store),
        findUniqueOrThrow: jest.fn().mockResolvedValue(store),
      },
      adresse: { create: jest.fn().mockResolvedValue({}) },
      membreMagasin: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.create('owner-id', {
        nom: 'Optique',
        adresse_ligne_1: '10 rue de la République',
        adresse_ville: 'Tunis',
      }),
    ).resolves.toEqual(store);
    expect(tx.magasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code_enregistrement: undefined,
          slug: expect.stringMatching(/^optique-[a-f0-9]{8}$/),
        }),
      }),
    );
  });

  it('rejects a second shop for an owner', async () => {
    const first = { id: 'store-1', nom: 'Optique 1', slug: 'optique-1' };
    const second = { id: 'store-2', nom: 'Optique 2', slug: 'optique-2' };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      utilisateur: { findUnique: jest.fn().mockResolvedValue(null) },
      parametresPlateforme: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      magasin: {
        create: jest
          .fn()
          .mockResolvedValueOnce(first)
          .mockResolvedValueOnce(second),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValueOnce(first)
          .mockResolvedValueOnce(second),
      },
      adresse: { create: jest.fn().mockResolvedValue({}) },
      membreMagasin: {
        count: jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
      {
        verifyRegistrationCode: jest.fn().mockResolvedValue({ verified: true }),
      } as never,
    );
    const shared = {
      code_enregistrement: 'RNE-123456',
      adresse_ligne_1: '10 rue de la République',
      adresse_ville: 'Tunis',
    };

    await expect(
      service.create('owner-id', {
        ...shared,
        nom: 'Optique 1',
        slug: 'optique-1',
      }),
    ).resolves.toEqual(first);
    await expect(
      service.create('owner-id', {
        ...shared,
        nom: 'Optique 2',
        slug: 'optique-2',
        code_enregistrement: 'RNE-654321',
      }),
    ).rejects.toMatchObject({ status: 409 });

    expect(tx.magasin.create).toHaveBeenCalledTimes(1);
    expect(tx.membreMagasin.create).toHaveBeenCalledTimes(1);
  });

  it('creates a vendor shop without waiting for application approval', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      utilisateur: { findUnique: jest.fn().mockResolvedValue(null) },
      parametresPlateforme: { findUnique: jest.fn().mockResolvedValue(null) },
      magasin: {
        create: jest.fn().mockResolvedValue({ id: 'store-id' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'store-id' }),
      },
      adresse: { create: jest.fn().mockResolvedValue({}) },
      membreMagasin: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.create('seller-id', {
        nom: 'Boutique',
        adresse_ligne_1: '10 rue de la République',
        adresse_ville: 'Tunis',
      }),
    ).resolves.toMatchObject({ id: 'store-id' });
    expect(tx.magasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statut: StatutMagasin.ACTIVE }),
      }),
    );
  });

  it('closes a shop without deleting its database record', async () => {
    const tx = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'store-id',
          statut: StatutMagasin.ACTIVE,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireMembership: jest.fn().mockResolvedValue({
        role: RoleMembre.PROPRIETAIRE,
      }),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(service.archive('owner-id', 'store-id')).resolves.toEqual({
      success: true,
    });

    expect(tx.magasin.update).toHaveBeenCalledWith({
      where: { id: 'store-id' },
      data: { statut: StatutMagasin.FERME },
    });
    expect(tx.magasin.update.mock.calls[0][0].data).not.toHaveProperty(
      'supprime_le',
    );
  });

  it('lists every owner store, including closed or soft-deleted stores', async () => {
    const closedAt = new Date();
    const prisma = {
      membreMagasin: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'owner-membership',
            magasin: {
              id: 'closed-store',
              nom: 'Optique fermée',
              slug: 'optique-fermee',
              statut: StatutMagasin.FERME,
              supprime_le: closedAt,
            },
          },
        ]),
      },
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(service.owned('owner-id')).resolves.toEqual({
      stores: [
        {
          membershipId: 'owner-membership',
          storeId: 'closed-store',
          store: {
            id: 'closed-store',
            nom: 'Optique fermée',
            slug: 'optique-fermee',
          },
          status: StatutMagasin.FERME,
          deletedAt: closedAt,
        },
      ],
    });
    expect(prisma.membreMagasin.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          utilisateur_id: 'owner-id',
          role: RoleMembre.PROPRIETAIRE,
        },
      }),
    );
  });

  it('reactivates a closed store and its owner membership in one transaction', async () => {
    const tx = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'owner-membership',
          statut: StatutAdhesion.ACTIVE,
          magasin: {
            id: 'store-id',
            nom: 'Optique',
            statut: StatutMagasin.FERME,
            supprime_le: null,
          },
        }),
        update: jest.fn(),
      },
      journalAudit: {
        findFirst: jest.fn().mockResolvedValue({
          action: 'store.archived',
          acteur_id: 'owner-id',
        }),
      },
      magasin: {
        update: jest.fn().mockResolvedValue({
          id: 'store-id',
          nom: 'Optique',
          slug: 'optique',
          statut: StatutMagasin.ACTIVE,
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      audit as never,
      passwordHasher as never,
    );

    await expect(service.reactivate('owner-id', 'store-id')).resolves.toMatchObject({
      id: 'store-id',
      statut: StatutMagasin.ACTIVE,
    });
    expect(tx.membreMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          utilisateur_id: 'owner-id',
          magasin_id: 'store-id',
          role: RoleMembre.PROPRIETAIRE,
        },
      }),
    );
    expect(tx.journalAudit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          action: { in: ['store.archived', 'store.status_changed'] },
        }),
      }),
    );
    expect(tx.magasin.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'store-id' },
        data: { statut: StatutMagasin.ACTIVE, supprime_le: null },
      }),
    );
    expect(audit.record).toHaveBeenCalled();
  });

  it.each([
    ['collaborator', 'employee-id'],
    ['owner of another store', 'other-owner-id'],
  ])('does not allow an %s to reactivate this store', async (_label, actorId) => {
    const tx = {
      membreMagasin: { findFirst: jest.fn().mockResolvedValue(null) },
      journalAudit: { findFirst: jest.fn() },
      magasin: { update: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(service.reactivate(actorId, 'store-id')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(tx.membreMagasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          utilisateur_id: actorId,
          magasin_id: 'store-id',
          role: RoleMembre.PROPRIETAIRE,
        },
      }),
    );
    expect(tx.magasin.update).not.toHaveBeenCalled();
  });

  it('does not let a different owner reverse the owner who closed the store', async () => {
    const tx = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'other-owner-membership',
          statut: StatutAdhesion.ACTIVE,
          magasin: {
            id: 'store-id',
            nom: 'Optique',
            statut: StatutMagasin.FERME,
            supprime_le: null,
          },
        }),
      },
      journalAudit: {
        findFirst: jest.fn().mockResolvedValue({
          action: 'store.archived',
          acteur_id: 'original-owner-id',
        }),
      },
      magasin: { update: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.reactivate('other-owner-id', 'store-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.magasin.update).not.toHaveBeenCalled();
  });

  it.each([
    ['suspended by an administrator', StatutMagasin.SUSPENDU, null],
    [
      'closed by an administrator',
      StatutMagasin.FERME,
      { action: 'store.status_changed', acteur_id: 'admin-id' },
    ],
  ])('refuses a store %s', async (_label, status, latestStatusChange) => {
    const tx = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'owner-membership',
          statut: StatutAdhesion.ACTIVE,
          magasin: {
            id: 'store-id',
            nom: 'Optique',
            statut: status,
            supprime_le: null,
          },
        }),
      },
      journalAudit: {
        findFirst: jest.fn().mockResolvedValue(latestStatusChange),
      },
      magasin: { update: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(service.reactivate('owner-id', 'store-id')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(tx.magasin.update).not.toHaveBeenCalled();
  });

  it('prevents removal of the last active owner while holding the store lock', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'store-id' }]),
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'owner-membership',
          utilisateur_id: 'owner-id',
          role: RoleMembre.PROPRIETAIRE,
          statut: StatutAdhesion.ACTIVE,
        }),
        count: jest.fn().mockResolvedValue(1),
        delete: jest.fn(),
      },
    };
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'owner-membership',
          utilisateur_id: 'owner-id',
          role: RoleMembre.PROPRIETAIRE,
        }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
        requireActiveMembership: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
      } as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.removeMember('owner-id', 'store-id', 'owner-membership'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.membreMagasin.delete).not.toHaveBeenCalled();
  });

  it('allows an invited user to accept without already being an active member', async () => {
    const tx = {
      membreMagasin: {
        update: jest.fn().mockResolvedValue({
          id: 'member-id',
          role: RoleMembre.EMPLOYE,
          statut: StatutAdhesion.ACTIVE,
          invite_le: new Date('2026-01-01T00:00:00.000Z'),
          rejoint_le: new Date('2026-11-10T00:00:00.000Z'),
        }),
      },
    };
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'member-id',
          utilisateur_id: 'employee-id',
          role: RoleMembre.EMPLOYE,
          statut: StatutAdhesion.INVITE,
        }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const authorization = {
      requireActiveMembership: jest.fn(),
    };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      audit as never,
      passwordHasher as never,
    );

    await expect(
      service.updateMember('employee-id', 'store-id', 'member-id', {
        statut: StatutAdhesion.ACTIVE,
      }),
    ).resolves.toMatchObject({ statut: StatutAdhesion.ACTIVE });
    expect(authorization.requireActiveMembership).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'employee.status_changed' }),
    );
  });

  it('creates an employee account with custom permissions atomically', async () => {
    const employee = {
      id: 'employee-id',
      prenom: 'Sam',
      nom: 'Optician',
      email: 'employee@example.com',
    };
    const member = {
      id: 'member-id',
      role: RoleMembre.EMPLOYE,
      statut: StatutAdhesion.ACTIVE,
      rejoint_le: new Date('2026-11-10T00:00:00.000Z'),
      utilisateur: employee,
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      magasin: {
        findUnique: jest.fn().mockResolvedValue({
          plateforme_abonnement: { plan: { max_employes: 5 } },
        }),
      },
      utilisateur: { create: jest.fn().mockResolvedValue(employee) },
      membreMagasin: {
        create: jest.fn().mockResolvedValue(member),
        count: jest.fn().mockResolvedValue(0),
      },
      permissionMembreMagasin: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
    };
    const prisma = {
      utilisateur: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const clerkIdentity = {
      createEmployeeIdentity: jest
        .fn()
        .mockResolvedValue({ clerkUserId: 'clerk-id' }),
      deleteIdentity: jest.fn().mockResolvedValue(undefined),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
        requireActiveMembership: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
        effectivePermissions: jest
          .fn()
          .mockReturnValue(
            new Set(STORE_PERMISSION_CATALOG.map(({ code }) => code)),
          ),
      } as unknown as StoreAuthorizationService,
      audit as never,
      passwordHasher as never,
      undefined,
      clerkIdentity as never,
    );

    await expect(
      service.createEmployee('owner-id', 'store-id', {
        prenom: 'Sam',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: 'a-secure-temp-password',
        role: RoleMembre.EMPLOYE,
        preset: 'read_only',
        overrides: [{ code: 'inventory.adjust_stock', allowed: true }],
      }),
    ).resolves.toMatchObject({
      id: 'member-id',
      statut: StatutAdhesion.ACTIVE,
    });

    expect(tx.utilisateur.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'employee@example.com',
          clerk_user_id: 'clerk-id',
          empreinte_mot_de_passe: 'hashed-temporary-password',
          doit_changer_mot_de_passe: true,
          statut: 'ACTIVE',
        }),
      }),
    );

    expect(tx.membreMagasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          permission_preset: 'read_only',
          permissions_modifie_par: 'owner-id',
          permissions_modifie_le: expect.any(Date),
          statut: StatutAdhesion.ACTIVE,
          rejoint_le: expect.any(Date),
        }),
      }),
    );
    expect(tx.permissionMembreMagasin.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          membre_magasin_id: 'member-id',
          code: 'inventory.adjust_stock',
          autorise: true,
          modifie_par: 'owner-id',
        }),
      ]),
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'employee.created',
        after: expect.objectContaining({
          permissionOverrides: [
            { code: 'inventory.adjust_stock', allowed: true },
          ],
        }),
      }),
    );
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(
      'a-secure-temp-password',
    );
    expect(clerkIdentity.createEmployeeIdentity).toHaveBeenCalledWith({
      email: 'employee@example.com',
      password: 'a-secure-temp-password',
      firstName: 'Sam',
      lastName: 'Optician',
    });
    expect(clerkIdentity.deleteIdentity).not.toHaveBeenCalled();
  });

  it('rejects assigning a role higher than the actor role', async () => {
    const service = new StoresService(
      {} as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.OPTICIEN,
        }),
        effectivePermissions: jest
          .fn()
          .mockReturnValue(
            new Set(STORE_PERMISSION_CATALOG.map(({ code }) => code)),
          ),
      } as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.createEmployee('manager-id', 'store-id', {
        prenom: 'Sam',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: 'a-secure-temp-password',
        role: RoleMembre.GERANT,
        preset: 'read_only',
        overrides: [],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects permissions the actor does not possess', async () => {
    const service = new StoresService(
      {} as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.GERANT,
        }),
        effectivePermissions: jest
          .fn()
          .mockReturnValue(new Set(['employees.create', 'inventory.view'])),
      } as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.createEmployee('manager-id', 'store-id', {
        prenom: 'Sam',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: 'a-secure-temp-password',
        role: RoleMembre.EMPLOYE,
        preset: 'custom',
        overrides: [{ code: 'orders.cancel', allowed: true }],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects assigning sensitive permissions even when the owner requests them', async () => {
    const service = new StoresService(
      {} as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
        effectivePermissions: jest
          .fn()
          .mockReturnValue(
            new Set(STORE_PERMISSION_CATALOG.map(({ code }) => code)),
          ),
      } as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.createEmployee('owner-id', 'store-id', {
        prenom: 'Sam',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: 'a-secure-temp-password',
        role: RoleMembre.EMPLOYE,
        preset: 'custom',
        overrides: [{ code: 'transactions.view', allowed: true }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces the store plan employee limit and compensates the Clerk account', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      magasin: {
        findUnique: jest.fn().mockResolvedValue({
          plateforme_abonnement: { plan: { max_employes: 1 } },
        }),
      },
      membreMagasin: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn(),
      },
      utilisateur: { create: jest.fn() },
    };
    const clerkIdentity = {
      createEmployeeIdentity: jest
        .fn()
        .mockResolvedValue({ clerkUserId: 'clerk-id' }),
      deleteIdentity: jest.fn().mockResolvedValue(undefined),
    };
    const prisma = {
      utilisateur: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as unknown as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
        effectivePermissions: jest
          .fn()
          .mockReturnValue(
            new Set(STORE_PERMISSION_CATALOG.map(({ code }) => code)),
          ),
      } as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
      undefined,
      clerkIdentity as never,
    );

    await expect(
      service.createEmployee('owner-id', 'store-id', {
        prenom: 'Sam',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: 'a-secure-temp-password',
        role: RoleMembre.EMPLOYE,
        preset: 'read_only',
        overrides: [],
      }),
    ).rejects.toThrow('La limite de 1 employé de votre offre est atteinte.');

    expect(tx.membreMagasin.count).toHaveBeenCalledWith({
      where: {
        magasin_id: 'store-id',
        role: { not: RoleMembre.PROPRIETAIRE },
        statut: { not: StatutAdhesion.RETIRE },
      },
    });
    expect(tx.utilisateur.create).not.toHaveBeenCalled();
    expect(clerkIdentity.deleteIdentity).toHaveBeenCalledWith('clerk-id');
  });

  it('rejects whitespace-only employee names and temporary passwords', async () => {
    const service = new StoresService(
      {} as PrismaService,
      {
        requirePermission: jest.fn().mockResolvedValue({
          role: RoleMembre.PROPRIETAIRE,
        }),
        effectivePermissions: jest
          .fn()
          .mockReturnValue(
            new Set(STORE_PERMISSION_CATALOG.map(({ code }) => code)),
          ),
      } as unknown as StoreAuthorizationService,
      { record: jest.fn() } as never,
      passwordHasher as never,
    );

    await expect(
      service.createEmployee('owner-id', 'store-id', {
        prenom: ' ',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: 'a-secure-temp-password',
        role: RoleMembre.EMPLOYE,
        preset: 'read_only',
        overrides: [],
      }),
    ).rejects.toThrow('Le nom de l’employé est obligatoire.');

    await expect(
      service.createEmployee('owner-id', 'store-id', {
        prenom: 'Sam',
        nom: 'Optician',
        email: 'employee@example.com',
        temporaryPassword: '            ',
        role: RoleMembre.EMPLOYE,
        preset: 'read_only',
        overrides: [],
      }),
    ).rejects.toThrow(
      'Le mot de passe temporaire doit comporter au moins 12 caractères.',
    );
  });
});
