import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
} from '@nestjs/common';
import {
  EtapeInscription,
  ModeInscription,
  PeriodeOffreVendeur,
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutAdhesion,
  StatutOffreVendeur,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SellerPlansService } from './seller-plans.service';

const registrationId = 'c0a80101-0000-4000-8000-000000000001';
const planId = 'c0a80101-0000-4000-8000-000000000002';
const addonId = 'c0a80101-0000-4000-8000-000000000003';
const registrationToken = 'seller-signup-token';

function registration(etape = EtapeInscription.VENDEUR) {
  return {
    id: registrationId,
    role: RolePlateforme.VENDEUR,
    mode_inscription: ModeInscription.EMAIL,
    email_verifie_le: new Date(),
    telephone: '+21620123456',
    telephone_verifie_le: null,
    etape,
    modifie_le: new Date(),
  };
}

function proOffer() {
  return {
    id: planId,
    nom: 'Pro',
    description: 'Vente avec stock.',
    prix: new Prisma.Decimal(100),
    periode: PeriodeOffreVendeur.MENSUEL,
    badge: null,
    ordre: 1,
    statut: StatutOffreVendeur.ACTIVE,
    features: {
      glasses_sales: true,
      stock_management: true,
      ai_assistant: false,
    },
    options: [
      {
        id: addonId,
        nom: 'Assistant IA',
        prix: new Prisma.Decimal(50),
        feature_key: 'ai_assistant',
        ordre: 0,
        actif: true,
      },
    ],
  };
}

