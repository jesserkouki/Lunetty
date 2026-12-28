import {
  CanalVenteCommande,
  ModeDocumentFiscal,
  Prisma,
  RoleMembre,
  RolePlateforme,
  StatutAdhesion,
  StatutCommande,
  StatutMagasin,
  StatutUtilisateur,
  TypeArticleStock,
  TypeSequenceDocumentFiscal,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../src/audit/audit.service';
import { AfterSalesService } from '../src/after-sales/after-sales.service';
import { StoreAuthorizationService } from '../src/common/guards/store-authorization.service';
import { InvoicingService } from '../src/invoicing/invoicing.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Counter invoice numbering concurrency (PostgreSQL integration)', () => {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  const batchSize = 8;
  let prisma: PrismaService | undefined;
  let service: InvoicingService;
  const ownerId = randomUUID();
  const storeId = randomUUID();
  const clientId = randomUUID();
  const orderIds = Array.from({ length: batchSize }, () => randomUUID());

  beforeAll(async () => {
    if (!testDatabaseUrl) return;
    const applicationUrl = process.env.DATABASE_URL;
    const parsedUrl = new URL(testDatabaseUrl);
    const isLocalComposeEndpoint =
      (parsedUrl.hostname === 'postgres' && parsedUrl.port === '5432') ||
      (parsedUrl.hostname === '127.0.0.1' && parsedUrl.port === '5433');
    if (applicationUrl !== testDatabaseUrl) {
      throw new Error(
        'DATABASE_URL must exactly match TEST_DATABASE_URL for invoice concurrency tests.',
      );
    }
    if (
      !isLocalComposeEndpoint ||
      parsedUrl.pathname !== '/lunetty_invoice_test'
    ) {
      throw new Error(
        'Invoice concurrency tests only run on local Compose PostgreSQL database lunetty_invoice_test.',
      );
    }

    prisma = new PrismaService();
    await prisma.$connect();
    const authorization = new StoreAuthorizationService(prisma);
    const audit = new AuditService(prisma, authorization);
    const afterSales = new AfterSalesService(prisma, authorization, audit);
    service = new InvoicingService(prisma, authorization, audit, afterSales);
  });

  it('issues concurrent invoices with unique, gap-free sequence numbers', async () => {
    if (!testDatabaseUrl || !prisma) {
      console.warn(
        'TEST_DATABASE_URL is not configured; invoice concurrency integration test skipped.',
      );
      return;
    }

    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const lineHt = new Prisma.Decimal('84.034');
    const lineVat = new Prisma.Decimal('15.966');
    const agreedTtc = new Prisma.Decimal('100.000');

    await prisma.utilisateur.create({
      data: {
        id: ownerId,
        role: RolePlateforme.VENDEUR,
        prenom: 'Invoice',
        nom: 'Concurrency',
        email: `${ownerId}@example.test`,
        empreinte_mot_de_passe: 'integration-test',
        statut: StatutUtilisateur.ACTIVE,
      },
    });
    await prisma.magasin.create({
      data: {
        id: storeId,
        nom: 'Invoice concurrency test',
        slug: `invoice-concurrency-${storeId}`,
        statut: StatutMagasin.ACTIVE,
        offre_vendeur_snapshot: { features: { stock_management: true } },
      },
    });
    await prisma.membreMagasin.create({
      data: {
        magasin_id: storeId,
        utilisateur_id: ownerId,
        role: RoleMembre.PROPRIETAIRE,
        statut: StatutAdhesion.ACTIVE,
      },
    });
    await prisma.clientMagasin.create({
      data: {
        id: clientId,
        magasin_id: storeId,
        prenom: 'Client',
        nom: 'Test',
        email: `${clientId}@example.test`,
        adresse_ligne: '1 rue du test',
        adresse_ville: 'Tunis',
      },
    });
    await prisma.configurationFacturationMagasin.create({
      data: {
        magasin_id: storeId,
        raison_sociale: 'Optique test',
        adresse_fiscale: 'Adresse de test',
        identifiant_fiscal: 'MF-TEST-1',
        format_numero_facture: 'FAC-{SEQ:6}',
        format_numero_avoir: 'AV-{SEQ:6}',
        montant_timbre: new Prisma.Decimal(0),
        timbre_a_rendre_avoir: false,
        taux_tva: {
          create: Object.values(TypeArticleStock).map((categorie) => ({
            categorie,
            taux: new Prisma.Decimal('19'),
            effectif_le: today,
          })),
        },
      },
    });

    await prisma.commande.createMany({
      data: orderIds.map((id, index) => ({
        id,
        numero_commande: `LUN-INV-CONC-${storeId.slice(0, 8)}-${index}`,
        profil_client_id: null,
        magasin_id: storeId,
        canal_vente: CanalVenteCommande.COMPTOIR,
        client_magasin_id: clientId,
        statut: StatutCommande.TERMINE,
        devise: 'TND',
        sous_total: lineHt,
        total_taxes: lineVat,
        total_timbre_fiscal: new Prisma.Decimal(0),
        total_general: agreedTtc,
        ventilation_taxes: {
          mode_prix: 'TTC',
          total_ht: lineHt.toString(),
          total_tva: lineVat.toString(),
          total_timbre: '0',
          total_ttc: agreedTtc.toString(),
        },
        passee_le: now,
        terminee_le: now,
      })),
    });
    await prisma.articleCommande.createMany({
      data: orderIds.map((commande_id, index) => ({
        commande_id,
        instantane_nom_produit: `Monture ${index + 1}`,
        instantane_variante: { type_article: TypeArticleStock.MONTURE },
        quantite: 1,
        prix_unitaire: agreedTtc,
        total_ligne: agreedTtc,
        instantane_taxe: {
          categorie: TypeArticleStock.MONTURE,
          devise: 'TND',
          mode_prix: 'TTC',
          taux_tva: '19',
          total_ht: lineHt.toString(),
          total_tva: lineVat.toString(),
          total_ttc: agreedTtc.toString(),
        },
      })),
    });

    const previews = await Promise.all(
      orderIds.map((orderId) => service.previewInvoice(ownerId, storeId, orderId)),
    );
    const issued = await Promise.all([
      ...orderIds.map((orderId, index) =>
        service.issueInvoice(ownerId, storeId, orderId, {
          confirmation: true,
          preview_hash: previews[index].preview_hash,
        }),
      ),
      service.issueInvoice(ownerId, storeId, orderIds[0], {
        confirmation: true,
        preview_hash: previews[0].preview_hash,
      }),
    ]);

    const invoices = await prisma.factureComptoir.findMany({
      where: {
        magasin_id: storeId,
        mode: ModeDocumentFiscal.TEST,
      },
      select: { id: true, numero: true, numero_sequence: true },
      orderBy: { numero_sequence: 'asc' },
    });
    const sequence = await prisma.sequenceDocumentFiscal.findUniqueOrThrow({
      where: {
        magasin_id_type_document_mode: {
          magasin_id: storeId,
          type_document: TypeSequenceDocumentFiscal.FACTURE,
          mode: ModeDocumentFiscal.TEST,
        },
      },
      select: { dernier_numero: true },
    });

    expect(issued).toHaveLength(batchSize + 1);
    expect(invoices).toHaveLength(batchSize);
    expect(new Set(invoices.map((invoice) => invoice.numero)).size).toBe(
      batchSize,
    );
    expect(invoices.map((invoice) => invoice.numero_sequence)).toEqual(
      Array.from({ length: batchSize }, (_, index) => index + 1),
    );
    expect(sequence.dernier_numero).toBe(batchSize);
    expect(issued.at(-1)?.id).toBe(issued[0].id);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });
});
