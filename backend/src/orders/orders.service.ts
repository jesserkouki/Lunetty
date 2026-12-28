import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  StatutAnnonce,
  StatutCommande,
  StatutMagasin,
  StatutPanier,
  SourceClientMagasin,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationDto, paginated } from '../common/dto/pagination.dto';
import { StockService } from '../inventory/stock.service';
import { ClientsMagasinService } from '../clients-magasin/clients-magasin.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpsertCartItemDto } from './dto/upsert-cart-item.dto';

const orderSelect = {
  id: true,
  numero_commande: true,
  magasin_id: true,
  statut: true,
  devise: true,
  sous_total: true,
  total_remise: true,
  total_taxes: true,
  total_livraison: true,
  total_general: true,
  note_client: true,
  passee_le: true,
  terminee_le: true,
  annulee_le: true,
  cree_le: true,
  articles: {
    select: {
      id: true,
      instantane_nom_produit: true,
      instantane_variante: true,
      instantane_reference: true,
      quantite: true,
      stock_id: true,
      prix_unitaire: true,
      montant_remise: true,
      total_ligne: true,
    },
  },
} satisfies Prisma.CommandeSelect;

const cartSelect = {
  id: true,
  statut: true,
  modifie_le: true,
  articles: {
    select: {
      id: true,
      quantite: true,
      produit_vitrine: {
        select: {
          id: true,
          titre: true,
          prix: true,
          devise: true,
          supprime_le: true,
        },
      },
      variante_annonce: {
        select: {
          id: true,
          prix: true,
          devise: true,
          est_disponible: true,
          annonce: {
            select: {
              id: true,
              statut: true,
              magasin_id: true,
              magasin: { select: { nom: true, statut: true } },
              produit: { select: { nom: true } },
            },
          },
          variante: { select: { id: true, variantName: true, couleur: true, taille: true } },
          stocks: {
            where: { location: { est_actif: true } },
            select: { quantite_disponible: true, quantite_reservee: true },
          },
        },
      },
    },
  },
} satisfies Prisma.PanierSelect;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly stockService: StockService,
    private readonly clientsMagasin: ClientsMagasinService,
  ) {}

  async getCart(userId: string) {
    const cart = await this.getOrCreateActiveCart(userId);
    const result = await this.prisma.panier.findUniqueOrThrow({
      where: { id: cart.id },
      select: cartSelect,
    });
    return {
      ...result,
      articles: result.articles.map((item) => {
        const listingVariant = item.variante_annonce;
        if (!listingVariant) {
          return { ...item, availability: 'DISPONIBLE' as const };
        }
        const { stocks, ...publicListingVariant } = listingVariant;
        return {
          ...item,
          variante_annonce: publicListingVariant,
          availability:
            listingVariant.est_disponible &&
            stocks.some(
              (stock) =>
                stock.quantite_disponible > stock.quantite_reservee,
            )
              ? ('DISPONIBLE' as const)
              : ('RUPTURE' as const),
        };
      }),
    };
  }

  async upsertCartItem(userId: string, input: UpsertCartItemDto) {
    if (Boolean(input.variante_annonce_id) === Boolean(input.produit_vitrine_id)) {
      throw new BadRequestException(
        'Un seul identifiant de variante d’annonce ou de produit vitrine doit être fourni.',
      );
    }
    if (input.produit_vitrine_id) {
      const storefrontProduct = await this.prisma.produitVitrine.findFirst({
        where: {
          id: input.produit_vitrine_id,
          supprime_le: null,
          magasin: { statut: StatutMagasin.ACTIVE, supprime_le: null },
        },
        select: { id: true, magasin_id: true },
      });
      if (!storefrontProduct) {
        throw new NotFoundException('Produit vitrine actif introuvable.');
      }
      const cart = await this.getOrCreateActiveCart(userId);
      const existing = await this.prisma.articlePanier.findFirst({
        where: { panier_id: cart.id, produit_vitrine_id: storefrontProduct.id },
        select: { id: true },
      });
      if (existing) {
        return this.prisma.articlePanier.update({
          where: { id: existing.id },
          data: { quantite: input.quantite },
          select: { id: true, quantite: true, produit_vitrine_id: true },
        });
      }
      return this.prisma.articlePanier.create({
        data: {
          panier_id: cart.id,
          produit_vitrine_id: storefrontProduct.id,
          quantite: input.quantite,
        },
        select: { id: true, quantite: true, produit_vitrine_id: true },
      });
    }
    if (!input.variante_annonce_id) {
      throw new BadRequestException('La variante d’annonce est obligatoire.');
    }
    const variant = await this.prisma.varianteAnnonceMagasin.findFirst({
      where: {
        id: input.variante_annonce_id,
        est_disponible: true,
        annonce: {
          statut: StatutAnnonce.ACTIVE,
          supprime_le: null,
          magasin: { statut: StatutMagasin.ACTIVE, supprime_le: null },
        },
      },
      select: {
        id: true,
        annonce: { select: { magasin_id: true } },
        stocks: {
          where: { location: { est_actif: true } },
          select: { quantite_disponible: true, quantite_reservee: true },
        },
      },
    });
    if (!variant) throw new NotFoundException('Variante d’annonce active introuvable.');
    const available = variant.stocks.reduce(
      (sum, stock) => sum + stock.quantite_disponible - stock.quantite_reservee,
      0,
    );
    if (available < input.quantite) {
      throw new ConflictException('La quantité demandée dépasse le stock disponible.');
    }

    const cart = await this.getOrCreateActiveCart(userId);
    const existing = await this.prisma.articlePanier.findFirst({
      where: {
        panier_id: cart.id,
        variante_annonce_id: variant.id,
      },
      select: { id: true },
    });
    if (existing) {
      return this.prisma.articlePanier.update({
        where: { id: existing.id },
        data: { quantite: input.quantite },
        select: { id: true, quantite: true, variante_annonce_id: true },
      });
    }
    return this.prisma.articlePanier.create({
      data: {
        panier_id: cart.id,
        variante_annonce_id: variant.id,
        quantite: input.quantite,
      },
      select: { id: true, quantite: true, variante_annonce_id: true },
    });
  }

  async removeCartItem(userId: string, itemId: string) {
    const result = await this.prisma.articlePanier.deleteMany({
      where: { id: itemId, cart: { utilisateur_id: userId, statut: StatutPanier.ACTIVE } },
    });
    if (!result.count) throw new NotFoundException('Article du panier introuvable.');
    return { success: true };
  }

  async clearCart(userId: string) {
    const cart = await this.prisma.panier.findFirst({
      where: { utilisateur_id: userId, statut: StatutPanier.ACTIVE },
      select: { id: true },
      orderBy: { cree_le: 'desc' },
    });
    if (!cart) return { success: true };
    await this.prisma.$transaction([
      this.prisma.articlePanier.deleteMany({ where: { panier_id: cart.id } }),
      this.prisma.panier.update({
        where: { id: cart.id },
        data: { statut: StatutPanier.ABANDONNE },
      }),
    ]);
    return { success: true };
  }

  async createOrder(userId: string, input: CreateOrderDto) {
    const cart = await this.prisma.panier.findFirst({
      where: { utilisateur_id: userId, statut: StatutPanier.ACTIVE },
      select: {
        id: true,
        articles: {
          select: {
            quantite: true,
            produit_vitrine: {
              select: {
                id: true,
                titre: true,
                prix: true,
                devise: true,
                supprime_le: true,
                magasin_id: true,
                magasin: { select: { statut: true, supprime_le: true } },
              },
            },
            variante_annonce: {
              select: {
                id: true,
                prix: true,
                devise: true,
                reference_magasin: true,
                est_disponible: true,
                annonce: {
                  select: {
                    magasin_id: true,
                    statut: true,
                    supprime_le: true,
                    magasin: { select: { nom: true, statut: true, supprime_le: true } },
                    produit: { select: { nom: true, statut: true, supprime_le: true } },
                  },
                },
                variante: {
                  select: {
                    id: true,
                    variantName: true,
                    couleur: true,
                    taille: true,
                    reference_globale: true,
                    est_actif: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!cart || cart.articles.length === 0) {
      throw new BadRequestException('Le panier actif est vide.');
    }
    const storeId = cart.articles[0].produit_vitrine?.magasin_id
      ?? cart.articles[0].variante_annonce?.annonce.magasin_id;
    if (!storeId) throw new BadRequestException('Article du panier invalide.');
    if (cart.articles.some((item) =>
      (item.produit_vitrine?.magasin_id ?? item.variante_annonce?.annonce.magasin_id) !== storeId,
    )) {
      throw new BadRequestException('Une commande issue du panier ne peut contenir que des produits d’une seule boutique.');
    }
    for (const item of cart.articles) {
      if (item.produit_vitrine) {
        if (
          item.produit_vitrine.supprime_le ||
          item.produit_vitrine.magasin.statut !== StatutMagasin.ACTIVE ||
          item.produit_vitrine.magasin.supprime_le
        ) {
          throw new ConflictException('Un article du panier n’est plus disponible.');
        }
        continue;
      }
      if (!item.variante_annonce) {
        throw new BadRequestException('Article du panier invalide.');
      }
      const listing = item.variante_annonce;
      if (
        !listing.est_disponible ||
        listing.annonce.statut !== StatutAnnonce.ACTIVE ||
        listing.annonce.supprime_le ||
        listing.annonce.magasin.statut !== StatutMagasin.ACTIVE ||
        listing.annonce.magasin.supprime_le ||
        listing.annonce.produit.statut !== 'ACTIVE' ||
        listing.annonce.produit.supprime_le ||
        !listing.variante.est_actif
      ) {
        throw new ConflictException('Un article du panier n’est plus disponible.');
      }
    }
    const currency = cart.articles[0].produit_vitrine?.devise
      ?? cart.articles[0].variante_annonce?.devise;
    if (!currency) throw new BadRequestException('Article du panier invalide.');
    if (cart.articles.some((item) =>
      (item.produit_vitrine?.devise ?? item.variante_annonce?.devise) !== currency,
    )) {
      throw new ConflictException('Les articles du panier utilisent des devises différentes.');
    }
    const billingAddress = input.adresse_facturation_id
      ? await this.ownedAddress(userId, input.adresse_facturation_id)
      : null;
    const shippingAddress = input.adresse_livraison_id
      ? await this.ownedAddress(userId, input.adresse_livraison_id)
      : null;
    const subtotal = cart.articles.reduce((sum, item) => {
      const price = item.produit_vitrine?.prix ?? item.variante_annonce?.prix;
      if (!price) throw new BadRequestException('Article du panier invalide.');
      return sum.add(price.mul(item.quantite));
    }, new Prisma.Decimal(0));
    const orderNumber = `LUN-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    return this.prisma.$transaction(async (tx) => {
      const storeClient = await this.clientsMagasin.upsertDansTransaction(
        tx,
        storeId,
        userId,
        SourceClientMagasin.EN_LIGNE,
      );
      const order = await tx.commande.create({
        data: {
          numero_commande: orderNumber,
          utilisateur_id: userId,
          magasin_id: storeId,
          client_magasin_id: storeClient.id,
          devise: currency,
          sous_total: subtotal,
          total_general: subtotal,
          note_client: input.note_client,
          instantane_adresse_facturation: billingAddress
            ? this.addressSnapshot(billingAddress)
            : Prisma.JsonNull,
          instantane_adresse_livraison: shippingAddress
            ? this.addressSnapshot(shippingAddress)
            : Prisma.JsonNull,
          passee_le: new Date(),
          articles: {
            create: cart.articles.map((item) => {
              if (item.produit_vitrine) {
                return {
                  produit_vitrine_id: item.produit_vitrine.id,
                  instantane_nom_produit: item.produit_vitrine.titre,
                  quantite: item.quantite,
                  prix_unitaire: item.produit_vitrine.prix,
                  total_ligne: item.produit_vitrine.prix.mul(item.quantite),
                };
              }
              if (!item.variante_annonce) {
                throw new BadRequestException('Article du panier invalide.');
              }
              return {
                variante_annonce_id: item.variante_annonce.id,
                instantane_nom_produit: item.variante_annonce.annonce.produit.nom,
                instantane_variante: {
                  id: item.variante_annonce.variante.id,
                  name: item.variante_annonce.variante.variantName,
                  color: item.variante_annonce.variante.couleur,
                  size: item.variante_annonce.variante.taille,
                },
                instantane_reference:
                  item.variante_annonce.reference_magasin ??
                  item.variante_annonce.variante.reference_globale,
                quantite: item.quantite,
                prix_unitaire: item.variante_annonce.prix,
                total_ligne: item.variante_annonce.prix.mul(item.quantite),
              };
            }),
          },
          historique_statuts: {
            create: {
              statut_precedent: null,
              statut_suivant: StatutCommande.EN_ATTENTE_PAIEMENT,
              modifie_par_id: userId,
            },
          },
        },
        select: orderSelect,
      });

      for (const item of cart.articles) {
        if (item.produit_vitrine) continue;
        if (!item.variante_annonce) {
          throw new BadRequestException('Article du panier invalide.');
        }
        const allocations = await this.stockService.reserverVarianteDansTransaction(
          tx,
          storeId,
          item.variante_annonce.id,
          item.quantite,
          userId,
          orderNumber,
        );
        if (allocations.length !== 1) {
          throw new ConflictException(
            'La ligne de commande doit être reliée à un seul stock.',
          );
        }
        const linked = await tx.articleCommande.updateMany({
          where: {
            commande_id: order.id,
            variante_annonce_id: item.variante_annonce.id,
          },
          data: { stock_id: allocations[0].stockId },
        });
        if (linked.count !== 1) {
          throw new ConflictException(
            'Impossible de relier la ligne de commande au stock réservé.',
          );
        }
      }
      await this.audit.record(tx, {
        storeId,
        actorId: userId,
        action: 'order.created',
        entityType: 'order',
        entityId: order.id,
        description: `Commande ${orderNumber} créée`,
        after: {
          orderNumber,
          status: order.statut,
          total: order.total_general.toString(),
          currency: order.devise,
        },
      });
      await tx.panier.update({
        where: { id: cart.id },
        data: { statut: StatutPanier.CONVERTI },
      });
      return order;
    });
  }

  async listOrders(userId: string, pagination: PaginationDto) {
    const where = { utilisateur_id: userId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.commande.findMany({
        where,
        select: orderSelect,
        orderBy: { cree_le: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.commande.count({ where }),
    ]);
    return paginated(data, total, pagination.page, pagination.limit);
  }

  async getOrder(userId: string, orderId: string) {
    const order = await this.prisma.commande.findFirst({
      where: { id: orderId, utilisateur_id: userId },
      select: orderSelect,
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
    return order;
  }

  async getOrderHistory(userId: string, orderId: string) {
    await this.assertOwnedOrder(userId, orderId);
    return this.prisma.historiqueStatutCommande.findMany({
      where: { commande_id: orderId },
      select: {
        id: true,
        statut_precedent: true,
        statut_suivant: true,
        note: true,
        cree_le: true,
      },
      orderBy: { cree_le: 'asc' },
    });
  }

  async getBankTransferInstructions(userId: string, orderId: string) {
    const order = await this.prisma.commande.findFirst({
      where: { id: orderId, utilisateur_id: userId },
      select: {
        id: true,
        numero_commande: true,
        total_general: true,
        devise: true,
        magasin_id: true,
        magasin: {
          select: {
            nom: true,
            telephone: true,
            adhesions: {
              where: { role: 'PROPRIETAIRE', statut: 'ACTIVE' },
              take: 1,
              select: {
                utilisateur: {
                  select: {
                    prenom: true,
                    nom: true,
                    rib: true,
                    telephone: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Commande introuvable.');

    const owner = order.magasin.adhesions[0]?.utilisateur;
    if (!owner?.rib) {
      throw new ConflictException(
        'Les coordonnées bancaires du vendeur ne sont pas configurées.',
      );
    }

    const total = order.total_general;
    const deposit = total.mul(new Prisma.Decimal('0.30'));
    const remaining = total.minus(deposit);
    return {
      orderId: order.id,
      orderNumber: order.numero_commande,
      currency: order.devise,
      total: total.toFixed(3),
      deposit: deposit.toFixed(3),
      remaining: remaining.toFixed(3),
      beneficiary: `${owner.prenom} ${owner.nom}`.trim(),
      bankName: process.env.BANK_NAME ?? 'À configurer',
      rib: owner.rib,
      iban: tunisianIban(owner.rib),
      phone: owner.telephone ?? order.magasin.telephone ?? null,
      whatsapp: process.env.WHATSAPP_NUMBER ?? null,
      supportHours: process.env.SUPPORT_HOURS ?? null,
      supportDays: process.env.SUPPORT_DAYS ?? null,
    };
  }

  async cancelOrder(userId: string, orderId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.commande.findFirst({
        where: { id: orderId, utilisateur_id: userId },
        select: {
          id: true,
          statut: true,
          numero_commande: true,
          magasin_id: true,
        },
      });
      if (!order) throw new NotFoundException('Commande introuvable.');
      if (order.statut !== StatutCommande.EN_ATTENTE_PAIEMENT) {
        throw new ConflictException('Le client ne peut annuler que les commandes impayées.');
      }
      await this.stockService.libererReservationsDansTransaction(
        tx,
        order.magasin_id,
        order.numero_commande,
        userId,
      );
      const updated = await tx.commande.update({
        where: { id: order.id },
        data: {
          statut: StatutCommande.ANNULE,
          annulee_le: new Date(),
          historique_statuts: {
            create: {
              statut_precedent: order.statut,
              statut_suivant: StatutCommande.ANNULE,
              modifie_par_id: userId,
            },
          },
        },
        select: orderSelect,
      });
      return updated;
    });
  }

  private async getOrCreateActiveCart(userId: string) {
    const existing = await this.prisma.panier.findFirst({
      where: { utilisateur_id: userId, statut: StatutPanier.ACTIVE },
      select: { id: true },
      orderBy: { cree_le: 'desc' },
    });
    if (existing) return existing;
    return this.prisma.panier.create({
      data: { utilisateur_id: userId },
      select: { id: true },
    });
  }

  private async ownedAddress(userId: string, addressId: string) {
    const address = await this.prisma.adresse.findFirst({
      where: { id: addressId, utilisateur_id: userId },
      select: {
        nom_destinataire: true,
        telephone: true,
        ligne_1: true,
        ligne_2: true,
        ville: true,
        region: true,
        code_postal: true,
        code_pays: true,
      },
    });
    if (!address) throw new BadRequestException('L’adresse de commande doit appartenir à l’utilisateur authentifié.');
    return address;
  }

  private addressSnapshot(address: NonNullable<Awaited<ReturnType<OrdersService['ownedAddress']>>>) {
    return {
      ...(address.nom_destinataire ? { recipient: address.nom_destinataire } : {}),
      ...(address.telephone ? { phone: address.telephone } : {}),
      line1: address.ligne_1,
      ...(address.ligne_2 ? { line2: address.ligne_2 } : {}),
      city: address.ville,
      ...(address.region ? { region: address.region } : {}),
      ...(address.code_postal ? { postalCode: address.code_postal } : {}),
      country: address.code_pays,
    };
  }

  private async assertOwnedOrder(userId: string, orderId: string) {
    const order = await this.prisma.commande.findFirst({
      where: { id: orderId, utilisateur_id: userId },
      select: { id: true },
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
  }
}

function tunisianIban(rib: string): string {
  const rearranged = `${rib}TN00`.replace(/[A-Z]/g, (letter) =>
    String(letter.charCodeAt(0) - 55),
  );
  let remainder = 0;
  for (const digit of rearranged) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  const checkDigits = String(98 - remainder).padStart(2, '0');
  return `TN${checkDigits}${rib}`;
}