describe('SellerPlansService', () => {
  const previousPhoneVerification = process.env.PHONE_VERIFICATION_ENABLED;
  const previousEmailVerification = process.env.EMAIL_VERIFICATION_REQUIRED;
  const previousDraftTtl = process.env.REGISTRATION_DRAFT_TTL_HOURS;

  beforeEach(() => {
    delete process.env.PHONE_VERIFICATION_ENABLED;
    delete process.env.EMAIL_VERIFICATION_REQUIRED;
    delete process.env.REGISTRATION_DRAFT_TTL_HOURS;
  });

  afterAll(() => {
    if (previousPhoneVerification === undefined) {
      delete process.env.PHONE_VERIFICATION_ENABLED;
    } else {
      process.env.PHONE_VERIFICATION_ENABLED = previousPhoneVerification;
    }
    if (previousEmailVerification === undefined) {
      delete process.env.EMAIL_VERIFICATION_REQUIRED;
    } else {
      process.env.EMAIL_VERIFICATION_REQUIRED = previousEmailVerification;
    }
    if (previousDraftTtl === undefined) {
      delete process.env.REGISTRATION_DRAFT_TTL_HOURS;
    } else {
      process.env.REGISTRATION_DRAFT_TTL_HOURS = previousDraftTtl;
    }
  });

  it('saves the selected plan, optional add-on, feature set and prices to the draft', async () => {
    const update = jest.fn().mockResolvedValue({});
    const prisma = {
      inscriptionEnCours: {
        findFirst: jest.fn().mockResolvedValue(registration()),
        update,
      },
      offreVendeur: {
        findFirst: jest.fn().mockResolvedValue(proOffer()),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.selectSignupOffer(registrationId, registrationToken, {
        planId,
        addonIds: [addonId],
      }),
    ).resolves.toMatchObject({
      planName: 'Pro',
      price: 100,
      totalPrice: 150,
      billingPeriod: PeriodeOffreVendeur.MENSUEL,
      features: {
        glasses_sales: true,
        stock_management: true,
        ai_assistant: true,
      },
      addons: [{ id: addonId, name: 'Assistant IA', price: 50 }],
    });

    expect(prisma.inscriptionEnCours.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: registrationId,
          jeton_hash: createHash('sha256')
            .update(registrationToken)
            .digest('hex'),
        },
      }),
    );
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: registrationId },
        data: expect.objectContaining({
          offre_vendeur_id: planId,
          etape: EtapeInscription.OFFRE,
          offre_vendeur_snapshot: expect.objectContaining({
            totalPrice: 150,
          }),
        }),
      }),
    );
  });

  it('resumes offer selection from an existing vendor draft and lists active plans', async () => {
    const update = jest.fn().mockResolvedValue({});
    const prisma = {
      inscriptionEnCours: {
        findFirst: jest.fn().mockResolvedValue(registration()),
        update,
      },
      offreVendeur: {
        findMany: jest.fn().mockResolvedValue([proOffer()]),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.signupOffers(registrationId, registrationToken),
    ).resolves.toMatchObject([{ id: planId, name: 'Pro', price: 100 }]);
    expect(update).toHaveBeenCalledWith({
      where: { id: registrationId },
      data: { etape: EtapeInscription.OFFRE },
    });
  });

  it('allows unverified email seller drafts to access offers when email verification is disabled', async () => {
    const savedRegistration = {
      ...registration(),
      email_verifie_le: null,
    };
    const prisma = {
      inscriptionEnCours: {
        findFirst: jest.fn().mockResolvedValue(savedRegistration),
        update: jest.fn().mockResolvedValue({}),
      },
      offreVendeur: {
        findMany: jest.fn().mockResolvedValue([proOffer()]),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.signupOffers(registrationId, registrationToken),
    ).resolves.toMatchObject([{ id: planId, name: 'Pro' }]);
  });

  it('does not expose seller offers to a client signup draft', async () => {
    const prisma = {
      inscriptionEnCours: {
        findFirst: jest.fn().mockResolvedValue({
          ...registration(),
          role: RolePlateforme.CLIENT,
        }),
      },
      offreVendeur: { findMany: jest.fn() },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.signupOffers(registrationId, registrationToken),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.offreVendeur.findMany).not.toHaveBeenCalled();
  });

  it('lists active offers only for an active store owner', async () => {
    const prisma = {
      membreMagasin: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ id: 'owner-membership' })
          .mockResolvedValueOnce(null),
      },
      offreVendeur: { findMany: jest.fn().mockResolvedValue([proOffer()]) },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(service.availableOffers('seller-id')).resolves.toMatchObject([
      {
        id: planId,
        features: {
          glasses_sales: true,
          stock_management: true,
        },
      },
    ]);

    await expect(
      service.availableOffers('employee-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.offreVendeur.findMany).toHaveBeenCalledTimes(1);
  });

  it('immediately updates a vendor plan and always enables glasses sales', async () => {
    const update = jest.fn().mockResolvedValue({});
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const transaction = {
      utilisateur: { update },
      membreMagasin: {
        findMany: jest.fn().mockResolvedValue([{ magasin_id: 'store-id' }]),
      },
      magasin: { updateMany },
    };
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'owner-membership' }),
      },
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({ role: RolePlateforme.VENDEUR }),
      },
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => unknown) => callback(transaction),
      ),
      offreVendeur: {
        findFirst: jest.fn().mockResolvedValue({
          ...proOffer(),
          features: {
            glasses_sales: false,
            stock_management: true,
            ai_assistant: false,
          },
        }),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.selectMyOffer('seller-id', { planId, addonIds: [] }),
    ).resolves.toMatchObject({
      planId,
      features: {
        glasses_sales: true,
        stock_management: true,
        ai_assistant: false,
      },
    });
    expect(transaction.membreMagasin.findMany).toHaveBeenCalledWith({
      where: {
        utilisateur_id: 'seller-id',
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
      },
      select: { magasin_id: true },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'seller-id' },
        data: expect.objectContaining({
          offre_vendeur_id: planId,
          offre_vendeur_snapshot: expect.objectContaining({
            features: expect.objectContaining({ glasses_sales: true }),
          }),
        }),
      }),
    );
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['store-id'] } },
        data: expect.objectContaining({
          offre_vendeur_id: planId,
          offre_vendeur_snapshot: expect.objectContaining({
            features: expect.objectContaining({ glasses_sales: true }),
          }),
        }),
      }),
    );
  });

  it('expires a seller draft before loading its offers', async () => {
    process.env.REGISTRATION_DRAFT_TTL_HOURS = '1';
    const prisma = {
      inscriptionEnCours: {
        findFirst: jest.fn().mockResolvedValue({
          ...registration(),
          modifie_le: new Date(Date.now() - 2 * 60 * 60 * 1000),
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      offreVendeur: { findMany: jest.fn() },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.signupOffers(registrationId, registrationToken),
    ).rejects.toBeInstanceOf(GoneException);
    expect(prisma.inscriptionEnCours.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: registrationId,
          modifie_le: { lte: expect.any(Date) },
        },
      }),
    );
    expect(prisma.offreVendeur.findMany).not.toHaveBeenCalled();
  });

  it('rejects selecting an add-on that is not attached to the chosen plan', async () => {
    const prisma = {
      inscriptionEnCours: {
        findFirst: jest.fn().mockResolvedValue(registration()),
      },
      offreVendeur: {
        findFirst: jest.fn().mockResolvedValue(proOffer()),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.selectSignupOffer(registrationId, registrationToken, {
        planId,
        addonIds: ['c0a80101-0000-4000-8000-000000000004'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reads the seller snapshot independently from later catalog changes', async () => {
    const snapshot = {
      planId,
      planName: 'Pro',
      price: 100,
      billingPeriod: PeriodeOffreVendeur.MENSUEL,
      features: {
        glasses_sales: true,
        stock_management: true,
        ai_assistant: true,
      },
      addons: [
        {
          id: addonId,
          name: 'Assistant IA',
          price: 50,
          featureKey: 'ai_assistant',
        },
      ],
      totalPrice: 150,
      currency: 'DT',
    };
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'owner-membership' }),
      },
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({
          role: RolePlateforme.VENDEUR,
          offre_vendeur_snapshot: snapshot,
        }),
      },
      offreVendeur: { findUnique: jest.fn() },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(service.myOffer('seller-id')).resolves.toEqual(snapshot);
    expect(prisma.offreVendeur.findUnique).not.toHaveBeenCalled();
  });

  it('does not expose a store offer to users without active membership', async () => {
    const prisma = {
      membreMagasin: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.storeOffer('other-user', 'store-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledTimes(1);
  });

  it('reads the offer snapshot attached to the store, not its owner user', async () => {
    const snapshot = {
      planId,
      planName: 'Pro',
      features: { stock_management: true },
    };
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership-id',
          role: RoleMembre.PROPRIETAIRE,
        }),
      },
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          offre_vendeur_snapshot: snapshot,
        }),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(service.storeOffer('member-id', 'store-id')).resolves.toEqual(
      snapshot,
    );
    expect(prisma.magasin.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'store-id',
          statut: 'ACTIVE',
          supprime_le: null,
        },
        select: { offre_vendeur_snapshot: true },
      }),
    );
  });

  it('does not expose a store offer to an active collaborator', async () => {
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      magasin: { findFirst: jest.fn() },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.storeOffer('employee-id', 'store-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.magasin.findFirst).not.toHaveBeenCalled();
  });

  it('selects a store offer only for its active owner', async () => {
    const update = jest.fn().mockResolvedValue({});
    const prisma = {
      membreMagasin: {
        findFirst: jest.fn().mockResolvedValue({ id: 'membership-id' }),
      },
      offreVendeur: {
        findFirst: jest.fn().mockResolvedValue(proOffer()),
      },
      magasin: { update },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);

    await expect(
      service.selectStoreOffer('owner-id', 'store-id', {
        planId,
        addonIds: [addonId],
      }),
    ).resolves.toMatchObject({
      planName: 'Pro',
      features: { stock_management: true, ai_assistant: true },
    });
    expect(prisma.membreMagasin.findFirst).toHaveBeenCalledWith({
      where: {
        utilisateur_id: 'owner-id',
        magasin_id: 'store-id',
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
        magasin: {
          is: { statut: 'ACTIVE', supprime_le: null },
        },
      },
      select: { id: true },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'store-id' },
        data: expect.objectContaining({
          offre_vendeur_id: planId,
          offre_vendeur_snapshot: expect.objectContaining({
            features: expect.objectContaining({ ai_assistant: true }),
          }),
        }),
      }),
    );

    prisma.membreMagasin.findFirst.mockResolvedValue(null);
    await expect(
      service.selectStoreOffer('employee-id', 'store-id', {
        planId,
        addonIds: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.offreVendeur.findFirst).toHaveBeenCalledTimes(1);
  });

  it('validates server-side prices, periods, and case-insensitive plan names', async () => {
    const prisma = {
      offreVendeur: {
        findFirst: jest.fn().mockResolvedValue({ id: planId }),
      },
    };
    const service = new SellerPlansService(prisma as unknown as PrismaService);
    const validPlan = {
      name: 'PRO',
      description: null,
      price: 100,
      billingPeriod: 'MENSUEL',
      badge: null,
      displayOrder: 1,
      status: 'ACTIVE',
      features: { glasses_sales: true, stock_management: true },
      addons: [],
    };

    await expect(
      service.createPlan({ ...validPlan, price: -1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createPlan({ ...validPlan, billingPeriod: 'WEEKLY' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.createPlan(validPlan)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.offreVendeur.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { nom_normalise: 'pro' },
      }),
    );
  });
});
