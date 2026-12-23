"use client";

import Link from "next/link";
import { LockedItem } from "../ui/LockedItem";
import { formatCurrency, formatDateShort } from "./formatters";
import { IconCustomers, IconInventory, IconOrders, IconTrendingUp } from "../ui/Icons";

interface OpticianDashboardProps {
  data: Record<string, unknown>;
  isLoading: boolean;
  range: string;
  onRangeChange: (newRange: string) => void;
  portal?: "optician" | "employee";
  permissions?: string[];
}

type DashboardRecord = Record<string, unknown>;

function asRecord(value: unknown): DashboardRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as DashboardRecord)
    : {};
}

function asRecords(value: unknown): DashboardRecord[] {
  return Array.isArray(value) ? value.map(asRecord) : [];
}

function comparisonText(comparison: unknown): string {
  const variation = asRecord(comparison).variation_pct;
  if (variation === null || variation === undefined) return "";
  const value = Number(variation);
  if (!Number.isFinite(value)) return "";
  return `${value > 0 ? "+" : ""}${value.toLocaleString("fr-TN", {
    maximumFractionDigits: 1,
  })} % vs période précédente`;
}

function amountLabel(value: unknown, currency: string, emptyLabel: string): string {
  if (value === null || value === undefined) return "Non disponible";
  if (Number(value) === 0) return emptyLabel;
  return formatCurrency(value, currency);
}

