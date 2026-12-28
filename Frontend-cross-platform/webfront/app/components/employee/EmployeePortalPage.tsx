"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { backofficeService } from "../../../services/backoffice.service";
import { catalogueService } from "../../../services/catalogue.service";
import {
  employeeService,
  type EmployeeStore,
  type PermissionCatalog,
} from "../../../services/employee.service";
import { inventoryService } from "../../../services/inventory.service";
import { storesService } from "../../../services/stores.service";
import { usersService } from "../../../services/users.service";
import { useAuth } from "../../../contexts/AuthContext";
import { AppShell } from "../layout/AppShell";
import { DataView, Notice, Panel } from "../ui/DataView";
import { OpticianInventory } from "../optician/OpticianInventory";
import {
  formatCurrency,
  formatDate,
  getOrderStatusBadge,
} from "../optician/formatters";
import { getOrderStatusTransitions } from "../optician/order-status-transitions";
import { OpticianAppointments } from "../optician/OpticianAppointments";
import { OpticianDashboard } from "../optician/OpticianDashboard";
import { OpticianLocations } from "../optician/OpticianLocations";
import { OpticianPurchasing } from "../optician/OpticianPurchasing";
import { OpticianInvoices } from "../optician/OpticianInvoices";
import { invoicingService } from "../../../services/invoicing.service";
import { chatService } from "../../../services/chat.service";
import { OpticianAfterSales } from "../optician/OpticianAfterSales";

type EmployeeSection =
  | "dashboard"
  | "inventory"
  | "purchasing"
  | "products"
  | "orders"
  | "invoices"
  | "appointments"
  | "customers"
  | "activity"
  | "chats"
  | "after-sales"
  | "locations"
  | "profile";
type DataRecord = Record<string, unknown>;

const EMPTY_PERMISSIONS: string[] = [];
const requiredSectionPermissions: Partial<Record<EmployeeSection, string>> = {
  inventory: "inventory.view",
  purchasing: "inventory.manage_purchase_orders",
  products: "shop.manage_products",
  orders: "orders.view",
  invoices: "invoices.view",
  appointments: "appointments.view",
  customers: "clients.read",
  chats: "clients.read",
  "after-sales": "after_sales.view",
  locations: "inventory.manage_locations",
};

const sectionLabels: Record<EmployeeSection, string> = {
  dashboard: "Tableau de bord",
  inventory: "Inventaire",
  purchasing: "Fournisseurs & commandes d’achat",
  products: "Produits",
  orders: "Commandes",
  invoices: "Facturation",
  appointments: "Rendez-vous",
  customers: "Clients",
  activity: "Activité",
  chats: "Messages clients",
  "after-sales": "Fidélité & rappels",
  locations: "Emplacements",
  profile: "Mon profil",
};

const STATUS_LABELS: Record<string, string> = {
  CONFIRME: "Confirmer",
  EN_TRAITEMENT: "En préparation",
  PRET_A_RETIRER: "Prêt au retrait",
  EXPEDIE: "Expédier",
  TERMINE: "Terminer",
  ANNULE: "Annuler",
};

