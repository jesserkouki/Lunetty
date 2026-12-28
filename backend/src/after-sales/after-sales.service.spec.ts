import {
  CanalVenteCommande,
  Prisma,
  StatutRappelApresVente,
  TypeMouvementFidelite,
} from '@prisma/client';
import { AfterSalesService } from './after-sales.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { AuditService } from '../audit/audit.service';

describe('AfterSalesService', () => {
  const invoice = {
    id: 'invoice-1',
    magasin_id: 'store-1',
    commande_id: 'order-1',
    mode: 'TEST',
    total_ttc: new Prisma.Decimal('101.500'),
    total_timbre: new Prisma.Decimal('1.500'),
    emise_le: new Date('2026-01-01T00:00:00.000Z'),
    lignes: [{ total_ttc: new Prisma.Decimal('100.000') }],
    commande: {
      client_magasin_id: 'client-1',
      canal_vente: CanalVenteCommande.COMPTOIR,
      articles: [],
    },
  };

  function createService(netPayment: string, existingAward: boolean) {
    const tx = {
      factureComptoir: {
        findFirst: jest.fn().mockResolvedValue(invoice),
      },
      configurationFideliteMagasin: {
        findUnique: jest.fn().mockResolvedValue({
          actif: true,
          points_par_dinar: new Prisma.Decimal(1),
          expiration_mois: 12,
        }),
      },
      paiement: {
        findMany: jest.fn().mockResolvedValue([
          {
            montant: new Prisma.Decimal(netPayment),
            remboursements: [],
          },
        ]),
      },
      reglesRappelsApresVente: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      compteFideliteMagasin: {
        upsert: jest.fn().mockResolvedValue({
          id: 'account-1',
          solde_points: 0,
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'account-1',
          magasin_id: 'store-1',
          client_magasin_id: 'client-1',
          solde_points: 0,
        }),
        update: jest.fn(),
      },
      $queryRaw: jest.fn(),
      mouvementPointFidelite: {
        findUnique: jest
          .fn()
          .mockResolvedValue(existingAward ? { id: 'movement-1' } : null),
        create: jest.fn(),
      },
      rappelApresVente: {
        updateMany: jest.fn(),
      },
      clientMagasin: {
        findFirst: jest.fn(),
      },
      consentementCommunicationMagasin: {
        findMany: jest.fn(),
      },
    };
    const service = new AfterSalesService(
      {} as PrismaService,
      {} as StoreAuthorizationService,
      {} as AuditService,
    );
    return { service, tx };
  }

  it('awards product points only after full payment, excluding stamp duty', async () => {
    const { service, tx } = createService('101.500', false);

    await service.onInvoiceIssued(tx as never, invoice.id);

    expect(tx.mouvementPointFidelite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          points: 100,
          type: TypeMouvementFidelite.ATTRIBUTION,
          note: expect.stringContaining('hors timbre'),
        }),
      }),
    );
    expect(tx.compteFideliteMagasin.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { solde_points: { increment: 100 } },
      }),
    );
  });

  it('does not award points while any invoice balance remains', async () => {
    const { service, tx } = createService('100.000', false);

    await service.onInvoiceIssued(tx as never, invoice.id);

    expect(tx.mouvementPointFidelite.create).not.toHaveBeenCalled();
    expect(tx.compteFideliteMagasin.upsert).not.toHaveBeenCalled();
  });

  it('does not award a second time for the same counter order', async () => {
    const { service, tx } = createService('101.500', true);

    await service.onInvoiceIssued(tx as never, invoice.id);

    expect(tx.mouvementPointFidelite.create).not.toHaveBeenCalled();
    expect(tx.compteFideliteMagasin.update).not.toHaveBeenCalled();
  });

  it('does not process online orders for loyalty or after-sales reminders', async () => {
    const { service, tx } = createService('101.500', false);
    tx.factureComptoir.findFirst.mockResolvedValue({
      ...invoice,
      commande: {
        ...invoice.commande,
        canal_vente: CanalVenteCommande.EN_LIGNE,
      },
    });

    await service.onInvoiceIssued(tx as never, invoice.id);

    expect(tx.configurationFideliteMagasin.findUnique).not.toHaveBeenCalled();
    expect(tx.reglesRappelsApresVente.findUnique).not.toHaveBeenCalled();
    expect(tx.mouvementPointFidelite.create).not.toHaveBeenCalled();
  });

  it('cancels pending, failed, and in-progress reminders on a newer optical sale', async () => {
    const { service, tx } = createService('101.500', false);
    tx.reglesRappelsApresVente.findUnique.mockResolvedValue({
      controle_vue_actif: true,
      controle_vue_mois: 12,
      lentilles_actif: false,
    });
    tx.factureComptoir.findFirst.mockResolvedValue({
      ...invoice,
      commande: {
        ...invoice.commande,
        articles: [
          {
            stock: {
              type_article: 'MONTURE',
              duree_approvisionnement_lentilles_jours: null,
            },
          },
        ],
      },
    });
    tx.clientMagasin.findFirst.mockResolvedValue({
        utilisateur_id: 'user-1',
        email: 'client@example.com',
      });
    tx.consentementCommunicationMagasin.findMany.mockResolvedValue([]);

    await service.onInvoiceIssued(tx as never, invoice.id);

    expect(tx.rappelApresVente.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          statut: {
            in: [
              StatutRappelApresVente.EN_ATTENTE,
              StatutRappelApresVente.ECHEC,
              StatutRappelApresVente.EN_COURS,
            ],
          },
        }),
        data: { statut: StatutRappelApresVente.ANNULE },
      }),
    );
  });

  it('expires only the remaining points in an expired lot', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'account-1' }]),
      compteFideliteMagasin: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'account-1',
          magasin_id: 'store-1',
          client_magasin_id: 'client-1',
        }),
        upsert: jest.fn().mockResolvedValue({
          id: 'account-1',
          solde_points: 90,
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'account-1',
          magasin_id: 'store-1',
          client_magasin_id: 'client-1',
          solde_points: 90,
        }),
        update: jest.fn(),
      },
      mouvementPointFidelite: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'lot-1', points: 100 },
        ]),
        findUnique: jest.fn().mockResolvedValue(null),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { points: -10 },
        }),
        create: jest.fn(),
      },
    };
    const prisma = {
      mouvementPointFidelite: {
        findMany: jest.fn().mockResolvedValue([{ compte_id: 'account-1' }]),
      },
      rappelApresVente: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(
        (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    };
    const service = new AfterSalesService(
      prisma as unknown as PrismaService,
      {} as StoreAuthorizationService,
      {} as AuditService,
    );

    await service.processDueReminders(new Date('2027-01-01T00:00:00.000Z'));

    expect(tx.mouvementPointFidelite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lot_origine_id: 'lot-1',
          type: TypeMouvementFidelite.EXPIRATION,
          points: -90,
          cle_idempotence: 'expiry:lot-1',
        }),
      }),
    );
    expect(tx.compteFideliteMagasin.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { solde_points: { decrement: 90 } },
      }),
    );
  });

  it('sends an email reminder with generic copy and no medical data', async () => {
    const previousEnv = {
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.RESEND_FROM_EMAIL,
      unsubscribe: process.env.AFTER_SALES_UNSUBSCRIBE_URL,
    };
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_FROM_EMAIL = 'shop@example.test';
    process.env.AFTER_SALES_UNSUBSCRIBE_URL =
      'https://example.test/unsubscribe';
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true } as Response);
    let fetchBody: { text?: string } | null = null;
    let fetchUrl: unknown;
    const service = new AfterSalesService(
      {} as PrismaService,
      {} as StoreAuthorizationService,
      {} as AuditService,
    );

    try {
      await (
        service as unknown as {
          sendReminderEmail: (
            email: string,
            storeName: string,
            token: string,
          ) => Promise<void>;
        }
      ).sendReminderEmail(
        'client@example.test',
        'Optique Test',
        'unsubscribe-token',
      );
      fetchUrl = fetchSpy.mock.calls[0]?.[0];
      fetchBody = JSON.parse(
        String(fetchSpy.mock.calls[0]?.[1]?.body),
      ) as { text?: string };
    } finally {
      fetchSpy.mockRestore();
      if (previousEnv.apiKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = previousEnv.apiKey;
      if (previousEnv.from === undefined) delete process.env.RESEND_FROM_EMAIL;
      else process.env.RESEND_FROM_EMAIL = previousEnv.from;
      if (previousEnv.unsubscribe === undefined) {
        delete process.env.AFTER_SALES_UNSUBSCRIBE_URL;
      } else {
        process.env.AFTER_SALES_UNSUBSCRIBE_URL = previousEnv.unsubscribe;
      }
    }

    expect(fetchUrl).toBe('https://api.resend.com/emails');
    expect(fetchBody?.text).toContain('reprendre contact');
    expect(fetchBody?.text).not.toContain('sphere');
    expect(fetchBody?.text).not.toContain('cylindre');
  });
});