export function OpticianDashboard({
  data,
  isLoading,
  range,
  onRangeChange,
  portal = "optician",
  permissions = [],
}: OpticianDashboardProps) {
  const employeePermissions = new Set(permissions);
  const canViewDashboardPermission = (code: string) =>
    portal !== "employee" || employeePermissions.has(code);
  const dashboard = asRecord(data.sellerDashboard);
  const indicatorBlocks = asRecord(dashboard.indicateurs);
  const revenueIndicators = asRecord(indicatorBlocks.revenue);
  const financeIndicators = asRecord(indicatorBlocks.finance);
  const orderIndicators = asRecord(indicatorBlocks.orders);
  const stockIndicators = asRecord(indicatorBlocks.stock);
  const customerIndicators = asRecord(indicatorBlocks.customers);
  const indicators = {
    chiffre_affaires_paye: revenueIndicators.chiffre_affaires_paye,
    flux_net: financeIndicators.flux_net,
    remboursements: financeIndicators.remboursements,
    ventes: revenueIndicators.ventes,
    commandes: orderIndicators.commandes,
    commandes_a_preparer: orderIndicators.commandes_a_preparer,
    quantite_disponible: stockIndicators.quantite_disponible,
    quantite_reservee: stockIndicators.quantite_reservee,
    marge: financeIndicators.marge,
    lignes_sans_cout: financeIndicators.lignes_sans_cout,
    clients_total: customerIndicators.clients_total,
    nouveaux_clients: customerIndicators.nouveaux_clients,
    solde_du_total: customerIndicators.solde_du_total,
  };
  const comparisons = asRecord(dashboard.comparaison);
  const orders = asRecord(dashboard.commandes);
  const inventory = asRecord(dashboard.inventaire);
  const clients = asRecord(dashboard.clients);
  const actions = asRecord(dashboard.a_faire);
  const currency = typeof dashboard.devise === "string" ? dashboard.devise : "TND";
  const dailySeries = Object.prototype.hasOwnProperty.call(dashboard, "serie_journaliere")
    ? asRecords(dashboard.serie_journaliere)
    : [];
  const topSales = Object.prototype.hasOwnProperty.call(dashboard, "top_ventes")
    ? asRecords(dashboard.top_ventes)
    : [];
  const prepOrders = asRecords(actions.commandes);
  const outOfStock = asRecords(actions.ruptures);
  const lowStock = asRecords(actions.stock_bas);
  const dueClients = asRecords(actions.clients_solde_du);
  const maxTrend = Math.max(
    ...dailySeries.map((point) =>
      Math.max(
        Number(point.chiffre_affaires ?? 0),
        Number(point.remboursements ?? 0),
      ),
    ),
    1,
  );
  const hasActivity = dailySeries.some(
    (point) =>
      Number(point.chiffre_affaires ?? 0) > 0 ||
      Number(point.remboursements ?? 0) > 0,
  );

  if (isLoading) {
    return (
      <div className="opt-dashboard-wrap opt-dashboard-skeleton" aria-label="Chargement du tableau de bord" aria-busy="true">
        <div className="opt-dash-header">
          <div className="opt-skeleton-heading">
            <span className="opt-skeleton-line wide" />
            <span className="opt-skeleton-line" />
          </div>
          <span className="opt-skeleton-control" />
        </div>
        <div className="opt-kpi-grid">
          {Array.from({ length: 5 }, (_, index) => (
            <div className="opt-kpi-card" key={index}>
              <span className="opt-skeleton-line" />
              <span className="opt-skeleton-value" />
              <span className="opt-skeleton-line short" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const loadError =
    typeof data.sellerDashboardError === "string" ? data.sellerDashboardError : "";
  const hasAnyDashboardBlock =
    Object.keys(indicatorBlocks).length > 0 ||
    Object.prototype.hasOwnProperty.call(dashboard, "commandes") ||
    Object.prototype.hasOwnProperty.call(dashboard, "inventaire") ||
    Object.prototype.hasOwnProperty.call(dashboard, "clients") ||
    Object.prototype.hasOwnProperty.call(dashboard, "top_ventes") ||
    Object.prototype.hasOwnProperty.call(dashboard, "serie_journaliere") ||
    Object.prototype.hasOwnProperty.call(dashboard, "a_faire");
  const comparisonUnavailable = [
    comparisons.chiffre_affaires_paye,
    comparisons.flux_net,
    comparisons.commandes,
    comparisons.nouveaux_clients,
  ].some((comparison) => comparisonText(comparison) === "");
  const dashboardHref = (opticianHref: string) =>
    portal === "employee" ? "/employee/dashboard" : opticianHref;

  return (
    <div className="opt-dashboard-wrap">
      <div className="opt-dash-header">
        <div className="opt-dash-header-title">
          <h2>Vue d&apos;ensemble de la boutique</h2>
          <p className="opt-dash-sub">Indicateurs calculés à partir des données réelles de la boutique.</p>
          {comparisonUnavailable && (
            <p className="opt-dash-sub opt-comparison-unavailable">
              Comparaison indisponible
            </p>
          )}
        </div>
        <div className="opt-period-selector" role="group" aria-label="Période du tableau de bord">
          {[
            { value: "7d", label: "7 j" },
            { value: "30d", label: "30 j" },
            { value: "90d", label: "90 j" },
            { value: "12m", label: "12 mois" },
          ].map((period) => (
            <button
              aria-pressed={range === period.value}
              className={`opt-period-segment${range === period.value ? " active" : ""}`}
              key={period.value}
              onClick={() => onRangeChange(period.value)}
              type="button"
            >
              {period.label}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <p className="opt-dashboard-error" role="alert">
          Impossible de charger les données du tableau de bord : {loadError}
        </p>
      )}
      {!hasAnyDashboardBlock && (
        <p className="muted">
          Bienvenue dans votre espace boutique. Aucun bloc du tableau de bord n’est autorisé pour votre compte.
        </p>
      )}
      <div className="opt-kpi-grid">
        {portal === "employee" && !canViewDashboardPermission("dashboard.view_revenue") ? (
          <LockedItem ownerOnly={false} className="opt-kpi-card gold-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Chiffre d&apos;affaires payé</span>
            </div>
            <div className="opt-kpi-value">Réservé au propriétaire</div>
          </LockedItem>
        ) : Object.prototype.hasOwnProperty.call(revenueIndicators, "chiffre_affaires_paye") && (
        <Link className="opt-kpi-card gold-accent" href={dashboardHref("/optician/orders?payees=1")}>
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Chiffre d&apos;affaires payé</span>
            <span className="opt-kpi-icon-bubble gold"><IconTrendingUp height={18} width={18} /></span>
          </div>
          <div className="opt-kpi-value">
            {amountLabel(indicators.chiffre_affaires_paye, currency, "Aucune vente encaissée")}
          </div>
          <div className="opt-kpi-comparison neutral">{comparisonText(comparisons.chiffre_affaires_paye)}</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill neutral">
              {indicators.ventes === null ? "Non disponible" : `${Number(indicators.ventes ?? 0)} vente(s)`}
            </span>
            <span className="opt-kpi-subtext">Paiements réussis</span>
          </div>
        </Link>
        )}

        {portal === "employee" && !canViewDashboardPermission("dashboard.view_finance") ? (
          <LockedItem ownerOnly={false} className="opt-kpi-card blue-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Flux net</span>
            </div>
            <div className="opt-kpi-value">Réservé au propriétaire</div>
          </LockedItem>
        ) : Object.prototype.hasOwnProperty.call(financeIndicators, "remboursements") && (
        <Link className="opt-kpi-card blue-accent" href={dashboardHref("/optician/transactions?remboursements=1")}>
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Flux net</span>
            <span className="opt-kpi-icon-bubble blue"><IconTrendingUp height={18} width={18} /></span>
          </div>
          <div className="opt-kpi-value">
            {amountLabel(indicators.flux_net, currency, "Aucun mouvement net")}
          </div>
          <div className="opt-kpi-comparison neutral">{comparisonText(comparisons.flux_net)}</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill danger">
              {amountLabel(indicators.remboursements, currency, "Aucun remboursement")}
            </span>
            <span className="opt-kpi-subtext">Remboursements</span>
          </div>
        </Link>
        )}

        {portal === "employee" && !canViewDashboardPermission("dashboard.view_orders") ? (
          <LockedItem ownerOnly={false} className="opt-kpi-card purple-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Commandes du magasin</span>
            </div>
            <div className="opt-kpi-value">Réservé au propriétaire</div>
          </LockedItem>
        ) : Object.prototype.hasOwnProperty.call(orderIndicators, "commandes") && (
        <Link className="opt-kpi-card purple-accent" href={dashboardHref("/optician/orders?a_preparer=1")}>
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Commandes du magasin</span>
            <span className="opt-kpi-icon-bubble purple"><IconOrders height={18} width={18} /></span>
          </div>
          <div className="opt-kpi-value">
            {indicators.commandes === null ? "Non disponible" : Number(indicators.commandes ?? 0)}
          </div>
          <div className="opt-kpi-comparison neutral">{comparisonText(comparisons.commandes)}</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill warning">
              {Number(orders.a_preparer_total ?? 0)} à préparer
            </span>
            <span className="opt-kpi-subtext">Sur la période</span>
          </div>
        </Link>
        )}

        {portal === "employee" && !canViewDashboardPermission("dashboard.view_stock") ? (
          <LockedItem ownerOnly={false} className="opt-kpi-card emerald-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Stock en boutique</span>
            </div>
            <div className="opt-kpi-value">Réservé au propriétaire</div>
          </LockedItem>
        ) : Object.prototype.hasOwnProperty.call(stockIndicators, "quantite_disponible") && (
        <Link className="opt-kpi-card emerald-accent" href={dashboardHref("/optician/inventory?etat=STOCK_BAS")}>
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Stock en boutique</span>
            <span className="opt-kpi-icon-bubble emerald"><IconInventory height={18} width={18} /></span>
          </div>
          <div className="opt-kpi-value">
            {indicators.quantite_disponible === null
              ? "Non disponible"
              : `${Number(indicators.quantite_disponible ?? 0)} articles`}
          </div>
          <div className="opt-kpi-comparison neutral">Instantané actuel</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill warning">
              {Number(inventory.ruptures_total ?? 0) + Number(inventory.stock_bas_total ?? 0)}{" "}
              {Number(inventory.ruptures_total ?? 0) + Number(inventory.stock_bas_total ?? 0) === 1 ? "alerte" : "alertes"}
            </span>
            <span className="opt-kpi-subtext">{Number(indicators.quantite_reservee ?? 0)} réservées</span>
          </div>
        </Link>
        )}

        {portal === "employee" && !canViewDashboardPermission("dashboard.view_customers") ? (
          <LockedItem ownerOnly={false} className="opt-kpi-card blue-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Clients</span>
            </div>
            <div className="opt-kpi-value">Réservé au propriétaire</div>
          </LockedItem>
        ) : Object.prototype.hasOwnProperty.call(customerIndicators, "clients_total") && (
        <Link className="opt-kpi-card blue-accent" href={dashboardHref("/optician/customers")}>
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Clients</span>
            <span className="opt-kpi-icon-bubble blue"><IconCustomers height={18} width={18} /></span>
          </div>
          <div className="opt-kpi-value">
            {indicators.clients_total === null ? "Non disponible" : Number(indicators.clients_total ?? 0)}
          </div>
          <div className="opt-kpi-comparison neutral">{comparisonText(comparisons.nouveaux_clients)}</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill neutral">{Number(indicators.nouveaux_clients ?? 0)} nouveaux</span>
            <span className="opt-kpi-subtext">Tous les clients du magasin</span>
          </div>
        </Link>
        )}
      </div>

      {portal === "employee" &&
      !canViewDashboardPermission("dashboard.view_revenue") &&
      !canViewDashboardPermission("dashboard.view_finance") ? (
        <LockedItem ownerOnly={false} className="opt-card">
          <div className="opt-card-header">
            <div>
              <h3>Évolution des ventes et remboursements</h3>
              <p className="opt-card-sub">Réservé au propriétaire</p>
            </div>
          </div>
        </LockedItem>
      ) : Object.prototype.hasOwnProperty.call(dashboard, "serie_journaliere") && (
      <div className="opt-card">
        <div className="opt-card-header">
          <div>
            <h3>Évolution des ventes et remboursements</h3>
            <p className="opt-card-sub">Montants journaliers dans le fuseau horaire de la boutique.</p>
          </div>
          <div className="opt-chart-legend">
            <span className="opt-legend-item"><span className="opt-legend-color blue" /> Chiffre d&apos;affaires</span>
            <span className="opt-legend-item"><span className="opt-legend-color rose" /> Remboursements</span>
          </div>
        </div>
        <div className="opt-card-body">
          {hasActivity ? (
            <div className="opt-trend-chart">
              <div className="opt-trend-bars">
                {dailySeries.map((point, index) => {
                  const revenue = Number(point.chiffre_affaires ?? 0);
                  const refunds = Number(point.remboursements ?? 0);
                  const revenueHeight = revenue > 0 ? Math.max(4, (revenue / maxTrend) * 100) : 0;
                  const refundsHeight = refunds > 0 ? Math.max(4, (refunds / maxTrend) * 100) : 0;
                  return (
                    <div className="opt-trend-bar-group" key={String(point.jour ?? index)}>
                      <div className="opt-bar-container" title={`${String(point.jour)} — CA ${formatCurrency(point.chiffre_affaires, currency)}, remboursements ${formatCurrency(point.remboursements, currency)}`}>
                        <div className="opt-bar-rev" style={{ height: `${revenueHeight}%` }} />
                        {refundsHeight > 0 && <div className="opt-bar-ref" style={{ height: `${refundsHeight}%` }} />}
                      </div>
                      <span className="opt-bar-label">{formatDateShort(point.jour)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="opt-empty-chart">
              <p>Aucune vente encaissée sur cette période.</p>
              <Link className="button secondary small" href={dashboardHref("/optician/orders")}>Explorer les commandes</Link>
            </div>
          )}
        </div>
      </div>
      )}

      <div className="opt-dash-two-col">
        <div className="opt-card">
          <div className="opt-card-header">
            <div><h3>À faire aujourd&apos;hui</h3><p className="opt-card-sub">Les actions qui nécessitent votre attention.</p></div>
          </div>
          <div className="opt-card-body-tight">
            <div className="opt-table-list">
              <Link className="opt-table-row" href={dashboardHref("/optician/orders?a_preparer=1")}>
                <div className="opt-row-main"><strong>Commandes à préparer</strong><span className="opt-row-sub">{Number(orders.a_preparer_total ?? 0)} commande(s)</span></div>
                <span className="opt-kpi-link">Voir</span>
              </Link>
              <Link className="opt-table-row" href={dashboardHref("/optician/inventory?etat=RUPTURE")}>
                <div className="opt-row-main"><strong>Produits en rupture</strong><span className="opt-row-sub">{Number(inventory.ruptures_total ?? 0)} produit(s)</span></div>
                <span className="opt-kpi-link">Voir</span>
              </Link>
              <Link className="opt-table-row" href={dashboardHref("/optician/inventory?etat=STOCK_BAS")}>
                <div className="opt-row-main"><strong>Stock bas</strong><span className="opt-row-sub">{Number(inventory.stock_bas_total ?? 0)} produit(s)</span></div>
                <span className="opt-kpi-link">Voir</span>
              </Link>
              <Link className="opt-table-row" href={dashboardHref("/optician/customers")}>
                <div className="opt-row-main"><strong>Clients avec solde dû</strong><span className="opt-row-sub">{Number(clients.solde_du_clients_total ?? 0)} client(s) · {formatCurrency(indicators.solde_du_total, currency)}</span></div>
                <span className="opt-kpi-link">Voir</span>
              </Link>
            </div>
            {!prepOrders.length && !outOfStock.length && !lowStock.length && !dueClients.length && (
              <p className="muted opt-pad">Aucune action urgente pour le moment.</p>
            )}
          </div>
        </div>

        <div className="opt-card">
          <div className="opt-card-header">
            <div><h3>Top ventes</h3><p className="opt-card-sub">Produits les plus vendus sur la période.</p></div>
            <Link className="button secondary small" href={dashboardHref("/optician/inventory")}>Inventaire</Link>
          </div>
          <div className="opt-card-body-tight">
            {topSales.length ? (
              <div className="opt-table-list">
                {topSales.map((item, index) => (
                  <Link className="opt-table-row" href={dashboardHref("/optician/inventory")} key={`${String(item.id ?? item.reference ?? item.nom)}-${index}`}>
                    <div className="opt-row-main"><strong>{String(item.nom ?? "Produit")}</strong><span className="opt-row-sub">{String(item.reference ?? "Sans référence")}</span></div>
                    <div className="opt-row-end"><strong>{Number(item.quantite_vendue ?? 0)} vendu(s)</strong><span>{formatCurrency(item.montant, currency)}</span></div>
                  </Link>
                ))}
              </div>
            ) : <p className="muted opt-pad">Les meilleures ventes apparaîtront ici.</p>}
          </div>
        </div>
      </div>

      <div className="opt-dash-two-col">
        <div className="opt-card">
          <div className="opt-card-header"><div><h3>Stock à surveiller</h3><p className="opt-card-sub">Réapprovisionnements et ruptures.</p></div></div>
          <div className="opt-card-body-tight">
            {[...outOfStock, ...lowStock].length ? (
              <div className="opt-table-list">
                {[...outOfStock, ...lowStock].slice(0, 8).map((item, index) => (
                  <Link className="opt-table-row" href={dashboardHref("/optician/inventory?etat=STOCK_BAS")} key={`${String(item.id ?? item.reference ?? item.nom)}-${index}`}>
                    <div className="opt-row-main"><strong>{String(item.nom ?? "Produit")}</strong><span className="opt-row-sub">{String(item.emplacement ?? "Emplacement")} · {String(item.reference ?? "Sans référence")}</span></div>
                    <span className={`opt-status-pill ${Number(item.disponible ?? 0) <= 0 ? "danger" : "warning"}`}>
                      {Number(item.disponible ?? 0) <= 0 ? "Rupture" : `${Number(item.disponible)} disponible(s)`}
                    </span>
                  </Link>
                ))}
              </div>
            ) : <p className="muted opt-pad">Aucun produit en stock bas ou en rupture.</p>}
          </div>
        </div>

        <div className="opt-card">
          <div className="opt-card-header"><div><h3>Clients avec solde dû</h3><p className="opt-card-sub">Soldes calculés à partir des commandes et paiements.</p></div><Link className="button secondary small" href={dashboardHref("/optician/customers")}>Clients</Link></div>
          <div className="opt-card-body-tight">
            {dueClients.length ? (
              <div className="opt-table-list">
                {dueClients.map((client) => (
                  <Link className="opt-table-row" href={dashboardHref("/optician/customers")} key={String(client.id)}>
                    <div className="opt-row-main"><strong>{String(client.nom ?? "Client")}</strong><span className="opt-row-sub">{String(client.telephone ?? "Sans téléphone")} · {Number(client.commandes ?? 0)} commande(s)</span></div>
                    <strong>{formatCurrency(client.solde_du, currency)}</strong>
                  </Link>
                ))}
              </div>
            ) : <p className="muted opt-pad">Aucun solde client à recouvrer.</p>}
          </div>
        </div>
      </div>

      <div className="opt-card">
        <div className="opt-card-header"><div><h3>Marge estimée</h3><p className="opt-card-sub">Lignes sans coût d&apos;achat exclues du calcul.</p></div></div>
        <div className="opt-card-body">
          <strong>{amountLabel(indicators.marge, currency, "Aucune marge calculable sur la période")}</strong>
          {Number(indicators.lignes_sans_cout ?? 0) > 0 && (
            <p className="opt-onboarding-note">
              {Number(indicators.lignes_sans_cout)} ligne(s) exclue(s) : coût d&apos;achat manquant.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
