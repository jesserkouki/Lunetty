import { RoleMembre, StatutMagasin } from '@prisma/client';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { SellerDashboardService } from './seller-dashboard.service';

describe('SellerDashboardService', () => {
  it('returns period metrics and lists from the authorized store only', async () => {
    const rawResults: unknown[] = [
      [{
        current_start: new Date('2026-12-01T10:00:00.000Z'),
        current_end: new Date('2026-12-31T10:00:00.000Z'),
        previous_start: new Date('2026-11-01T10:00:00.000Z'),
        previous_end: new Date('2026-12-01T10:00:00.000Z'),
        current_start_day: '2026-12-01',
        current_end_day: '2026-12-31',
      }],
      [
        {
          periode: 'current',
          chiffre_affaires: '1234.567',
          remboursements: '100.111',
          ventes: 2,
          commandes: 4,
          commandes_a_preparer: 2,
          marge: '250.500',
          lignes_sans_cout: 1,
          nouveaux_clients: 3,
        },
        {
          periode: 'previous',
          chiffre_affaires: '1000.000',
          remboursements: '50.000',
          ventes: 1,
          commandes: 2,
          commandes_a_preparer: 1,
          marge: '200.000',
          lignes_sans_cout: 0,
          nouveaux_clients: 1,
        },
      ],
      [{ jour: '2026-12-30', chiffre_affaires: '1234.567', remboursements: '100.111' }],
      [{ id: 'low-id', nom: 'Monture', disponible: 2 }],
      [{ total: 1 }],
      [{ id: 'out-id', nom: 'Lentilles', disponible: 0 }],
      [{ total: 1 }],
      [{ id: 'dormant-id', nom: 'Monture dormante' }],
      [{
        id: 'stock-id',
        nom: 'Monture',
        quantite_vendue: 3,
        montant: '450.000',
      }],
      [{ id: 'order-id', nom: 'Client', montant: '150.000' }],
      [
        { id: 'client-id', nom: 'Client A', solde_du: '12.345', commandes: 1 },
        { id: 'client-id-2', nom: 'Client B', solde_du: '2.000', commandes: 1 },
      ],
      [{ total: 2 }],
    ];
    const tx = {
      $queryRaw: jest.fn().mockImplementation(() => Promise.resolve(rawResults.shift())),
      stock: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { quantite_disponible: 10, quantite_reservee: 2 },
        }),
      },
      commande: { count: jest.fn().mockResolvedValue(2) },
      clientMagasin: { count: jest.fn().mockResolvedValue(8) },
    };
    const prisma = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue({
          fuseau_horaire: 'Africa/Tunis',
          devise: 'TND',
        }),
      },
      $transaction: jest.fn((operation: (transaction: typeof tx) => Promise<unknown>) =>
        operation(tx),
      ),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.PROPRIETAIRE }),
      effectivePermissions: jest.fn().mockReturnValue(new Set([
        'dashboard.view',
        'dashboard.view_financials',
        'orders.view',
        'inventory.view',
        'clients.read',
      ])),
    };
    const service = new SellerDashboardService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
    );

    const result = await service.getDashboard('manager-a', 'store-a', '30j');

    expect(result.indicateurs).toMatchObject({
      revenue: {
        chiffre_affaires_paye: '1234.567',
        ventes: 2,
      },
      finance: {
        remboursements: '100.111',
        flux_net: '1134.456',
        marge: '250.500',
        lignes_sans_cout: 1,
      },
      orders: { commandes: 4, commandes_a_preparer: 2 },
      stock: { quantite_disponible: 10, quantite_reservee: 2 },
      customers: {
        clients_total: 8,
        nouveaux_clients: 3,
        solde_du_total: '14.345',
      },
    });
    expect(result.comparaison).toMatchObject({
      chiffre_affaires_paye: { precedent: '1000', variation_pct: '23.5' },
      commandes: { precedent: '2', variation_pct: '100' },
      nouveaux_clients: { precedent: '1', variation_pct: '200' },
    });
    expect(result.top_ventes).toEqual([
      expect.objectContaining({ quantite_vendue: 3, montant: '450.000' }),
    ]);
    expect(result.a_faire).toMatchObject({
      commandes: [{ id: 'order-id' }],
      ruptures: [{ id: 'out-id' }],
      stock_bas: [{ id: 'low-id' }],
      clients_solde_du: [{ id: 'client-id' }, { id: 'client-id-2' }],
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'manager-a',
      'store-a',
      'dashboard.view',
    );
    expect(prisma.magasin.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'store-a',
        statut: StatutMagasin.ACTIVE,
        supprime_le: null,
      },
      select: { fuseau_horaire: true, devise: true },
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(12);
    expect(tx.$queryRaw.mock.calls[1][0].join(' ')).toContain('period AS periode');
    expect(tx.$queryRaw.mock.calls[0][0].join(' ')).toContain('local_now - period_days');
    expect(tx.$queryRaw.mock.calls[10][0].join(' ')).toContain('GREATEST');
    for (const [queryStrings, ...parameters] of tx.$queryRaw.mock.calls.slice(1)) {
      expect(queryStrings.join(' ')).toContain('magasin_id');
      expect(parameters).toContain('store-a');
    }
  });

  it('does not query dashboard data when the user is not an active store member', async () => {
    const prisma = {
      magasin: { findFirst: jest.fn() },
      $transaction: jest.fn(),
    };
    const authorization = {
      requirePermission: jest.fn().mockRejectedValue(new Error('Forbidden')),
      effectivePermissions: jest.fn(),
    };
    const service = new SellerDashboardService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
    );

    await expect(
      service.getDashboard('manager-b', 'store-a', '7j'),
    ).rejects.toThrow('Forbidden');
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      'manager-b',
      'store-a',
      'dashboard.view',
    );
    expect(prisma.magasin.findFirst).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not expose monetary dashboard fields to the default order and stock profile', async () => {
    const rawResults: unknown[] = [
      [{ current_start: new Date(), current_end: new Date(), previous_start: new Date(), previous_end: new Date(), current_start_day: '2026-12-01', current_end_day: '2026-12-31' }],
      [
        { periode: 'current', chiffre_affaires: '999999', remboursements: '999', ventes: 2, commandes: 4, commandes_a_preparer: 2, marge: '250', lignes_sans_cout: 1, nouveaux_clients: 3 },
        { periode: 'previous', chiffre_affaires: '900000', remboursements: '100', ventes: 1, commandes: 2, commandes_a_preparer: 1, marge: '200', lignes_sans_cout: 0, nouveaux_clients: 1 },
      ],
      [{ jour: '2026-12-30', chiffre_affaires: '999999', remboursements: '999' }],
      [{ id: 'low-id', nom: 'Monture', disponible: 2, montant: '999999' }],
      [{ total: 1 }],
      [{ id: 'out-id', nom: 'Lentilles', disponible: 0, montant: '999999' }],
      [{ total: 1 }],
      [{ id: 'dormant-id', nom: 'Monture dormante' }],
      [{ id: 'stock-id', nom: 'Monture', quantite_vendue: 3, montant: '450.000' }],
      [{ id: 'order-id', nom: 'Client', montant: '150.000', devise: 'TND' }],
      [],
      [{ total: 2 }],
    ];
    const tx = {
      $queryRaw: jest.fn().mockImplementation(() => Promise.resolve(rawResults.shift())),
      stock: { aggregate: jest.fn().mockResolvedValue({ _sum: { quantite_disponible: 10, quantite_reservee: 2 } }) },
      commande: { count: jest.fn().mockResolvedValue(2) },
      clientMagasin: { count: jest.fn().mockResolvedValue(8) },
    };
    const prisma = {
      magasin: { findFirst: jest.fn().mockResolvedValue({ fuseau_horaire: 'Africa/Tunis', devise: 'TND' }) },
      $transaction: jest.fn((operation: (transaction: typeof tx) => Promise<unknown>) => operation(tx)),
    };
    const authorization = {
      requirePermission: jest.fn().mockResolvedValue({ role: RoleMembre.EMPLOYE }),
      effectivePermissions: jest.fn().mockReturnValue(new Set([
        'dashboard.view',
        'dashboard.view_orders',
        'dashboard.view_stock',
      ])),
    };
    const service = new SellerDashboardService(prisma as unknown as PrismaService, authorization as unknown as StoreAuthorizationService);

    const result = await service.getDashboard('employee-id', 'store-a', '30j');
    const serialized = JSON.stringify(result);
    const forbiddenKeys = [
      'montant', 'devise', 'chiffre_affaires', 'chiffre_affaires_paye',
      'remboursements', 'flux_net', 'marge', 'prix', 'prix_achat',
      'solde_du', 'solde_du_total', 'valeur', 'valeur_achat', 'valeur_vente',
    ];
    for (const key of forbiddenKeys) {
      expect(serialized).not.toMatch(new RegExp(`"${key}"\\s*:`));
    }
    expect(serialized).not.toContain('999999');
    expect(serialized).not.toContain('450.000');
  });
});
