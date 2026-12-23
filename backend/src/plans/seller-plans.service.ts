import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  EtapeInscription,
  ModeInscription,
  PeriodeOffreVendeur,
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutAdhesion,
  StatutMagasin,
  StatutOffreVendeur,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { registrationDraftExpiryCutoff } from '../auth/registration-draft-expiry';
import { PrismaService } from '../prisma/prisma.service';

const signupSelect = {
  id: true,
  role: true,
  mode_inscription: true,
  email_verifie_le: true,
  telephone: true,
  telephone_verifie_le: true,
  etape: true,
  modifie_le: true,
} satisfies Prisma.InscriptionEnCoursSelect;

const adminPlanInclude = {
  options: { orderBy: [{ ordre: 'asc' }, { nom: 'asc' }] },
} satisfies Prisma.OffreVendeurInclude;

export type SellerOfferSnapshot = {
  planId: string;
  planName: string;
  price: number;
  billingPeriod: PeriodeOffreVendeur;
  features: Record<string, boolean>;
  addons: Array<{
    id: string;
    name: string;
    price: number;
    featureKey: string;
  }>;
  totalPrice: number;
  currency: 'DT';
};

type PlanInput = {
  name: string;
  description: string | null;
  price: number;
  billingPeriod: PeriodeOffreVendeur;
  badge: string | null;
  displayOrder: number;
  status: StatutOffreVendeur;
  features: Record<string, boolean>;
  addons: Array<{
    name: string;
    price: number;
    featureKey: string;
    displayOrder: number;
    active: boolean;
  }>;
};

@Injectable()
export class SellerPlansService {
  constructor(private readonly prisma: PrismaService) {}

  async signupOffers(registrationId: string, token: string) {
    const registration = await this.requireSignup(registrationId, token);
    this.assertSellerSignupReady(registration);
    if (registration.etape === EtapeInscription.VENDEUR) {
      await this.prisma.inscriptionEnCours.update({
        where: { id: registration.id },
        data: { etape: EtapeInscription.OFFRE },
      });
    }

    const plans = await this.prisma.offreVendeur.findMany({
      where: { statut: StatutOffreVendeur.ACTIVE },
      include: {
        options: {
          where: { actif: true },
          orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
        },
      },
      orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
    });
    return plans.map((plan) => this.serializePlan(plan));
  }

  async selectSignupOffer(
    registrationId: string,
    token: string,
    input: unknown,
  ) {
    const registration = await this.requireSignup(registrationId, token);
    this.assertSellerSignupReady(registration);
    if (
      registration.etape !== EtapeInscription.VENDEUR &&
      registration.etape !== EtapeInscription.OFFRE
    ) {
      throw new ConflictException(
        'Complétez le dossier de votre boutique avant de choisir une offre.',
      );
    }
    if (!isRecord(input)) {
      throw new BadRequestException('Une offre doit être sélectionnée.');
    }
    const planId = requiredString(input.planId, 'planId', 36);
    const addonIds = stringArray(input.addonIds, 'addonIds');
    const plan = await this.prisma.offreVendeur.findFirst({
      where: { id: planId, statut: StatutOffreVendeur.ACTIVE },
      include: {
        options: {
          where: { actif: true },
          orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
        },
      },
    });
    if (!plan) {
      throw new NotFoundException('Cette offre n’est plus disponible.');
    }

    const snapshot = this.createSnapshot(plan, addonIds);

    await this.prisma.inscriptionEnCours.update({
      where: { id: registration.id },
      data: {
        offre_vendeur_id: plan.id,
        offre_vendeur_snapshot: snapshot as Prisma.InputJsonValue,
        etape: EtapeInscription.OFFRE,
      },
    });
    return snapshot;
  }

  async availableOffers(userId: string) {
    await this.requireActiveStoreOwner(userId);
    const plans = await this.prisma.offreVendeur.findMany({
      where: { statut: StatutOffreVendeur.ACTIVE },
      include: {
        options: {
          where: { actif: true },
          orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
        },
      },
      orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
    });
    return plans.map((plan) => this.serializePlan(plan));
  }

