import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CanalCodeVerification,
  EtapeInscription,
  ModeInscription,
  Prisma,
  RolePlateforme,
  StatutUtilisateur,
} from '@prisma/client';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordHasher } from './password-hasher.service';
import { JwtTokenService } from './jwt-token.service';
import { ClerkIdentityService } from './clerk-identity.service';
import { RegistrationService } from './registration.service';
import { VerificationDeliveryService } from './verification-delivery.service';

const SECRET = 'registration-test-secret';
const REGISTRATION_ID = 'f7a8a664-3e52-4b79-92f6-b715c4892a78';
const REGISTRATION_TOKEN = 'registration-token-for-test';

function codeHash(code: string) {
  return createHmac('sha256', SECRET).update(code).digest('hex');
}

function makeHarness({
  existingUser = null,
  savedCode = null,
  registration = null,
  clerkIdentity,
}: {
  existingUser?: { id: string } | null;
  savedCode?: Record<string, unknown> | null;
  registration?: Record<string, unknown> | null;
  clerkIdentity?: {
    verifySessionToken: jest.Mock;
    getVerifiedProfile: jest.Mock;
  };
} = {}) {
  let deliveredEmailCode = '';
  const quotaFindUnique = jest.fn().mockResolvedValue(null);
  const quotaCreate = jest.fn().mockResolvedValue({});
  const quotaUpdate = jest.fn().mockResolvedValue({});
  const defaultRegistration = {
    id: REGISTRATION_ID,
    role: RolePlateforme.CLIENT,
    prenom: 'Lun',
    nom: 'User',
    email: 'lun.user@example.test',
    telephone: '+21620123456',
    clerk_user_id: null,
    mode_inscription: ModeInscription.EMAIL,
    email_verifie_le: null,
    telephone_verifie_le: null,
    empreinte_mot_de_passe: 'password-hash',
    etape: EtapeInscription.EMAIL,
    modifie_le: new Date(),
  };
  const savedRegistration = registration
    ? { ...defaultRegistration, ...registration }
    : defaultRegistration;
  const transaction = {
    utilisateur: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({ id: 'created-user', ...data }),
      ),
    },
    inscriptionEnCours: { delete: jest.fn().mockResolvedValue({}) },
    magasin: { create: jest.fn().mockResolvedValue({ id: 'created-store' }) },
    adresse: { create: jest.fn().mockResolvedValue({}) },
    membreMagasin: { create: jest.fn().mockResolvedValue({}) },
    demandeVendeur: { create: jest.fn().mockResolvedValue({}) },
    limiteEnvoiCode: {
      findUnique: quotaFindUnique,
      create: quotaCreate,
      update: quotaUpdate,
    },
  };
  const prisma = {
    utilisateur: {
      findFirst: jest.fn().mockResolvedValue(existingUser),
    },
    inscriptionEnCours: {
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({ ...defaultRegistration, ...data }),
      ),
      findFirst: jest.fn().mockResolvedValue(savedRegistration),
      update: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({ ...savedRegistration, ...data }),
      ),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    codeVerification: {
      findUnique: jest.fn().mockResolvedValue(savedCode),
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn((callback: (transaction: unknown) => unknown) =>
      callback(transaction),
    ),
  };
  const delivery = {
    sendEmailCode: jest.fn().mockImplementation((_email: string, code: string) => {
      deliveredEmailCode = code;
      return Promise.resolve();
    }),
    sendSmsCode: jest.fn().mockResolvedValue(undefined),
  };
  const service = new RegistrationService(
    prisma as unknown as PrismaService,
    { hash: jest.fn().mockResolvedValue('password-hash') } as unknown as PasswordHasher,
    { issue: jest.fn().mockReturnValue('access-token') } as unknown as JwtTokenService,
    (clerkIdentity ?? {}) as unknown as ClerkIdentityService,
    delivery as unknown as VerificationDeliveryService,
  );
  return {
    service,
    prisma,
    delivery,
    quotaFindUnique,
    transaction,
    getDeliveredEmailCode: () => deliveredEmailCode,
  };
}