export function EmployeePortalPage({ section }: { section: string }) {
  const { user, loading: authLoading, storeId, setStoreId } = useAuth();
  const router = useRouter();
  const [stores, setStores] = useState<EmployeeStore[]>([]);
  const [catalogResult, setCatalogResult] = useState<{
    storeId: string;
    catalog: PermissionCatalog;
    error: string;
  } | null>(null);
  const [record, setRecord] = useState<DataRecord>({});
  const [loadingStores, setLoadingStores] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);
  const [customerOrders, setCustomerOrders] = useState<DataRecord[]>([]);
  const [loadingCustomerOrders, setLoadingCustomerOrders] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [dashboardRange, setDashboardRange] = useState("30d");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    let active = true;
    employeeService
      .me()
      .then(({ stores: memberships }) => {
        if (!active) return;
        const validStores = Array.isArray(memberships) ? memberships : [];
        setStores(validStores);
        if (!validStores.some((membership) => membership.storeId === storeId)) {
          setStoreId(validStores[0]?.storeId ?? "");
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoadingStores(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, setStoreId, storeId, user, router, refreshIndex]);

  const activeStore =
    stores.find((membership) => membership.storeId === storeId) ?? stores[0];
  const selectedStoreId = activeStore?.storeId;
  const currentCatalog =
    catalogResult && catalogResult.storeId === selectedStoreId
      ? catalogResult.catalog
      : null;
  const catalogError =
    catalogResult && catalogResult.storeId === selectedStoreId
      ? catalogResult.error
      : "";

  useEffect(() => {
    if (!selectedStoreId) return;
    let active = true;
    employeeService
      .catalog(selectedStoreId)
      .then((result) => {
        if (active) {
          setCatalogResult({ storeId: selectedStoreId, catalog: result, error: "" });
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setCatalogResult({
            storeId: selectedStoreId,
            catalog: { permissions: [], presets: [], assignableRoles: [] },
            error: errorMessage(reason),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [selectedStoreId, refreshIndex]);

  const grantedPermissions = activeStore?.permissions ?? EMPTY_PERMISSIONS;
  const grantedSet = new Set(grantedPermissions);
  const links = buildEmployeeLinks(grantedPermissions);
  const hasAccess =
    section === "profile" ||
    (links.some((link) => link.href === section) &&
      (section !== "purchasing" ||
        activeStore?.features.stock_management === true));
  const hasFinanceAccess = grantedSet.has("dashboard.view_financials");
  const canViewAllActivity = grantedSet.has("activity.view_all");
  const canCreateStock = grantedSet.has("inventory.create");
  const canWriteInventory =
    canCreateStock ||
    grantedSet.has("inventory.adjust_stock") ||
    grantedSet.has("inventory.update") ||
    grantedSet.has("inventory.manage_locations");
  const canAcceptOrder = grantedSet.has("orders.accept");
  const canUpdateOrderStatus = grantedSet.has("orders.update_status");
  const canCancelOrder = grantedSet.has("orders.cancel");
  const canViewCustomerHistory = grantedSet.has("customers.view_order_history");

  useEffect(() => {
    if (!selectedStoreId || !hasAccess) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        setLoading(true);
        setError("");
        try {
          let result: unknown;
          switch (section as EmployeeSection) {
            case "dashboard": {
              const range = dashboardRange === "7d"
                ? "7j"
                : dashboardRange === "30d"
                  ? "30j"
                  : dashboardRange === "90d"
                    ? "90j"
                    : "12m";
              const [sellerDashboard, employeeDashboard] = await Promise.all([
                storesService.sellerDashboard(selectedStoreId, range),
                employeeService.dashboard(selectedStoreId, dashboardRange),
              ]);
              result = { sellerDashboard, employeeDashboard };
              break;
            }
            case "inventory": {
              const [inventory, locations, locationTypes] = await Promise.all([
                inventoryService.list(selectedStoreId),
                storesService.locations(selectedStoreId),
                storesService.locationTypes(selectedStoreId),
              ]);
              result = { inventory, locations, locationTypes };
              break;
            }
            case "orders":
              result = await backofficeService.orders(
                selectedStoreId,
                1,
                orderStatusFilter ? { status: orderStatusFilter } : {},
              );
              break;
            case "invoices": {
              const [invoices, issuableOrders] = await Promise.all([
                invoicingService.invoices(selectedStoreId),
                grantedPermissions.includes("invoices.issue")
                  ? invoicingService.ordersAwaitingIssue(selectedStoreId)
                  : Promise.resolve(null),
              ]);
              result = { invoices, issuableOrders };
              break;
            }
            case "products":
              result = await storesService.managedListings(selectedStoreId);
              break;
            case "appointments":
              result = await storesService.appointments(selectedStoreId);
              break;
            case "locations": {
              const [locations, locationTypes] = await Promise.all([
                storesService.locations(selectedStoreId),
                storesService.locationTypes(selectedStoreId),
              ]);
              result = { locations, locationTypes };
              break;
            }
            case "customers":
              result = await storesService.customers(selectedStoreId);
              break;
            case "chats":
              result = await chatService.conversations();
              break;
            case "activity":
              result = canViewAllActivity
                ? await backofficeService.activity(selectedStoreId, 1, {})
                : await employeeService.myActivity(selectedStoreId, 1, {});
              break;
            case "profile":
              result = await usersService.me();
              break;
          }
          if (active) setRecord({ value: result });
        } catch (reason) {
          if (active) {
            setError(errorMessage(reason));
            setRecord({});
          }
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    dashboardRange,
    canViewAllActivity,
    grantedPermissions,
    hasAccess,
    orderStatusFilter,
    refreshIndex,
    section,
    selectedStoreId,
  ]);

  async function handleAcceptOrder(orderId: string) {
    if (!selectedStoreId) return;
    setMutatingId(orderId);
    setError("");
    setNotice("");
    try {
      await employeeService.acceptOrder(selectedStoreId, orderId);
      setNotice("Commande acceptée avec succès.");
      setRefreshIndex((v) => v + 1);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setMutatingId(null);
    }
  }

  async function handleUpdateOrderStatus(orderId: string, nextStatus: string) {
    if (!selectedStoreId) return;
    if (
      nextStatus === "ANNULE" &&
      !window.confirm("Confirmer l’annulation de cette commande ?")
    ) {
      return;
    }
    setMutatingId(orderId);
    setError("");
    setNotice("");
    try {
      await backofficeService.updateOrderStatus(selectedStoreId, orderId, {
        status: nextStatus,
      });
      setNotice("Statut de la commande mis à jour.");
      setRefreshIndex((v) => v + 1);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setMutatingId(null);
    }
  }

  async function handleToggleCustomerOrders(customerId: string) {
    if (!selectedStoreId || !canViewCustomerHistory) return;
    if (expandedCustomerId === customerId) {
      setExpandedCustomerId(null);
      setCustomerOrders([]);
      return;
    }
    setExpandedCustomerId(customerId);
    setLoadingCustomerOrders(true);
    setError("");
    try {
      const response = await storesService.customerOrders(
        selectedStoreId,
        customerId,
      );
      setCustomerOrders(extractArray(response));
    } catch (reason) {
      setError(errorMessage(reason));
      setCustomerOrders([]);
    } finally {
      setLoadingCustomerOrders(false);
    }
  }

  const currentSection = section as EmployeeSection;
  const title = hasAccess ? sectionLabels[currentSection] : "Accès indisponible";
  const inventoryRecord = isRecord(record.value) ? record.value : {};
  const invoiceRecord = inventoryRecord;

  if (authLoading || !user || loadingStores) {
    return (
      <main className="center-page">
        <p>Chargement de votre espace employé…</p>
      </main>
    );
  }

  return (
    <AppShell
      portal="employee"
      employeeLinks={links}
      employeeStores={stores}
      onEmployeeStoreChange={(nextStoreId) => {
        setStoreId(nextStoreId);
        setExpandedCustomerId(null);
        setCustomerOrders([]);
        setOrderStatusFilter("");
        router.replace("/employee/dashboard");
      }}
    >
      <header className="page-header">
        <div>
          <p className="eyebrow">
            Portail employé · {activeStore?.store.nom ?? "Lunetty"}
          </p>
          <h1>{title}</h1>
          <p className="opt-page-date">
            {new Intl.DateTimeFormat("fr-FR", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            }).format(new Date())}
          </p>
        </div>
        <div className="header-actions">
          {hasAccess && (
            <button
              aria-label="Actualiser les données"
              className="opt-icon-button opt-refresh-button"
              onClick={() => setRefreshIndex((value) => value + 1)}
              disabled={loading}
              type="button"
            >
              <span>Dernière mise à jour : {loading ? "…" : "maintenant"}</span>
            </button>
          )}
        </div>
      </header>

      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}

      {!activeStore ? (
        <Panel title="Aucune boutique associée">
          <p className="muted">
            Votre compte ne dispose actuellement d’aucune appartenance employé active.
          </p>
        </Panel>
      ) : !currentCatalog && !catalogError && section !== "profile" ? (
        <p className="muted" role="status">
          Chargement des autorisations de la boutique…
        </p>
      ) : catalogError && section !== "profile" ? (
        <Panel title="Autorisations indisponibles">
          <Notice kind="error">{catalogError}</Notice>
          <p className="muted">
            La navigation et les données de l’espace employé restent fermées tant
            que le catalogue d’autorisations ne peut pas être chargé.
          </p>
        </Panel>
      ) : !hasAccess ? (
        <Panel title="Accès réservé">
          <p className="muted" role="alert">
            Cette page n’est pas autorisée pour votre compte.
          </p>
          <button
            className="button primary"
            onClick={() => router.replace("/employee/dashboard")}
            type="button"
          >
            Retour au tableau de bord
          </button>
        </Panel>
      ) : section === "dashboard" ? (
        <div className="space-y-5">
          <OpticianDashboard
            data={{ sellerDashboard: inventoryRecord.sellerDashboard }}
            isLoading={loading}
            range={dashboardRange}
            onRangeChange={(range) => {
              setDashboardRange(range);
              setRefreshIndex((value) => value + 1);
            }}
            portal="employee"
            permissions={grantedPermissions}
          />
          <EmployeeDashboardView
            data={isRecord(inventoryRecord.employeeDashboard) ? inventoryRecord.employeeDashboard : {}}
            currency={activeStore.store.devise}
            showFinancials={hasFinanceAccess}
          />
        </div>
      ) : loading ? (
        <Panel title={title}>
          <p className="muted" role="status">Chargement des données…</p>
        </Panel>
      ) : section === "inventory" ? (
        <OpticianInventory
          key={selectedStoreId}
          userId={user.id}
          inventoryData={inventoryRecord.inventory}
          locationsData={inventoryRecord.locations}
          locationTypesData={inventoryRecord.locationTypes}
          canCreateStock={canCreateStock}
          readOnly={!canWriteInventory}
          onApplyMovement={async (stockId, input) => {
            await inventoryService.createMovement(selectedStoreId ?? "", stockId, input);
            setRefreshIndex((value) => value + 1);
          }}
          onUpdateThreshold={async (stockId, seuil) => {
            await inventoryService.update(selectedStoreId ?? "", stockId, {
              seuil_reapprovisionnement: seuil,
            });
            setRefreshIndex((value) => value + 1);
          }}
          onUpdateStock={async (stockId, input) => {
            await inventoryService.update(selectedStoreId ?? "", stockId, input);
            setRefreshIndex((value) => value + 1);
          }}
          onCreateStock={async (input) => {
            const created = await inventoryService.create(selectedStoreId ?? "", input);
            setRefreshIndex((value) => value + 1);
            return created;
          }}
          onUploadFrameImage={(image, input) =>
            inventoryService.uploadFrameImage(selectedStoreId ?? "", image, input)
          }
          onReadFrameImage={(imageId) =>
            inventoryService.readFrameImage(selectedStoreId ?? "", imageId)
          }
          onDeleteFrameImage={async (imageId) => {
            await inventoryService.deleteFrameImage(selectedStoreId ?? "", imageId);
          }}
          onSearchCatalogue={(search) =>
            catalogueService.imageSuggestions(selectedStoreId ?? "", search)
          }
          onSearchExternalCatalogue={(search) =>
            catalogueService.externalImageSuggestions(selectedStoreId ?? "", search)
          }
          onSearchPaidCatalogue={(search) =>
            catalogueService.paidExternalImageSuggestions(selectedStoreId ?? "", search)
          }
          onScanReference={(image) =>
            inventoryService.scanReference(selectedStoreId ?? "", image)
          }
          onCreateLocation={(input) =>
            storesService.createLocation(selectedStoreId ?? "", input)
          }
          onUpdateLocation={(locationId, input) =>
            storesService.updateLocation(selectedStoreId ?? "", locationId, input)
          }
          onCreateLocationType={(input) =>
            storesService.createLocationType(selectedStoreId ?? "", input)
          }
          onUpdateLocationType={(typeId, input) =>
            storesService.updateLocationType(selectedStoreId ?? "", typeId, input)
          }
          onLoadMovements={(stockId) =>
            inventoryService.movements(selectedStoreId ?? "", stockId)
          }
        />
      ) : section === "orders" ? (
        <EmployeeOrdersView
          orders={extractArray(record.value)}
          statusFilter={orderStatusFilter}
          onStatusFilterChange={setOrderStatusFilter}
          currency={activeStore.store.devise}
          canAccept={canAcceptOrder}
          canUpdateStatus={canUpdateOrderStatus}
          canCancel={canCancelOrder}
          mutatingId={mutatingId}
          onAccept={(orderId) => void handleAcceptOrder(orderId)}
          onTransition={(orderId, status) => void handleUpdateOrderStatus(orderId, status)}
        />
      ) : section === "customers" ? (
        <EmployeeCustomersView
          customers={extractArray(record.value)}
          currency={activeStore.store.devise}
          canViewHistory={canViewCustomerHistory}
          expandedCustomerId={expandedCustomerId}
          customerOrders={customerOrders}
          loadingOrders={loadingCustomerOrders}
          onToggleOrders={(customerId) => void handleToggleCustomerOrders(customerId)}
        />
      ) : section === "activity" ? (
        <EmployeeActivityView
          events={extractArray(record.value)}
          viewAll={canViewAllActivity}
        />
      ) : section === "appointments" ? (
        <OpticianAppointments
          appointmentsData={record.value}
          canUpdate={grantedPermissions.includes("appointments.update")}
          canCancel={grantedPermissions.includes("appointments.cancel")}
          onUpdateStatus={async (appointmentId, statut) => {
            await storesService.updateAppointment(
              selectedStoreId ?? "",
              appointmentId,
              { statut },
            );
            setRefreshIndex((value) => value + 1);
          }}
        />
      ) : section === "invoices" ? (
        <OpticianInvoices
          storeId={selectedStoreId ?? ""}
          invoicesData={invoiceRecord.invoices}
          issuableOrdersData={invoiceRecord.issuableOrders}
          billingProfileData={null}
          isOwner={false}
          canIssueInvoices={grantedPermissions.includes("invoices.issue")}
          canCreateCreditNotes={grantedPermissions.includes("invoices.create_credit_note")}
          onUpdateBillingProfile={async () => {
            throw new Error("Seul le propriétaire peut modifier le profil fiscal.");
          }}
          onValidateBillingProfile={async () => {
            throw new Error("Seul le propriétaire peut valider le profil fiscal.");
          }}
          onLoadInvoice={(invoiceId) =>
            invoicingService.invoice(selectedStoreId ?? "", invoiceId)
          }
          onLoadOrdersAwaitingIssue={() =>
            invoicingService.ordersAwaitingIssue(selectedStoreId ?? "")
          }
          onPreviewInvoice={(orderId) =>
            invoicingService.previewInvoice(selectedStoreId ?? "", orderId)
          }
          onIssueInvoice={async (orderId, previewHash) => {
            const invoice = await invoicingService.issue(
              selectedStoreId ?? "",
              orderId,
              previewHash,
            );
            setRefreshIndex((value) => value + 1);
            return invoice;
          }}
          onCreateCreditNote={async (invoiceId, input) => {
            const creditNote = await invoicingService.createCreditNote(
              selectedStoreId ?? "",
              invoiceId,
              input,
            );
            setRefreshIndex((value) => value + 1);
            return creditNote;
          }}
          onDownloadInvoice={(invoiceId) =>
            invoicingService.invoicePdf(selectedStoreId ?? "", invoiceId)
          }
          onDownloadCreditNote={(creditNoteId) =>
            invoicingService.creditNotePdf(selectedStoreId ?? "", creditNoteId)
          }
        />
      ) : section === "after-sales" ? (
        <OpticianAfterSales
          storeId={selectedStoreId ?? ""}
          isOwner={false}
          canViewLoyalty={grantedPermissions.includes("loyalty.view")}
          canViewReminders={grantedPermissions.includes("after_sales.view")}
          canManageConsents={
            grantedPermissions.includes("after_sales.manage_consents") &&
            grantedPermissions.includes("clients.write")
          }
        />
      ) : section === "purchasing" ? (
        <OpticianPurchasing
          storeId={selectedStoreId ?? ""}
          canCreateStock={
            grantedPermissions.includes("inventory.create") &&
            grantedPermissions.includes("inventory.view")
          }
          canViewCustomerOrders={grantedPermissions.includes("orders.view")}
          canViewPrescriptionData={grantedPermissions.includes(
            "inventory.view_prescription_data",
          )}
        />
      ) : section === "locations" ? (
        <OpticianLocations
          locationsData={inventoryRecord.locations}
          locationTypesData={inventoryRecord.locationTypes}
          storeId={selectedStoreId}
          onCreateLocations={async (inputs) => {
            await storesService.createLocations(selectedStoreId ?? "", inputs);
          }}
          onCreateLocationType={(input) =>
            storesService.createLocationType(selectedStoreId ?? "", input)
          }
          onUpdateLocation={async (locationId, input) => {
            await storesService.updateLocation(selectedStoreId ?? "", locationId, input);
          }}
          onDeleteLocation={async (locationId) => {
            await storesService.deleteLocation(selectedStoreId ?? "", locationId);
          }}
          onLoadLocationStock={(locationId, page) =>
            inventoryService.list(selectedStoreId ?? "", page, locationId)
          }
        />
      ) : section === "profile" ? (
        <EmployeeProfileView
          profile={isRecord(record.value) ? record.value : {}}
          store={activeStore}
          permissions={grantedPermissions}
        />
      ) : (
        <DataView value={record.value} />
      )}
    </AppShell>
  );
}

function EmployeeDashboardView({
  data,
  currency,
  showFinancials,
}: {
  data: DataRecord;
  currency: string;
  showFinancials: boolean;
}) {
  const orders = isRecord(data.orders) ? data.orders : null;
  const inventory = isRecord(data.inventory) ? data.inventory : null;
  const financial = showFinancials && isRecord(data.financial) ? data.financial : null;
  const recentActivity = Array.isArray(data.recent_activity)
    ? (data.recent_activity as DataRecord[])
    : [];

  return (
    <div className="opt-dashboard-wrap">
      <div className="opt-kpi-grid">
        {orders && (
          <div className="opt-kpi-card purple-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Commandes en cours</span>
            </div>
            <div className="opt-kpi-value">{String(orders.total ?? 0)}</div>
            <div className="opt-kpi-footer">
              <span className="opt-kpi-pill info">
                {String(orders.pending ?? 0)} en attente · {String(orders.processing ?? 0)} en atelier
              </span>
            </div>
          </div>
        )}
        {inventory && (
          <div className="opt-kpi-card emerald-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Stock disponible</span>
            </div>
            <div className="opt-kpi-value">{String(inventory.quantity_on_hand ?? 0)}</div>
            <div className="opt-kpi-footer">
              <span className="opt-kpi-pill warning">
                {String(inventory.low_stock_products ?? 0)} bas · {String(inventory.out_of_stock_products ?? 0)} ruptures
              </span>
            </div>
          </div>
        )}
        {financial && (
          <div className="opt-kpi-card gold-accent">
            <div className="opt-kpi-top">
              <span className="opt-kpi-label">Flux net (autorisé)</span>
            </div>
            <div className="opt-kpi-value">
              {Array.isArray(financial.net_cash_flow_by_currency) &&
              isRecord(financial.net_cash_flow_by_currency[0])
                ? formatCurrency(
                    financial.net_cash_flow_by_currency[0].amount,
                    String(financial.net_cash_flow_by_currency[0].currency ?? currency),
                  )
                : formatCurrency(0, currency)}
            </div>
            <div className="opt-kpi-footer">
              <span className="opt-kpi-pill success">
                {String(financial.completed_transactions ?? 0)} encaissements
              </span>
            </div>
          </div>
        )}
      </div>

      {!orders && !inventory && !financial && recentActivity.length === 0 && (
        <Panel title="Tableau de bord prêt">
          <p className="muted">
            Aucun indicateur opérationnel supplémentaire n’est activé pour votre profil.
            Consultez les modules disponibles dans le menu latéral.
          </p>
        </Panel>
      )}

      {recentActivity.length > 0 && (
        <div className="opt-card">
          <div className="opt-card-header">
            <h3>Activité récente autorisée</h3>
          </div>
          <div className="opt-card-body-tight">
            <div className="opt-table-list">
              {recentActivity.slice(0, 8).map((event, idx) => (
                <div className="opt-table-row" key={String(event.id ?? idx)}>
                  <div className="opt-row-main">
                    <strong>{String(event.description ?? event.action ?? "Action")}</strong>
                    <span className="opt-row-sub">
                      {String(event.acteur_identite ?? "Équipe")} · {formatDate(event.cree_le)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function buildEmployeeLinks(grantedPermissions: string[]): { href: EmployeeSection; label: string }[] {
  const granted = new Set(grantedPermissions);
  const visible = (Object.keys(sectionLabels) as EmployeeSection[]).filter((section) => {
    if (section === "dashboard" || section === "profile") return true;
    if (section === "activity") {
      return granted.has("activity.view_all") || granted.has("activity.view_own");
    }
    if (section === "after-sales") {
      return granted.has("after_sales.view") || granted.has("loyalty.view");
    }
    const requiredPermission = requiredSectionPermissions[section];
    return requiredPermission !== undefined && granted.has(requiredPermission);
  });

  return [
    ...visible.map((key) => ({ href: key, label: sectionLabels[key] })),
  ];
}

function EmployeeOrdersView({
  orders,
  statusFilter,
  onStatusFilterChange,
  currency,
  canAccept,
  canUpdateStatus,
  canCancel,
  mutatingId,
  onAccept,
  onTransition,
}: {
  orders: DataRecord[];
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  currency: string;
  canAccept: boolean;
  canUpdateStatus: boolean;
  canCancel: boolean;
  mutatingId: string | null;
  onAccept: (orderId: string) => void;
  onTransition: (orderId: string, status: string) => void;
}) {
  const tabs = [
    ["", "Toutes"],
    ["PAYE", "Payées"],
    ["CONFIRME", "Confirmées"],
    ["EN_TRAITEMENT", "En atelier"],
    ["PRET_A_RETIRER", "Prêtes"],
    ["TERMINE", "Terminées"],
  ];

  return (
    <div className="opt-card">
      <div className="opt-status-tabs">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            className={`opt-tab-pill ${statusFilter === value ? "active" : ""}`}
            onClick={() => onStatusFilterChange(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="opt-card-body-tight">
        {orders.length === 0 ? (
          <div className="opt-empty-state">
            <h4>Aucune commande trouvée</h4>
            <p>Aucune commande ne correspond au filtre sélectionné.</p>
          </div>
        ) : (
          <div className="opt-table-list">
            {orders.map((order) => {
              const id = String(order.id ?? "");
              const status = String(order.statut ?? "");
              const badge = getOrderStatusBadge(status);
              const client = isRecord(order.utilisateur)
                ? order.utilisateur
                : isRecord(order.client_magasin)
                  ? order.client_magasin
                  : {};
              const clientName =
                `${String(client.prenom ?? "")} ${String(client.nom ?? "")}`.trim() ||
                "Client boutique";
              const transitions = getOrderStatusTransitions(status);
              const isBusy = mutatingId === id;

              return (
                <div className="opt-table-row" key={id}>
                  <div className="opt-row-main">
                    <div className="opt-row-title-line">
                      <span className="opt-order-ref">
                        #{String(order.numero_commande ?? id).slice(0, 12)}
                      </span>
                      <span className={`opt-status-pill ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="opt-row-sub">
                      {clientName} · {formatDate(order.cree_le)}
                    </div>
                  </div>
                  <div className="opt-row-end">
                    <span className="opt-row-price">
                      {formatCurrency(order.total_general, String(order.devise ?? currency))}
                    </span>
                    <div className="button-row">
                      {canAccept && status === "PAYE" && (
                        <button
                          className="button primary small"
                          disabled={isBusy}
                          onClick={() => onAccept(id)}
                          type="button"
                        >
                          Accepter
                        </button>
                      )}
                      {transitions
                        .filter((next) => {
                          if (next.value === "CONFIRME") return false;
                          if (next.value === "ANNULE") return canCancel;
                          return canUpdateStatus;
                        })
                        .map((next) => (
                          <button
                            key={next.value}
                            className={`button small ${next.value === "ANNULE" ? "danger" : "secondary"}`}
                            disabled={isBusy}
                            onClick={() => onTransition(id, next.value)}
                            type="button"
                          >
                            {STATUS_LABELS[next.value] ?? next.label}
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function EmployeeCustomersView({
  customers,
  currency,
  canViewHistory,
  expandedCustomerId,
  customerOrders,
  loadingOrders,
  onToggleOrders,
}: {
  customers: DataRecord[];
  currency: string;
  canViewHistory: boolean;
  expandedCustomerId: string | null;
  customerOrders: DataRecord[];
  loadingOrders: boolean;
  onToggleOrders: (customerId: string) => void;
}) {
  return (
    <div className="opt-card">
      <div className="opt-card-header">
        <div>
          <h3>Clients de la boutique ({customers.length})</h3>
          <p className="opt-card-sub">
            Données limitées strictement à cette boutique et à vos autorisations.
          </p>
        </div>
      </div>
      <div className="opt-card-body-tight">
        {customers.length === 0 ? (
          <div className="opt-empty-state">
            <h4>Aucun client</h4>
            <p>Les clients apparaîtront après leurs achats dans cette boutique.</p>
          </div>
        ) : (
          <div className="opt-customer-list">
            {customers.map((row) => {
              const customer = isRecord(row.customer) ? row.customer : row;
              const id = String(customer.id ?? "");
              const fullName =
                `${String(customer.prenom ?? "")} ${String(customer.nom ?? "")}`.trim() ||
                String(customer.nom_utilisateur ?? "Client");
              const isExpanded = expandedCustomerId === id;

              return (
                <div className="opt-customer-card" key={id}>
                  <div className="opt-customer-row">
                    <div className="opt-customer-info">
                      <h4 className="opt-customer-name">{fullName}</h4>
                      <div className="opt-customer-details">
                        <span>{String(row.order_count ?? 0)} commande(s)</span>
                        {customer.email ? <span> · {String(customer.email)}</span> : null}
                        {customer.telephone ? <span> · {String(customer.telephone)}</span> : null}
                        {row.last_order_at ? (
                          <span> · Dernière le {formatDate(row.last_order_at)}</span>
                        ) : null}
                      </div>
                    </div>
                    {canViewHistory && id && (
                      <button
                        className="button secondary small"
                        onClick={() => onToggleOrders(id)}
                        type="button"
                      >
                        {isExpanded ? "Masquer l’historique" : "Historique"}
                      </button>
                    )}
                  </div>
                  {isExpanded && (
                    <div className="opt-customer-orders-panel">
                      {loadingOrders ? (
                        <p className="muted">Chargement des commandes…</p>
                      ) : customerOrders.length === 0 ? (
                        <p className="muted">Aucune commande dans cette boutique.</p>
                      ) : (
                        <div className="opt-table-list">
                          {customerOrders.map((order) => (
                            <div className="opt-table-row" key={String(order.id)}>
                              <div className="opt-row-main">
                                <span className="opt-order-ref">
                                  #{String(order.numero_commande ?? order.id).slice(0, 12)}
                                </span>
                                <span className="opt-row-sub">
                                  {getOrderStatusBadge(String(order.statut ?? "")).label} · {formatDate(order.cree_le)}
                                </span>
                              </div>
                              <span className="opt-row-price">
                                {formatCurrency(order.total_general, String(order.devise ?? currency))}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function EmployeeActivityView({
  events,
  viewAll,
}: {
  events: DataRecord[];
  viewAll: boolean;
}) {
  return (
    <div className="opt-card">
      <div className="opt-card-header">
        <div>
          <h3>{viewAll ? "Activité de la boutique" : "Mon activité"}</h3>
          <p className="opt-card-sub">
            {viewAll
              ? "Journal complet autorisé pour cette boutique."
              : "Opérations enregistrées par votre compte dans cette boutique."}
          </p>
        </div>
      </div>
      <div className="opt-card-body-tight">
        {events.length === 0 ? (
          <div className="opt-empty-state">
            <h4>Aucune activité</h4>
            <p>Les opérations effectuées apparaîtront ici automatiquement.</p>
          </div>
        ) : (
          <div className="opt-timeline-list">
            {events.map((event) => (
              <div className="opt-timeline-card" key={String(event.id)}>
                <div className="opt-timeline-row">
                  <div className="opt-timeline-main">
                    <div className="opt-timeline-top">
                      <span className="opt-actor-name">
                        {String(event.acteur_identite ?? "Équipe")}
                      </span>
                      <span className="opt-action-badge">{String(event.action ?? "")}</span>
                      <span className="opt-timeline-time">{formatDate(event.cree_le)}</span>
                    </div>
                    <p className="opt-timeline-desc">
                      {String(event.description ?? event.action ?? "")}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function EmployeeProfileView({
  profile,
  store,
  permissions,
}: {
  profile: DataRecord;
  store: EmployeeStore;
  permissions: string[];
}) {
  const grouped = new Map<string, string[]>();
  for (const code of permissions) {
    const [mod] = code.split(".");
    grouped.set(mod, [...(grouped.get(mod) ?? []), code]);
  }

  return (
    <div className="content-grid">
      <Panel title="Mon compte">
        <p><strong>Nom :</strong> {String(profile.prenom ?? "")} {String(profile.nom ?? "")}</p>
        <p><strong>E-mail :</strong> {String(profile.email ?? "—")}</p>
        <p><strong>Boutique active :</strong> {store.store.nom}</p>
        <p><strong>Rôle :</strong> {store.role}</p>
      </Panel>
      <Panel
        title="Mes autorisations effectives"
        description="Ces droits sont recalculés à chaque requête par le serveur."
      >
        {grouped.size === 0 ? (
          <p className="muted">Aucune permission métier n’est actuellement attribuée.</p>
        ) : (
          <div className="entity-list">
            {[...grouped.entries()].map(([mod, codes]) => (
              <div className="entity-card" key={mod}>
                <h3>{mod}</h3>
                <div className="button-row">
                  {codes.map((code) => (
                    <span className="opt-status-pill badge-emerald" key={code}>
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function extractArray(value: unknown): DataRecord[] {
  if (Array.isArray(value)) return value as DataRecord[];
  if (isRecord(value) && Array.isArray(value.data)) {
    return value.data as DataRecord[];
  }
  return [];
}

function isRecord(value: unknown): value is DataRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error
    ? reason.message
    : "Impossible de charger les données du portail employé.";
}