  async selectMyOffer(userId: string, input: unknown) {
    if (!isRecord(input)) {
      throw new BadRequestException('Une offre doit être sélectionnée.');
    }
    await this.requireActiveStoreOwner(userId);
    const planId = requiredString(input.planId, 'planId', 36);
    const addonIds = stringArray(input.addonIds, 'addonIds');
    const plan = await this.prisma.offreVendeur.findFirst({
      where: { id: planId, statut: StatutOffreVendeur.ACTIVE },
      include: {
        options: {
          where: { actif: true },
          orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
        },
      },
    });
    if (!plan) {
      throw new NotFoundException('Cette offre n’est plus disponible.');
    }
    const snapshot = this.createSnapshot(plan, addonIds);
    await this.prisma.$transaction(async (transaction) => {
      await transaction.utilisateur.update({
        where: { id: userId },
        data: {
          offre_vendeur_id: plan.id,
          offre_vendeur_snapshot: snapshot as Prisma.InputJsonValue,
        },
      });
      const memberships = await transaction.membreMagasin.findMany({
        where: {
          utilisateur_id: userId,
          role: RoleMembre.PROPRIETAIRE,
          statut: StatutAdhesion.ACTIVE,
        },
        select: { magasin_id: true },
      });
      const storeIds = memberships.map(({ magasin_id }) => magasin_id);
      if (storeIds.length) {
        await transaction.magasin.updateMany({
          where: { id: { in: storeIds } },
          data: {
            offre_vendeur_id: plan.id,
            offre_vendeur_snapshot: snapshot as Prisma.InputJsonValue,
          },
        });
      }
    });
    return snapshot;
  }