describe('RegistrationService', () => {
  const originalSecret = process.env.VERIFICATION_CODE_SECRET;
  const originalEmailVerification = process.env.EMAIL_VERIFICATION_REQUIRED;
  const originalPhoneVerification = process.env.PHONE_VERIFICATION_ENABLED;
  const originalDraftTtl = process.env.REGISTRATION_DRAFT_TTL_HOURS;

  beforeEach(() => {
    process.env.VERIFICATION_CODE_SECRET = SECRET;
    process.env.EMAIL_VERIFICATION_REQUIRED = 'true';
    delete process.env.PHONE_VERIFICATION_ENABLED;
    delete process.env.REGISTRATION_DRAFT_TTL_HOURS;
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.VERIFICATION_CODE_SECRET;
    } else {
      process.env.VERIFICATION_CODE_SECRET = originalSecret;
    }
    if (originalEmailVerification === undefined) {
      delete process.env.EMAIL_VERIFICATION_REQUIRED;
    } else {
      process.env.EMAIL_VERIFICATION_REQUIRED = originalEmailVerification;
    }
    if (originalPhoneVerification === undefined) {
      delete process.env.PHONE_VERIFICATION_ENABLED;
    } else {
      process.env.PHONE_VERIFICATION_ENABLED = originalPhoneVerification;
    }
    if (originalDraftTtl === undefined) {
      delete process.env.REGISTRATION_DRAFT_TTL_HOURS;
    } else {
      process.env.REGISTRATION_DRAFT_TTL_HOURS = originalDraftTtl;
    }
  });

  it.each([
    ['client', RolePlateforme.CLIENT],
    ['vendeur', RolePlateforme.VENDEUR],
  ])('accepts the public role %s and sends a hashed e-mail code', async (role, platformRole) => {
    const { service, prisma, delivery, quotaFindUnique, getDeliveredEmailCode } = makeHarness();

    const result = await service.startEmailRegistration(
      {
        role,
        prenom: 'Lun',
        nom: 'User',
        email: 'Lun.User@example.test',
        telephone: '+21620123456',
        password: 'a-secure-password-27',
      },
      '127.0.0.1',
    );

    expect(result).toMatchObject({
      nextStep: 'EMAIL',
      retryAfterSeconds: 60,
      phoneVerificationRequired: false,
    });
    expect(prisma.inscriptionEnCours.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          role: platformRole,
          email: 'lun.user@example.test',
        }),
      }),
    );
    expect(prisma.inscriptionEnCours.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { modifie_le: { lte: expect.any(Date) } },
      }),
    );
    expect(getDeliveredEmailCode()).toMatch(/^\d{6}$/);
    expect(delivery.sendEmailCode).toHaveBeenCalledWith(
      'lun.user@example.test',
      getDeliveredEmailCode(),
    );
    const savedCode = prisma.codeVerification.upsert.mock.calls[0][0].create;
    expect(savedCode.empreinte_code).toBe(codeHash(getDeliveredEmailCode()));
    expect(savedCode.empreinte_code).not.toBe(getDeliveredEmailCode());
    expect(savedCode.expire_le.getTime() - savedCode.envoye_le.getTime()).toBe(
      10 * 60 * 1000,
    );
    expect(quotaFindUnique).toHaveBeenCalledTimes(3);
  });

  it('exposes email verification as an opt-in setting, defaulting to false', () => {
    const { service } = makeHarness();
    delete process.env.EMAIL_VERIFICATION_REQUIRED;
    expect(service.signupConfiguration()).toEqual({
      emailVerificationRequired: false,
    });
    process.env.EMAIL_VERIFICATION_REQUIRED = 'true';
    expect(service.signupConfiguration()).toEqual({
      emailVerificationRequired: true,
    });
  });

  it('rejects malformed e-mail addresses before creating a draft', async () => {
    const { service, prisma, delivery } = makeHarness();

    await expect(
      service.startEmailRegistration(
        {
          role: 'client',
          prenom: 'Lun',
          nom: 'User',
          email: 'lun..user@example..test',
          telephone: '+21620123456',
          password: 'a-secure-password-27',
        },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.inscriptionEnCours.create).not.toHaveBeenCalled();
    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
  });

  it('creates email clients without sending a code or marking their email verified', async () => {
    process.env.EMAIL_VERIFICATION_REQUIRED = 'false';
    const { service, delivery, prisma, quotaFindUnique } = makeHarness();

    const result = await service.startEmailRegistration(
      {
        role: 'client',
        prenom: 'Lun',
        nom: 'User',
        email: '  Lun.User@Example.Test ',
        telephone: '+21620123456',
        password: 'a-secure-password-27',
      },
      '127.0.0.1',
    );

    expect(result).toMatchObject({
      result: 'ACTIVE',
      user: {
        id: 'created-user',
        role: RolePlateforme.CLIENT,
        mode_inscription: ModeInscription.EMAIL,
        statut: 'ACTIVE',
      },
    });
    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
    expect(prisma.inscriptionEnCours.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'lun.user@example.test',
          mode_inscription: ModeInscription.EMAIL,
          etape: EtapeInscription.DETAILS,
        }),
      }),
    );
    expect(
      prisma.inscriptionEnCours.create.mock.calls[0][0].data.email_verifie_le,
    ).toBeUndefined();
    expect(quotaFindUnique).not.toHaveBeenCalled();
  });

  it('starts email seller drafts at shop details without sending a code', async () => {
    process.env.EMAIL_VERIFICATION_REQUIRED = 'false';
    const { service, delivery, quotaFindUnique } = makeHarness();

    const result = await service.startEmailRegistration(
      {
        role: 'vendeur',
        prenom: 'Lun',
        nom: 'User',
        email: 'lun.user@example.test',
        telephone: '+21620123456',
        password: 'a-secure-password-27',
      },
      '127.0.0.1',
    );

    expect(result).toMatchObject({
      nextStep: 'VENDEUR',
      registration: {
        step: EtapeInscription.VENDEUR,
        emailVerifie: false,
      },
    });
    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
  });

  it('keeps phone verification independent when email verification is disabled', async () => {
    process.env.EMAIL_VERIFICATION_REQUIRED = 'false';
    process.env.PHONE_VERIFICATION_ENABLED = 'true';
    const { service, delivery, quotaFindUnique } = makeHarness();

    const result = await service.startEmailRegistration(
      {
        role: 'client',
        prenom: 'Lun',
        nom: 'User',
        email: 'lun.user@example.test',
        telephone: '+21620123456',
        password: 'a-secure-password-27',
      },
      '127.0.0.1',
    );

    expect(result).toMatchObject({
      nextStep: 'SMS',
      registration: { emailVerifie: false, step: EtapeInscription.TELEPHONE },
    });
    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
    expect(delivery.sendSmsCode).toHaveBeenCalledWith(
      '+21620123456',
      expect.stringMatching(/^\d{6}$/),
    );
    expect(quotaFindUnique).toHaveBeenCalledTimes(3);
  });

  it('resumes old e-mail-code drafts without marking their e-mail verified', async () => {
    process.env.EMAIL_VERIFICATION_REQUIRED = 'false';
    const { service, delivery, prisma } = makeHarness({
      registration: {
        role: RolePlateforme.VENDEUR,
        mode_inscription: ModeInscription.EMAIL,
        email_verifie_le: null,
        etape: EtapeInscription.EMAIL,
      },
    });

    await expect(
      service.continueRegistration(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        '127.0.0.1',
      ),
    ).resolves.toMatchObject({
      nextStep: 'VENDEUR',
      registration: {
        emailVerifie: false,
        step: EtapeInscription.VENDEUR,
      },
    });
    expect(prisma.inscriptionEnCours.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { etape: EtapeInscription.VENDEUR },
      }),
    );
    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
  });

  it('rejects all signup roles except client and vendeur', async () => {
    const { service, prisma } = makeHarness();

    await expect(
      service.startEmailRegistration(
        {
          role: 'OPTICIEN',
          prenom: 'Lun',
          nom: 'User',
          email: 'lun.user@example.test',
          telephone: '+21620123456',
          password: 'a-secure-password-27',
        },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.utilisateur.findFirst).not.toHaveBeenCalled();
    expect(prisma.inscriptionEnCours.create).not.toHaveBeenCalled();
  });

  it('resumes a seller draft at its saved offer selection', async () => {
    const snapshot = {
      planId: 'plan-id',
      planName: 'Pro',
      price: 100,
      billingPeriod: 'MENSUEL',
      features: { glasses_sales: true, stock_management: true },
      addons: [],
      totalPrice: 100,
      currency: 'DT',
    };
    const { service } = makeHarness({
      registration: {
        id: REGISTRATION_ID,
        role: RolePlateforme.VENDEUR,
        prenom: 'Lun',
        nom: 'User',
        email: 'lun.user@example.test',
        telephone: '+21620123456',
        clerk_user_id: null,
        email_verifie_le: new Date(),
        telephone_verifie_le: null,
        empreinte_mot_de_passe: 'password-hash',
        offre_vendeur_id: 'plan-id',
        offre_vendeur_snapshot: snapshot,
        etape: EtapeInscription.OFFRE,
      },
    });

    await expect(
      service.getRegistration(REGISTRATION_ID, REGISTRATION_TOKEN),
    ).resolves.toMatchObject({
      role: 'vendeur',
      step: EtapeInscription.OFFRE,
      offerSnapshot: snapshot,
    });
  });

  it('expires and deletes abandoned drafts using the configured lifetime', async () => {
    process.env.REGISTRATION_DRAFT_TTL_HOURS = '1';
    const { service, prisma } = makeHarness({
      registration: {
        id: REGISTRATION_ID,
        role: RolePlateforme.VENDEUR,
        prenom: 'Lun',
        nom: 'User',
        email: 'lun.user@example.test',
        telephone: null,
        clerk_user_id: 'clerk-user-id',
        email_verifie_le: new Date(),
        telephone_verifie_le: null,
        empreinte_mot_de_passe: null,
        etape: EtapeInscription.DETAILS,
        modifie_le: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    });

    await expect(
      service.getRegistration(REGISTRATION_ID, REGISTRATION_TOKEN),
    ).rejects.toBeInstanceOf(GoneException);
    expect(prisma.inscriptionEnCours.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: REGISTRATION_ID,
          modifie_le: { lte: expect.any(Date) },
        },
      }),
    );
  });

  it('cancels a draft only when its registration token matches', async () => {
    const { service, prisma } = makeHarness();

    await expect(
      service.cancelRegistration(REGISTRATION_ID, REGISTRATION_TOKEN),
    ).resolves.toEqual({ cancelled: true });
    expect(prisma.inscriptionEnCours.delete).toHaveBeenCalledWith({
      where: { id: REGISTRATION_ID },
    });

    prisma.inscriptionEnCours.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.cancelRegistration(REGISTRATION_ID, 'wrong-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.inscriptionEnCours.delete).toHaveBeenCalledTimes(1);
  });

  it('creates an active vendor shop without a paid offer or documents', async () => {
    const { service, prisma, transaction } = makeHarness({
      registration: {
        id: REGISTRATION_ID,
        role: RolePlateforme.VENDEUR,
        prenom: 'Lun',
        nom: 'User',
        email: 'lun.user@example.test',
        telephone: '+21620123456',
        clerk_user_id: null,
        mode_inscription: ModeInscription.GOOGLE,
        email_verifie_le: new Date(),
        telephone_verifie_le: null,
        empreinte_mot_de_passe: 'password-hash',
        offre_vendeur_id: 'paid-plan-id',
        offre_vendeur_snapshot: {
          planId: 'paid-plan-id',
          planName: 'Pro',
          price: 99,
          billingPeriod: 'MENSUEL',
          features: {},
          addons: [],
          totalPrice: 99,
          currency: 'DT',
        },
        etape: EtapeInscription.VENDEUR,
      },
    });

    const result = await service.submitSellerApplication(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        {
          nom_magasin: 'Lunetty Optique',
          adresse_ligne_1: 'Rue de Tunis',
          adresse_ville: 'Tunis',
          without_offer: 'true',
        },
        [],
      );

    expect(result).toMatchObject({ result: 'ACTIVE', user: { role: RolePlateforme.VENDEUR } });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.magasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          nom: 'Lunetty Optique',
          statut: 'ACTIVE',
        }),
      }),
    );
    expect(transaction.utilisateur.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          offre_vendeur_id: null,
          offre_vendeur_snapshot: expect.anything(),
        }),
      }),
    );
    expect(transaction.membreMagasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          utilisateur_id: 'created-user',
          magasin_id: 'created-store',
          role: 'PROPRIETAIRE',
          statut: 'ACTIVE',
        }),
      }),
    );
    expect(transaction.demandeVendeur.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut: 'APPROUVEE',
          magasin_id: 'created-store',
        }),
      }),
    );
  });

  it('creates a vendor shop from profile details without a dossier', async () => {
    const { service, transaction } = makeHarness({
      registration: {
        role: RolePlateforme.VENDEUR,
        prenom: 'Lun',
        nom: 'User',
        email: 'lun.user@example.test',
        telephone: '+21620123456',
        mode_inscription: ModeInscription.GOOGLE,
        email_verifie_le: new Date(),
        etape: EtapeInscription.VENDEUR,
      },
    });

    await expect(
      service.submitSellerApplication(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { without_offer: 'true' },
        [],
      ),
    ).resolves.toMatchObject({
      result: 'ACTIVE',
      user: { role: RolePlateforme.VENDEUR },
    });

    expect(transaction.magasin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nom: 'Lun User' }),
      }),
    );
    expect(transaction.adresse.create).not.toHaveBeenCalled();
    expect(transaction.demandeVendeur.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          nom_magasin: 'Lun User',
          adresse_ligne_1: 'Adresse à compléter',
          adresse_ville: 'Ville à compléter',
          documents: { create: [] },
        }),
      }),
    );
  });

  it('starts Google signup with verified e-mail and no phone verification by default', async () => {
    const clerkIdentity = {
      verifySessionToken: jest.fn().mockResolvedValue('clerk-user-id'),
      getVerifiedProfile: jest.fn().mockResolvedValue({
        email: 'google.user@example.test',
        firstName: 'Google',
        lastName: 'User',
      }),
    };
    const { service, prisma, delivery } = makeHarness({ clerkIdentity });

    const result = await service.startGoogleRegistration(
      'verified-clerk-token',
      { role: 'client' },
      '127.0.0.1',
    );

    expect(result).toMatchObject({
      nextStep: 'DETAILS',
      phoneVerificationRequired: false,
    });
    expect(prisma.inscriptionEnCours.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'google.user@example.test',
          clerk_user_id: 'clerk-user-id',
          mode_inscription: ModeInscription.GOOGLE,
          email_verifie_le: expect.any(Date),
          etape: EtapeInscription.DETAILS,
        }),
      }),
    );
    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
    expect(delivery.sendSmsCode).not.toHaveBeenCalled();
  });

  it('replaces an existing pending Google registration instead of returning 409', async () => {
    const clerkIdentity = {
      verifySessionToken: jest.fn().mockResolvedValue('new-clerk-user-id'),
      getVerifiedProfile: jest.fn().mockResolvedValue({
        email: 'google.user@example.test',
        firstName: 'Google',
        lastName: 'User',
      }),
    };
    const { service, prisma } = makeHarness({ clerkIdentity });
    prisma.inscriptionEnCours.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['email'] },
      }),
    );
    prisma.inscriptionEnCours.findFirst.mockResolvedValueOnce({
      id: REGISTRATION_ID,
    });
    prisma.inscriptionEnCours.update.mockResolvedValueOnce({
      id: REGISTRATION_ID,
    });

    const result = await service.startGoogleRegistration(
      'verified-clerk-token',
      { role: 'client' },
      '127.0.0.1',
    );

    expect(result).toMatchObject({
      registrationId: REGISTRATION_ID,
      nextStep: 'DETAILS',
    });
    expect(prisma.inscriptionEnCours.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: REGISTRATION_ID },
        data: expect.objectContaining({
          clerk_user_id: 'new-clerk-user-id',
          mode_inscription: ModeInscription.GOOGLE,
          email_verifie_le: expect.any(Date),
          etape: EtapeInscription.DETAILS,
        }),
      }),
    );
  });

  it('rejects duplicate e-mail or phone before creating a registration', async () => {
    const { service, prisma } = makeHarness({ existingUser: { id: 'existing-user' } });

    await expect(
      service.startEmailRegistration(
        {
          role: 'client',
          prenom: 'Lun',
          nom: 'User',
          email: 'lun.user@example.test',
          telephone: '+21620123456',
          password: 'a-secure-password-27',
        },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { email: { equals: 'lun.user@example.test', mode: 'insensitive' } },
            { telephone: '+21620123456' },
          ],
        },
      }),
    );
    expect(prisma.inscriptionEnCours.create).not.toHaveBeenCalled();
  });

  it('limits e-mail verification attempts and rejects expired codes', async () => {
    const activeCode = {
      id: 'verification-id',
      empreinte_code: codeHash('123456'),
      expire_le: new Date(Date.now() + 60_000),
      tentatives: 4,
      consomme_le: null,
    };
    const { service, prisma } = makeHarness({ savedCode: activeCode });

    await expect(
      service.verifyEmail(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { code: '000000' },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.codeVerification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { tentatives: { increment: 1 } },
      }),
    );

    prisma.codeVerification.findUnique.mockResolvedValueOnce({
      ...activeCode,
      tentatives: 5,
    });
    await expect(
      service.verifyEmail(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { code: '000000' },
        '127.0.0.1',
      ),
    ).rejects.toMatchObject({ status: 429 });

    prisma.codeVerification.findUnique.mockResolvedValueOnce({
      ...activeCode,
      expire_le: new Date(Date.now() - 1),
    });
    await expect(
      service.verifyEmail(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { code: '123456' },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(GoneException);
  });

    it('creates a client after e-mail verification with an unverified phone by default', async () => {
      const activeCode = {
        id: 'verification-id',
        empreinte_code: codeHash('123456'),
        expire_le: new Date(Date.now() + 60_000),
        tentatives: 0,
        consomme_le: null,
      };
      const { service, prisma, delivery } = makeHarness({
        savedCode: activeCode,
      });

      const result = await service.verifyEmail(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { code: '123456' },
        '127.0.0.1',
      );

      expect(result).toMatchObject({
        result: 'ACTIVE',
        user: {
          email: 'lun.user@example.test',
          telephone: '+21620123456',
          telephone_verifie_le: null,
        },
      });
      expect(prisma.inscriptionEnCours.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email_verifie_le: expect.any(Date) }),
        }),
      );
      expect(delivery.sendSmsCode).not.toHaveBeenCalled();
    });

    it('moves a vendeur to its application form after e-mail verification without SMS', async () => {
      const activeCode = {
        id: 'verification-id',
        empreinte_code: codeHash('123456'),
        expire_le: new Date(Date.now() + 60_000),
        tentatives: 0,
        consomme_le: null,
      };
      const { service, prisma, delivery } = makeHarness({
        savedCode: activeCode,
        registration: {
          id: REGISTRATION_ID,
          role: RolePlateforme.VENDEUR,
          prenom: 'Lun',
          nom: 'User',
          email: 'lun.user@example.test',
          telephone: '+21620123456',
          clerk_user_id: null,
          email_verifie_le: null,
          telephone_verifie_le: null,
          empreinte_mot_de_passe: 'password-hash',
          etape: EtapeInscription.EMAIL,
        },
      });

      const result = await service.verifyEmail(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { code: '123456' },
        '127.0.0.1',
      );

      expect(result).toMatchObject({
        nextStep: 'VENDEUR',
        registration: {
          role: 'vendeur',
          emailVerifie: true,
          telephoneVerifie: false,
          phoneVerificationRequired: false,
          step: EtapeInscription.VENDEUR,
        },
      });
      expect(delivery.sendSmsCode).not.toHaveBeenCalled();
      expect(prisma.inscriptionEnCours.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ etape: EtapeInscription.VENDEUR }),
        }),
      );
    });

    it('requires SMS only when phone verification is explicitly enabled', async () => {
      process.env.PHONE_VERIFICATION_ENABLED = 'true';
      const activeCode = {
        id: 'verification-id',
        empreinte_code: codeHash('123456'),
        expire_le: new Date(Date.now() + 60_000),
        tentatives: 0,
        consomme_le: null,
      };
      const { service, delivery, prisma } = makeHarness({
        savedCode: activeCode,
      });
      prisma.codeVerification.findUnique
        .mockResolvedValueOnce(activeCode)
        .mockResolvedValueOnce(null);

      const result = await service.verifyEmail(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { code: '123456' },
        '127.0.0.1',
      );

      expect(result).toMatchObject({
        nextStep: 'TELEPHONE',
        registration: { phoneVerificationRequired: true },
      });
      expect(delivery.sendSmsCode).toHaveBeenCalledWith(
        '+21620123456',
        expect.stringMatching(/^\d{6}$/),
      );
    });

    it.each([
      ['client', RolePlateforme.CLIENT],
      ['vendeur', RolePlateforme.VENDEUR],
    ])('continues a legacy %s draft waiting for a phone code without sending SMS', async (_role, role) => {
      const { service, delivery } = makeHarness({
        registration: {
          id: REGISTRATION_ID,
          role,
          prenom: 'Lun',
          nom: 'User',
          email: 'lun.user@example.test',
          telephone: '+21620123456',
          clerk_user_id: null,
          email_verifie_le: new Date(),
          telephone_verifie_le: null,
          empreinte_mot_de_passe: 'password-hash',
          etape: EtapeInscription.TELEPHONE,
        },
      });

      const result = await service.continueRegistration(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        '127.0.0.1',
      );

      if (role === RolePlateforme.CLIENT) {
        expect(result).toMatchObject({
          result: 'ACTIVE',
          user: { telephone_verifie_le: null },
        });
      } else {
        expect(result).toMatchObject({
          nextStep: 'VENDEUR',
          registration: { telephoneVerifie: false, step: EtapeInscription.VENDEUR },
        });
      }
      expect(delivery.sendSmsCode).not.toHaveBeenCalled();
    });

    it('rejects SMS resend requests while phone verification is disabled', async () => {
      const { service, delivery } = makeHarness();

      await expect(
        service.resendCode(
          REGISTRATION_ID,
          REGISTRATION_TOKEN,
          { channel: 'SMS' },
          '127.0.0.1',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(delivery.sendSmsCode).not.toHaveBeenCalled();
    });

  it('enforces the 60-second resend cooldown', async () => {
    const { service, prisma, delivery } = makeHarness({
      savedCode: {
        envoye_le: new Date(),
        consomme_le: null,
      },
    });

    await expect(
      service.resendCode(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { channel: 'EMAIL' },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(HttpException);

    expect(delivery.sendEmailCode).not.toHaveBeenCalled();
    expect(prisma.codeVerification.upsert).not.toHaveBeenCalled();
  });

  it('resends an e-mail code after the cooldown', async () => {
    const { service, delivery, prisma } = makeHarness({
      savedCode: {
        envoye_le: new Date(Date.now() - 61_000),
        consomme_le: null,
      },
    });

    await expect(
      service.resendCode(
        REGISTRATION_ID,
        REGISTRATION_TOKEN,
        { channel: 'EMAIL' },
        '127.0.0.1',
      ),
    ).resolves.toMatchObject({ sent: true, retryAfterSeconds: 60 });

    expect(delivery.sendEmailCode).toHaveBeenCalledWith(
      'lun.user@example.test',
      expect.stringMatching(/^\d{6}$/),
    );
    expect(prisma.codeVerification.upsert).toHaveBeenCalled();
  });
});
