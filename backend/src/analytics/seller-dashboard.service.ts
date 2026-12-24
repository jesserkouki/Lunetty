import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StatutMagasin } from '@prisma/client';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { SellerDashboardPeriod } from './dto/seller-dashboard-query.dto';

interface DashboardWindow {
  current_start: Date;
  current_end: Date;
  previous_start: Date;
  previous_end: Date;
  current_start_day: string;
  current_end_day: string;
}

interface PeriodMetrics {
  periode: 'current' | 'previous';
  chiffre_affaires: string;
  remboursements: string;
  ventes: number;
  commandes: number;
  commandes_a_preparer: number;
  marge: string;
  lignes_sans_cout: number;
  nouveaux_clients: number;
}

export interface DashboardListItem {
  id?: string | null;
  nom: string;
  reference: string | null;
  emplacement_id?: string;
  emplacement?: string;
  quantite_disponible?: number;
  quantite_vendue?: number;
  quantite_reservee?: number;
  seuil_reapprovisionnement?: number;
  disponible?: number;
  telephone?: string | null;
  solde_du?: string;
  commandes?: number;
  numero_commande?: string;
  statut?: string;
  montant?: string;
  devise?: string;
  cree_le?: Date;
}

@Injectable()
export class SellerDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
  ) {}

  async getDashboard(
    userId: string,
    storeId: string,
    period: SellerDashboardPeriod,
  ) {
    const membership = await this.storeAuthorization.requirePermission(
      userId,
      storeId,
      'dashboard.view',
    );
    const permissions = this.storeAuthorization.effectivePermissions(membership);
    const store = await this.prisma.magasin.findFirst({
      where: {
        id: storeId,
        statut: StatutMagasin.ACTIVE,
        supprime_le: null,
      },
      select: { fuseau_horaire: true, devise: true },
    });
    if (!store) throw new NotFoundException('Boutique introuvable.');

    return this.prisma.$transaction(
      async (tx) => {
        const periodDays = period === '7j' ? 7 : period === '30j' ? 30 : 90;
        const [window] = await tx.$queryRaw<DashboardWindow[]>`
          WITH local_clock AS (
            SELECT ${store.fuseau_horaire}::text AS time_zone,
                   ${period}::text AS period,
                   ${periodDays}::int AS period_days,
                   now() AS current_end,
                   now() AT TIME ZONE ${store.fuseau_horaire} AS local_now
          ),
          local_ranges AS (
            SELECT *,
              CASE
                WHEN period = '12m'
                  THEN local_now - interval '12 months'
                ELSE local_now - period_days * interval '1 day'
              END AS current_start_local
            FROM local_clock
          )
          SELECT
            current_start_local AT TIME ZONE time_zone AS current_start,
            current_end,
            (CASE
              WHEN period = '12m'
                THEN current_start_local - interval '12 months'
              ELSE current_start_local - period_days * interval '1 day'
            END) AT TIME ZONE time_zone AS previous_start,
            current_start_local AT TIME ZONE time_zone AS previous_end,
            to_char(current_start_local::date, 'YYYY-MM-DD') AS current_start_day,
            to_char(local_now::date, 'YYYY-MM-DD') AS current_end_day
          FROM local_ranges
        `;
        if (!window) {
          throw new NotFoundException('Impossible de calculer la période du tableau de bord.');
        }

        const [periodMetrics, dailySeries, stockTotals, lowStock, lowStockCount,
          outOfStock, outOfStockCount, dormantProducts, topSales, preparingOrders,
          preparingOrdersCount, clientsTotal, dueClients, dueClientsCount] =
          await Promise.all([
            tx.$queryRaw<PeriodMetrics[]>`
              WITH periods AS (
                SELECT 'current'::text AS period, ${window.current_start}::timestamptz AS starts_at,
                       ${window.current_end}::timestamptz AS ends_at
                UNION ALL
                SELECT 'previous'::text, ${window.previous_start}::timestamptz,
                       ${window.previous_end}::timestamptz
              )
              SELECT period AS periode,
                COALESCE((
                  SELECT SUM(p.amount)
                  FROM paiements p
                  JOIN commandes o ON o.id = p.order_id
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
                    AND p.paid_at >= periods.starts_at AND p.paid_at < periods.ends_at
                ), 0)::text AS chiffre_affaires,
                COALESCE((
                  SELECT SUM(r.amount)
                  FROM remboursements r
                  JOIN commandes o ON o.id = r.order_id
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND r.status::text = 'SUCCEEDED'
                    AND r.processed_at >= periods.starts_at AND r.processed_at < periods.ends_at
                ), 0)::text AS remboursements,
                COALESCE((
                  SELECT COUNT(DISTINCT p.order_id)
                  FROM paiements p
                  JOIN commandes o ON o.id = p.order_id
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
                    AND p.paid_at >= periods.starts_at AND p.paid_at < periods.ends_at
                ), 0)::int AS ventes,
                COALESCE((
                  SELECT COUNT(*)
                  FROM commandes o
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND o.cree_le >= periods.starts_at AND o.cree_le < periods.ends_at
                ), 0)::int AS commandes,
                COALESCE((
                  SELECT COUNT(*)
                  FROM commandes o
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND o.cree_le >= periods.starts_at AND o.cree_le < periods.ends_at
                    AND o.status::text IN ('PAID', 'CONFIRMED', 'PROCESSING')
                ), 0)::int AS commandes_a_preparer,
                COALESCE((
                  SELECT SUM(
                    (a.unit_price - COALESCE(sale_cost.unit_cost, s.purchase_price))
                    * a.quantity
                  )
                  FROM commandes o
                  JOIN articles_commande a ON a.order_id = o.id
                  LEFT JOIN stocks s ON s.id = a.stock_id
                  LEFT JOIN LATERAL (
                    SELECT m.unit_cost
                    FROM mouvements_stock m
                    WHERE m.inventory_id = a.stock_id
                      AND m.type::text = 'SALE'
                      AND m.reference = o.order_number
                    ORDER BY m.cree_le DESC
                    LIMIT 1
                  ) sale_cost ON true
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND EXISTS (
                      SELECT 1 FROM paiements p
                      WHERE p.order_id = o.id
                        AND p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
                        AND p.paid_at >= periods.starts_at AND p.paid_at < periods.ends_at
                    )
                    AND COALESCE(sale_cost.unit_cost, s.purchase_price) IS NOT NULL
                ), 0)::text AS marge,
                COALESCE((
                  SELECT COUNT(*)
                  FROM commandes o
                  JOIN articles_commande a ON a.order_id = o.id
                  LEFT JOIN stocks s ON s.id = a.stock_id
                  LEFT JOIN LATERAL (
                    SELECT m.unit_cost
                    FROM mouvements_stock m
                    WHERE m.inventory_id = a.stock_id
                      AND m.type::text = 'SALE'
                      AND m.reference = o.order_number
                    ORDER BY m.cree_le DESC
                    LIMIT 1
                  ) sale_cost ON true
                  WHERE o.magasin_id = ${storeId}::uuid
                    AND EXISTS (
                      SELECT 1 FROM paiements p
                      WHERE p.order_id = o.id
                        AND p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
                        AND p.paid_at >= periods.starts_at AND p.paid_at < periods.ends_at
                    )
                    AND COALESCE(sale_cost.unit_cost, s.purchase_price) IS NULL
                ), 0)::int AS lignes_sans_cout,
                COALESCE((
                  SELECT COUNT(*)
                  FROM clients_magasins c
                  WHERE c.magasin_id = ${storeId}::uuid
                    AND c.supprime_le IS NULL
                    AND c.cree_le >= periods.starts_at AND c.cree_le < periods.ends_at
                ), 0)::int AS nouveaux_clients
              FROM periods
              ORDER BY period
            `,
            tx.$queryRaw<Array<{ jour: string; chiffre_affaires: string; remboursements: string }>>`
              WITH days AS (
                SELECT generate_series(
                  ${window.current_start_day}::date,
                  ${window.current_end_day}::date,
                  interval '1 day'
                )::date AS day
              ),
              paid_by_day AS (
                SELECT (p.paid_at AT TIME ZONE ${store.fuseau_horaire})::date AS day,
                       SUM(p.amount) AS amount
                FROM paiements p
                JOIN commandes o ON o.id = p.order_id
                WHERE o.magasin_id = ${storeId}::uuid
                  AND p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
                  AND p.paid_at >= ${window.current_start}::timestamptz
                  AND p.paid_at < ${window.current_end}::timestamptz
                GROUP BY 1
              ),
              refunds_by_day AS (
                SELECT (r.processed_at AT TIME ZONE ${store.fuseau_horaire})::date AS day,
                       SUM(r.amount) AS amount
                FROM remboursements r
                JOIN commandes o ON o.id = r.order_id
                WHERE o.magasin_id = ${storeId}::uuid
                  AND r.status::text = 'SUCCEEDED'
                  AND r.processed_at >= ${window.current_start}::timestamptz
                  AND r.processed_at < ${window.current_end}::timestamptz
                GROUP BY 1
              )
              SELECT to_char(days.day, 'YYYY-MM-DD') AS jour,
                     COALESCE(paid_by_day.amount, 0)::text AS chiffre_affaires,
                     COALESCE(refunds_by_day.amount, 0)::text AS remboursements
              FROM days
              LEFT JOIN paid_by_day USING (day)
              LEFT JOIN refunds_by_day USING (day)
              ORDER BY days.day
            `,
            tx.stock.aggregate({
              where: { location: { magasin_id: storeId, est_actif: true } },
              _sum: { quantite_disponible: true, quantite_reservee: true },
            }),
            tx.$queryRaw<DashboardListItem[]>`
              SELECT s.id, COALESCE(s.brand_reference, s.item_type::text, 'Produit') AS nom,
                     s.brand_reference AS reference, l.id AS emplacement_id, l.nom AS emplacement,
                     s.quantity_on_hand AS quantite_disponible,
                     s.quantity_reserved AS quantite_reservee,
                     s.reorder_level AS seuil_reapprovisionnement,
                     s.quantity_on_hand - s.quantity_reserved AS disponible
              FROM stocks s
              JOIN emplacements_stock l ON l.id = s.location_id
              WHERE l.magasin_id = ${storeId}::uuid AND l.is_active = true
                AND s.reorder_level > 0
                AND s.quantity_on_hand - s.quantity_reserved > 0
                AND s.quantity_on_hand - s.quantity_reserved <= s.reorder_level
              ORDER BY s.quantity_on_hand - s.quantity_reserved, s.brand_reference NULLS LAST
              LIMIT 8
            `,
            tx.$queryRaw<Array<{ total: number }>>`
              SELECT COUNT(*)::int AS total
              FROM stocks s
              JOIN emplacements_stock l ON l.id = s.location_id
              WHERE l.magasin_id = ${storeId}::uuid AND l.is_active = true
                AND s.reorder_level > 0
                AND s.quantity_on_hand - s.quantity_reserved > 0
                AND s.quantity_on_hand - s.quantity_reserved <= s.reorder_level
            `,
            tx.$queryRaw<DashboardListItem[]>`
              SELECT s.id, COALESCE(s.brand_reference, s.item_type::text, 'Produit') AS nom,
                     s.brand_reference AS reference, l.id AS emplacement_id, l.nom AS emplacement,
                     s.quantity_on_hand AS quantite_disponible,
                     s.quantity_reserved AS quantite_reservee,
                     s.reorder_level AS seuil_reapprovisionnement,
                     s.quantity_on_hand - s.quantity_reserved AS disponible
              FROM stocks s
              JOIN emplacements_stock l ON l.id = s.location_id
              WHERE l.magasin_id = ${storeId}::uuid AND l.is_active = true
                AND s.quantity_on_hand - s.quantity_reserved <= 0
              ORDER BY s.brand_reference NULLS LAST
              LIMIT 8
            `,
            tx.$queryRaw<Array<{ total: number }>>`
              SELECT COUNT(*)::int AS total
              FROM stocks s
              JOIN emplacements_stock l ON l.id = s.location_id
              WHERE l.magasin_id = ${storeId}::uuid AND l.is_active = true
                AND s.quantity_on_hand - s.quantity_reserved <= 0
            `,
            tx.$queryRaw<DashboardListItem[]>`
              SELECT s.id, COALESCE(s.brand_reference, s.item_type::text, 'Produit') AS nom,
                     s.brand_reference AS reference, l.id AS emplacement_id, l.nom AS emplacement,
                     s.quantity_on_hand AS quantite_disponible,
                     s.quantity_reserved AS quantite_reservee,
                     s.quantity_on_hand - s.quantity_reserved AS disponible
              FROM stocks s
              JOIN emplacements_stock l ON l.id = s.location_id
              WHERE l.magasin_id = ${storeId}::uuid AND l.is_active = true
                AND s.quantity_on_hand > 0
                AND NOT EXISTS (
                  SELECT 1 FROM mouvements_stock m
                  WHERE m.inventory_id = s.id
                    AND m.type::text = 'SALE'
                    AND m.cree_le >= now() - interval '90 days'
                )
              ORDER BY s.quantity_on_hand - s.quantity_reserved DESC, s.brand_reference NULLS LAST
              LIMIT 8
            `,
            tx.$queryRaw<DashboardListItem[]>`
              SELECT a.stock_id AS id,
                     COALESCE(a.instantane_nom_produit, s.brand_reference, a.sku_snapshot, 'Produit') AS nom,
                     a.sku_snapshot AS reference,
                     SUM(a.quantity)::int AS quantite_vendue,
                     SUM(a.line_total)::text AS montant
              FROM articles_commande a
              JOIN commandes o ON o.id = a.order_id
              LEFT JOIN stocks s ON s.id = a.stock_id
              WHERE o.magasin_id = ${storeId}::uuid
                AND EXISTS (
                  SELECT 1 FROM paiements p
                  WHERE p.order_id = o.id
                    AND p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED')
                    AND p.paid_at >= ${window.current_start}::timestamptz
                    AND p.paid_at < ${window.current_end}::timestamptz
                )
              GROUP BY a.stock_id, a.instantane_nom_produit, s.brand_reference, a.sku_snapshot
              ORDER BY SUM(a.quantity) DESC, SUM(a.line_total) DESC
              LIMIT 5
            `,
            tx.$queryRaw<DashboardListItem[]>`
              SELECT o.id, o.order_number AS numero_commande, o.status::text AS statut,
                     o.grand_total::text AS montant, o.currency AS devise, o.cree_le,
                     concat_ws(' ', c.prenom, c.nom) AS nom
              FROM commandes o
              LEFT JOIN clients_magasins c ON c.id = o.client_magasin_id
              WHERE o.magasin_id = ${storeId}::uuid
                AND o.status::text IN ('PAID', 'CONFIRMED', 'PROCESSING')
              ORDER BY o.cree_le ASC
              LIMIT 8
            `,
            tx.commande.count({
              where: {
                magasin_id: storeId,
                statut: { in: ['PAYE', 'CONFIRME', 'EN_TRAITEMENT'] },
              },
            }),
            tx.clientMagasin.count({
              where: { magasin_id: storeId, supprime_le: null },
            }),
            tx.$queryRaw<DashboardListItem[]>`
              WITH paid AS (
                SELECT p.order_id, SUM(p.amount) AS amount
                FROM paiements p
                WHERE p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED')
                GROUP BY p.order_id
              )
              SELECT c.id, concat_ws(' ', c.prenom, c.nom) AS nom, c.telephone,
                     SUM(GREATEST(o.grand_total - COALESCE(paid.amount, 0), 0))::text AS solde_du,
                     COUNT(o.id)::int AS commandes
              FROM clients_magasins c
              JOIN commandes o ON o.client_magasin_id = c.id AND o.magasin_id = c.magasin_id
              LEFT JOIN paid ON paid.order_id = o.id
              WHERE c.magasin_id = ${storeId}::uuid AND c.supprime_le IS NULL
                AND o.status::text NOT IN ('CANCELLED', 'REFUNDED')
              GROUP BY c.id, c.prenom, c.nom, c.telephone
              HAVING SUM(GREATEST(o.grand_total - COALESCE(paid.amount, 0), 0)) > 0
              ORDER BY SUM(GREATEST(o.grand_total - COALESCE(paid.amount, 0), 0)) DESC
              LIMIT 8
            `,
            tx.$queryRaw<Array<{ total: number }>>`
              WITH paid AS (
                SELECT p.order_id, SUM(p.amount) AS amount
                FROM paiements p
                WHERE p.status::text IN ('SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED')
                GROUP BY p.order_id
              ),
              balances AS (
                SELECT c.id,
                       SUM(GREATEST(o.grand_total - COALESCE(paid.amount, 0), 0)) AS amount
                FROM clients_magasins c
                JOIN commandes o ON o.client_magasin_id = c.id AND o.magasin_id = c.magasin_id
                LEFT JOIN paid ON paid.order_id = o.id
                WHERE c.magasin_id = ${storeId}::uuid AND c.supprime_le IS NULL
                  AND o.status::text NOT IN ('CANCELLED', 'REFUNDED')
                GROUP BY c.id
                HAVING SUM(GREATEST(o.grand_total - COALESCE(paid.amount, 0), 0)) > 0
              )
              SELECT COUNT(*)::int AS total FROM balances
            `,
          ]);

        const current = periodMetrics.find((item) => item.periode === 'current');
        const previous = periodMetrics.find((item) => item.periode === 'previous');
        if (!current || !previous) {
          throw new NotFoundException('Les indicateurs du tableau de bord sont indisponibles.');
        }
        const currentRevenue = new Prisma.Decimal(current.chiffre_affaires);
        const currentRefunds = new Prisma.Decimal(current.remboursements);
        const previousRevenue = new Prisma.Decimal(previous.chiffre_affaires);
        const previousRefunds = new Prisma.Decimal(previous.remboursements);
        const currentNet = currentRevenue.sub(currentRefunds);
        const previousNet = previousRevenue.sub(previousRefunds);
        const sumDue = dueClients.reduce(
          (sum, client) => sum.add(client.solde_du ?? '0'),
          new Prisma.Decimal(0),
        );
        const legacyFinancialAlias =
          permissions.has('dashboard.view_financials');
        const canViewRevenue =
          permissions.has('dashboard.view_revenue') || legacyFinancialAlias;
        const canViewFinance =
          permissions.has('dashboard.view_finance') || legacyFinancialAlias;
        const canViewOrders =
          permissions.has('dashboard.view_orders') ||
          permissions.has('orders.view');
        const canViewStock =
          permissions.has('dashboard.view_stock') ||
          permissions.has('inventory.view');
        const canViewCustomers =
          permissions.has('dashboard.view_customers') ||
          permissions.has('clients.read');

        const indicateurs: Record<string, Record<string, unknown>> = {};
        if (canViewOrders) {
          indicateurs.orders = {
            commandes: current.commandes,
            commandes_a_preparer: current.commandes_a_preparer,
          };
        }
        if (canViewStock) {
          indicateurs.stock = {
            quantite_disponible:
              stockTotals._sum.quantite_disponible ?? 0,
            quantite_reservee: stockTotals._sum.quantite_reservee ?? 0,
          };
        }
        if (canViewCustomers) {
          indicateurs.customers = {
            clients_total: clientsTotal,
            nouveaux_clients: current.nouveaux_clients,
            solde_du_total: sumDue.toString(),
          };
        }
        if (canViewRevenue) {
          indicateurs.revenue = {
            chiffre_affaires_paye: current.chiffre_affaires,
            ventes: current.ventes,
          };
        }
        if (canViewFinance) {
          indicateurs.finance = {
            remboursements: current.remboursements,
            marge: current.marge,
            lignes_sans_cout: current.lignes_sans_cout,
            ...(canViewRevenue ? { flux_net: currentNet.toString() } : {}),
          };
        }

        const comparaison: Record<string, unknown> = {};
        if (canViewOrders) {
          comparaison.commandes = comparison(
            current.commandes,
            previous.commandes,
          );
        }
        if (canViewCustomers) {
          comparaison.nouveaux_clients = comparison(
            current.nouveaux_clients,
            previous.nouveaux_clients,
          );
        }
        if (canViewRevenue) {
          comparaison.chiffre_affaires_paye = comparison(
            current.chiffre_affaires,
            previous.chiffre_affaires,
          );
          comparaison.ventes = comparison(current.ventes, previous.ventes);
        }
        if (canViewFinance) {
          comparaison.remboursements = comparison(
            current.remboursements,
            previous.remboursements,
          );
          comparaison.marge = comparison(current.marge, previous.marge);
          if (canViewRevenue) {
            comparaison.flux_net = comparison(
              currentNet.toString(),
              previousNet.toString(),
            );
          }
        }

        const response: Record<string, unknown> = {
          periode: period,
          fuseau_horaire: store.fuseau_horaire,
          indicateurs,
        };
        if (canViewRevenue || canViewFinance) response.devise = store.devise;
        if (Object.keys(comparaison).length) response.comparaison = comparaison;

        if (canViewOrders) {
          response.commandes = {
            ...(canViewRevenue ? { total: current.commandes } : {}),
            a_preparer: current.commandes_a_preparer,
            a_preparer_liste: canViewRevenue
              ? preparingOrders
              : preparingOrders.map(({ montant, devise, ...order }) => order),
            a_preparer_total: preparingOrdersCount,
          };
          response.top_ventes = canViewRevenue
            ? topSales
            : topSales.map(({ montant, ...topSale }) => topSale);
        }
        if (canViewStock) {
          response.inventaire = {
            stock_bas: stockListForDashboard(lowStock),
            stock_bas_total: lowStockCount[0]?.total ?? 0,
            ruptures: stockListForDashboard(outOfStock),
            ruptures_total: outOfStockCount[0]?.total ?? 0,
            produits_dormants: stockListForDashboard(dormantProducts),
          };
        }
        if (canViewCustomers) {
          response.clients = {
            total: clientsTotal,
            nouveaux: current.nouveaux_clients,
            solde_du: dueClients,
            solde_du_total: sumDue.toString(),
            solde_du_clients_total: dueClientsCount[0]?.total ?? 0,
          };
        }

        if (canViewRevenue || canViewFinance) {
          response.serie_journaliere = dailySeries
            .map((day) => {
              const point: Record<string, unknown> = { jour: day.jour };
              if (canViewRevenue) {
                point.chiffre_affaires = day.chiffre_affaires;
              }
              if (canViewFinance) {
                point.remboursements = day.remboursements;
                if (canViewRevenue) {
                  point.flux_net = new Prisma.Decimal(day.chiffre_affaires)
                    .sub(day.remboursements)
                    .toString();
                }
              }
              return point;
            });
        }

        const aFaire: Record<string, unknown> = {};
        if (canViewOrders) {
          aFaire.commandes = canViewRevenue
            ? preparingOrders
            : preparingOrders.map(({ montant, devise, ...order }) => order);
        }
        if (canViewStock) {
          aFaire.ruptures = stockListForDashboard(outOfStock);
          aFaire.stock_bas = stockListForDashboard(lowStock);
        }
        if (canViewCustomers) aFaire.clients_solde_du = dueClients;
        if (Object.keys(aFaire).length) response.a_faire = aFaire;

        return response;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}

function stockListForDashboard(items: DashboardListItem[]) {
  return items.map(({ montant, devise, solde_du, ...item }) => item);
}

function comparison(currentValue: string | number, previousValue: string | number) {
  const current = new Prisma.Decimal(currentValue);
  const previous = new Prisma.Decimal(previousValue);
  return {
    precedent: previous.toString(),
    variation_pct: previous.isZero()
      ? current.isZero()
        ? '0'
        : null
      : current.sub(previous).div(previous.abs()).mul(100).toDecimalPlaces(1).toString(),
  };
}