  async selectStoreOffer(userId: string, storeId: string, input: unknown) {
    const membership = await this.prisma.membreMagasin.findFirst({
      where: {
        utilisateur_id: userId,
        magasin_id: storeId,
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
        magasin: {
          is: { statut: StatutMagasin.ACTIVE, supprime_le: null },
        },
      },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException('Seul le propriétaire actif peut modifier l’offre de cette boutique.');
    }
    if (!isRecord(input)) {
      throw new BadRequestException('Une offre doit être sélectionnée.');
    }
    const planId = requiredString(input.planId, 'planId', 36);
    const addonIds = stringArray(input.addonIds, 'addonIds');
    const plan = await this.prisma.offreVendeur.findFirst({
      where: { id: planId, statut: StatutOffreVendeur.ACTIVE },
      include: {
        options: {
          where: { actif: true },
          orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
        },
      },
    });
    if (!plan) {
      throw new NotFoundException('Cette offre n’est plus disponible.');
    }
    const snapshot = this.createSnapshot(plan, addonIds);
    await this.prisma.magasin.update({
      where: { id: storeId },
      data: {
        offre_vendeur_id: plan.id,
        offre_vendeur_snapshot: snapshot as Prisma.InputJsonValue,
      },
    });
    return snapshot;
  }

  async myOffer(userId: string) {
    await this.requireActiveStoreOwner(userId);
    const user = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
      select: {
        role: true,
        offre_vendeur_snapshot: true,
      },
    });
    if (!user || !isRecord(user.offre_vendeur_snapshot)) {
      throw new NotFoundException('Aucune offre vendeur n’est associée à ce compte.');
    }
    return user.offre_vendeur_snapshot;
  }

  async storeOffer(userId: string, storeId: string) {
    const membership = await this.prisma.membreMagasin.findFirst({
      where: {
        utilisateur_id: userId,
        magasin_id: storeId,
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
        magasin: { is: { statut: StatutMagasin.ACTIVE, supprime_le: null } },
      },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Seul le propriétaire actif peut consulter l’offre de cette boutique.',
      );
    }

    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        statut: StatutMagasin.ACTIVE,
        supprime_le: null,
      },
      select: { offre_vendeur_snapshot: true },
    });
    const snapshot = store?.offre_vendeur_snapshot;
    if (!isRecord(snapshot)) {
      throw new NotFoundException('Aucune offre vendeur n’est associée à cette boutique.');
    }
    return snapshot;
  }

  async listAdminPlans() {
    const plans = await this.prisma.offreVendeur.findMany({
      include: adminPlanInclude,
      orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
    });
    return plans.map((plan) => this.serializePlan(plan));
  }

  async createPlan(input: unknown) {
    const plan = validatePlanInput(input);
    await this.assertUniqueName(plan.name);
    try {
      const created = await this.prisma.offreVendeur.create({
        data: {
          ...planData(plan),
          options: {
            create: plan.addons.map(optionData),
          },
        },
        include: adminPlanInclude,
      });
      return this.serializePlan(created);
    } catch (error) {
      if (isUniqueConflict(error)) {
        throw new ConflictException('Une offre ou une option porte déjà ce nom.');
      }
      throw error;
    }
  }

  async updatePlan(planId: string, input: unknown) {
    const existing = await this.prisma.offreVendeur.findUnique({
      where: { id: planId },
      select: { id: true, statut: true },
    });
    if (!existing) throw new NotFoundException('Offre vendeur introuvable.');
    if (existing.statut === StatutOffreVendeur.ARCHIVEE) {
      throw new ConflictException('Une offre archivée ne peut plus être modifiée.');
    }
    const plan = validatePlanInput(input);
    await this.assertUniqueName(plan.name, planId);
    try {
      const updated = await this.prisma.$transaction(async (transaction) => {
        await transaction.offreVendeur.update({
          where: { id: planId },
          data: planData(plan),
        });
        await transaction.optionOffreVendeur.deleteMany({
          where: { offre_id: planId },
        });
        if (plan.addons.length) {
          await transaction.optionOffreVendeur.createMany({
            data: plan.addons.map((option) => ({
              offre_id: planId,
              ...optionData(option),
            })),
          });
        }
        return transaction.offreVendeur.findUniqueOrThrow({
          where: { id: planId },
          include: adminPlanInclude,
        });
      });
      return this.serializePlan(updated);
    } catch (error) {
      if (isUniqueConflict(error)) {
        throw new ConflictException('Une offre ou une option porte déjà ce nom.');
      }
      throw error;
    }
  }

  async setPlanStatus(planId: string, status: unknown) {
    if (status !== 'ACTIVE' && status !== 'INACTIVE') {
      throw new BadRequestException('status doit être ACTIVE ou INACTIVE.');
    }
    const existing = await this.prisma.offreVendeur.findUnique({
      where: { id: planId },
      select: { statut: true },
    });
    if (!existing) throw new NotFoundException('Offre vendeur introuvable.');
    if (existing.statut === StatutOffreVendeur.ARCHIVEE) {
      throw new ConflictException('Une offre archivée ne peut pas être réactivée.');
    }
    const updated = await this.prisma.offreVendeur.update({
      where: { id: planId },
      data: { statut: status },
      include: adminPlanInclude,
    });
    return this.serializePlan(updated);
  }

  async archivePlan(planId: string) {
    const existing = await this.prisma.offreVendeur.findUnique({
      where: { id: planId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Offre vendeur introuvable.');
    const updated = await this.prisma.offreVendeur.update({
      where: { id: planId },
      data: { statut: StatutOffreVendeur.ARCHIVEE },
      include: adminPlanInclude,
    });
    return this.serializePlan(updated);
  }

  private async requireActiveStoreOwner(userId: string): Promise<void> {
    const membership = await this.prisma.membreMagasin.findFirst({
      where: {
        utilisateur_id: userId,
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
        magasin: { is: { statut: StatutMagasin.ACTIVE, supprime_le: null } },
      },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Les offres vendeur sont réservées au propriétaire d’une boutique active.',
      );
    }
  }

  private async requireSignup(registrationId: string, token: string) {
    if (!token || token.length > 200) {
      throw new UnauthorizedException('Le jeton d’inscription est invalide.');
    }
    const registration = await this.prisma.inscriptionEnCours.findFirst({
      where: {
        id: registrationId,
        jeton_hash: createHash('sha256').update(token).digest('hex'),
      },
      select: signupSelect,
    });
    if (!registration) {
      throw new UnauthorizedException('Cette inscription est introuvable.');
    }
    const expiresBefore = registrationDraftExpiryCutoff();
    if (registration.modifie_le.getTime() <= expiresBefore.getTime()) {
      await this.prisma.inscriptionEnCours.deleteMany({
        where: {
          id: registration.id,
          modifie_le: { lte: expiresBefore },
        },
      });
      throw new GoneException(
        'Cette inscription a expiré. Recommencez votre inscription.',
      );
    }
    if (registration.role !== RolePlateforme.VENDEUR) {
      throw new ForbiddenException('Les offres sont réservées aux vendeurs.');
    }
    return registration;
  }

  private assertSellerSignupReady(
    registration: Prisma.InscriptionEnCoursGetPayload<{
      select: typeof signupSelect;
    }>,
  ) {
    if (
      (emailVerificationRequired() &&
        registration.mode_inscription !== ModeInscription.GOOGLE &&
        !registration.email_verifie_le) ||
      !registration.telephone ||
      (phoneVerificationEnabled() && !registration.telephone_verifie_le)
    ) {
      throw new ConflictException(
        'Vérifiez votre adresse e-mail et renseignez votre numéro avant de choisir une offre.',
      );
    }
    if (
      registration.etape !== EtapeInscription.VENDEUR &&
      registration.etape !== EtapeInscription.OFFRE
    ) {
      throw new ConflictException(
        'Complétez vos coordonnées avant de choisir une offre.',
      );
    }
  }

  private async assertUniqueName(name: string, exceptId?: string) {
    const duplicate = await this.prisma.offreVendeur.findFirst({
      where: {
        nom_normalise: normalizeName(name),
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException('Une offre porte déjà ce nom.');
    }
  }

  private createSnapshot(
    plan: {
      id: string;
      nom: string;
      prix: Prisma.Decimal;
      periode: PeriodeOffreVendeur;
      features: Prisma.JsonValue;
      options: Array<{
        id: string;
        nom: string;
        prix: Prisma.Decimal;
        feature_key: string;
      }>;
    },
    addonIds: string[],
  ): SellerOfferSnapshot {
    const optionsById = new Map(plan.options.map((option) => [option.id, option]));
    const features = readFeatures(plan.features);
    features.glasses_sales = true;
    const addons = addonIds.map((id) => {
      const option = optionsById.get(id);
      if (!option) {
        throw new BadRequestException(
          'Une option sélectionnée ne fait pas partie de cette offre.',
        );
      }
      if (!(option.feature_key in features) || features[option.feature_key]) {
        throw new ConflictException(
          'Cette option ne peut pas être activée avec les fonctionnalités de l’offre.',
        );
      }
      features[option.feature_key] = true;
      return {
        id: option.id,
        name: option.nom,
        price: option.prix.toNumber(),
        featureKey: option.feature_key,
      };
    });
    const price = plan.prix.toNumber();
    return {
      planId: plan.id,
      planName: plan.nom,
      price,
      billingPeriod: plan.periode,
      features,
      addons,
      totalPrice: price + addons.reduce((total, addon) => total + addon.price, 0),
      currency: 'DT',
    };
  }

  private serializePlan(plan: {
    id: string;
    nom: string;
    description: string | null;
    prix: Prisma.Decimal;
    periode: PeriodeOffreVendeur;
    badge: string | null;
    ordre: number;
    statut: StatutOffreVendeur;
    features: Prisma.JsonValue;
    options: Array<{
      id: string;
      nom: string;
      prix: Prisma.Decimal;
      feature_key: string;
      ordre: number;
      actif: boolean;
    }>;
  }) {
    return {
      id: plan.id,
      name: plan.nom,
      description: plan.description,
      price: plan.prix.toNumber(),
      billingPeriod: plan.periode,
      badge: plan.badge,
      displayOrder: plan.ordre,
      status: plan.statut,
      features: { ...readFeatures(plan.features), glasses_sales: true },
      addons: plan.options.map((option) => ({
        id: option.id,
        name: option.nom,
        price: option.prix.toNumber(),
        featureKey: option.feature_key,
        displayOrder: option.ordre,
        active: option.actif,
      })),
    };
  }
}

function validatePlanInput(input: unknown): PlanInput {
  if (!isRecord(input)) throw new BadRequestException('Les données de l’offre sont invalides.');
  const name = requiredString(input.name, 'name', 100);
  const description =
    input.description === null || input.description === ''
      ? null
      : requiredString(input.description, 'description', 500);
  const badge =
    input.badge === null || input.badge === ''
      ? null
      : requiredString(input.badge, 'badge', 60);
  const price = requiredPrice(input.price, 'price');
  const billingPeriod = input.billingPeriod;
  if (
    billingPeriod !== PeriodeOffreVendeur.MENSUEL &&
    billingPeriod !== PeriodeOffreVendeur.ANNUEL &&
    billingPeriod !== PeriodeOffreVendeur.UNIQUE
  ) {
    throw new BadRequestException(
      'billingPeriod doit être MENSUEL, ANNUEL ou UNIQUE.',
    );
  }
  const displayOrder = requiredInteger(input.displayOrder, 'displayOrder', 0);
  const status = input.status ?? StatutOffreVendeur.ACTIVE;
  if (
    status !== StatutOffreVendeur.ACTIVE &&
    status !== StatutOffreVendeur.INACTIVE
  ) {
    throw new BadRequestException('status doit être ACTIVE ou INACTIVE.');
  }
  const features = readFeatures(input.features);
  if (features.glasses_sales !== true) {
    throw new BadRequestException(
      'La vente de lunettes est incluse dans toutes les offres.',
    );
  }

  if (!Array.isArray(input.addons)) {
    throw new BadRequestException('addons doit être une liste.');
  }
  const addons = input.addons.map((value, index) => {
    if (!isRecord(value)) {
      throw new BadRequestException(`addons[${index}] est invalide.`);
    }
    const option = {
      name: requiredString(value.name, `addons[${index}].name`, 100),
      price: requiredPrice(value.price, `addons[${index}].price`),
      featureKey: requiredString(value.featureKey, `addons[${index}].featureKey`, 100),
      displayOrder: requiredInteger(
        value.displayOrder,
        `addons[${index}].displayOrder`,
        0,
      ),
      active: value.active === undefined ? true : requiredBoolean(value.active, `addons[${index}].active`),
    };
    if (!(option.featureKey in features) || features[option.featureKey]) {
      throw new BadRequestException(
        `L’option « ${option.name} » doit activer une fonctionnalité désactivée de cette offre.`,
      );
    }
    return option;
  });
  const names = new Set<string>();
  const featureKeys = new Set<string>();
  for (const option of addons) {
    const normalizedName = normalizeName(option.name);
    if (names.has(normalizedName)) {
      throw new BadRequestException('Les noms des options doivent être uniques.');
    }
    if (featureKeys.has(option.featureKey)) {
      throw new BadRequestException(
        'Une seule option peut activer chaque fonctionnalité.',
      );
    }
    names.add(normalizedName);
    featureKeys.add(option.featureKey);
  }
  return {
    name,
    description,
    price,
    billingPeriod,
    badge,
    displayOrder,
    status,
    features,
    addons,
  };
}

function planData(plan: PlanInput): Prisma.OffreVendeurUncheckedCreateInput {
  return {
    nom: plan.name,
    nom_normalise: normalizeName(plan.name),
    description: plan.description,
    prix: new Prisma.Decimal(plan.price),
    periode: plan.billingPeriod,
    badge: plan.badge,
    ordre: plan.displayOrder,
    statut: plan.status,
    features: plan.features as Prisma.InputJsonValue,
  };
}

function optionData(
  option: PlanInput['addons'][number],
): Prisma.OptionOffreVendeurUncheckedCreateWithoutOffreInput {
  return {
    nom: option.name,
    nom_normalise: normalizeName(option.name),
    prix: new Prisma.Decimal(option.price),
    feature_key: option.featureKey,
    ordre: option.displayOrder,
    actif: option.active,
  };
}

function readFeatures(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) {
    throw new BadRequestException('features doit être un objet de fonctionnalités.');
  }
  const features: Record<string, boolean> = {};
  for (const [key, enabled] of Object.entries(value)) {
    if (!/^[a-z][a-z0-9_]{1,99}$/.test(key) || typeof enabled !== 'boolean') {
      throw new BadRequestException(
        'Chaque fonctionnalité doit avoir une clé valide et une valeur booléenne.',
      );
    }
    features[key] = enabled;
  }
  return features;
}

function requiredString(value: unknown, field: string, maxLength: number) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > maxLength
  ) {
    throw new BadRequestException(
      `${field} doit être une chaîne non vide de ${maxLength} caractères maximum.`,
    );
  }
  return value.trim();
}

function requiredPrice(value: unknown, field: string) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && !/^\d+(?:\.\d{1,2})?$/.test(value.trim()))
  ) {
    throw new BadRequestException(`${field} doit être un prix valide.`);
  }
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0 || price > 99_999_999.99) {
    throw new BadRequestException(`${field} doit être supérieur ou égal à 0.`);
  }
  if (Math.round(price * 100) !== price * 100) {
    throw new BadRequestException(`${field} accepte au maximum deux décimales.`);
  }
  return price;
}

function requiredInteger(value: unknown, field: string, min: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
    throw new BadRequestException(`${field} doit être un entier supérieur ou égal à ${min}.`);
  }
  return value;
}

function requiredBoolean(value: unknown, field: string) {
  if (typeof value !== 'boolean') {
    throw new BadRequestException(`${field} doit être un booléen.`);
  }
  return value;
}

function stringArray(value: unknown, field: string) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
    throw new BadRequestException(`${field} doit être une liste d’identifiants.`);
  }
  const values = value as string[];
  if (new Set(values).size !== values.length) {
    throw new BadRequestException(`${field} ne peut pas contenir de doublons.`);
  }
  return values;
}

function normalizeName(value: string) {
  return value.normalize('NFKC').trim().toLocaleLowerCase('fr');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function phoneVerificationEnabled() {
  return process.env.PHONE_VERIFICATION_ENABLED === 'true';
}

function emailVerificationRequired() {
  return process.env.EMAIL_VERIFICATION_REQUIRED === 'true';
}
