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
  chats: "Messages clients",
  "after-sales": "Fidélité & rappels",
  locations: "Emplacements",
  profile: "Mon profil",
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
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [dashboardRange, setDashboardRange] = useState("30d");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    let active = true;
    employeeService.me()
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
    return () => { active = false; };
  }, [authLoading, setStoreId, storeId, user, router]);

  const activeStore = stores.find((membership) => membership.storeId === storeId) ?? stores[0];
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
    employeeService.catalog(selectedStoreId)
      .then((result) => {
        if (active) setCatalogResult({ storeId: selectedStoreId, catalog: result, error: "" });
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
    return () => { active = false; };
  }, [selectedStoreId]);

  const grantedPermissions = activeStore?.permissions ?? EMPTY_PERMISSIONS;
  const links = buildEmployeeLinks(grantedPermissions);
  const hasAccess =
    links.some((link) => link.href === section) &&
    (section !== "purchasing" || activeStore?.features.stock_management === true);
  const canManageStock = [
    "inventory.create",
    "inventory.update",
    "inventory.adjust_stock",
    "inventory.manage_locations",
  ].some((permission) => grantedPermissions.includes(permission));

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
              case "dashboard":
                result = await storesService.sellerDashboard(
                  selectedStoreId,
                  dashboardRange === "7d"
                    ? "7j"
                    : dashboardRange === "30d"
                      ? "30j"
                      : dashboardRange === "90d"
                        ? "90j"
                        : "12m",
                );
                break;
              case "inventory":
                {
                  const [inventory, locations, locationTypes] = await Promise.all([
                    inventoryService.list(selectedStoreId),
                    storesService.locations(selectedStoreId),
                    storesService.locationTypes(selectedStoreId),
                  ]);
                  result = { inventory, locations, locationTypes };
                }
                break;
              case "orders":
                result = await backofficeService.orders(selectedStoreId);
                break;
              case "invoices":
                {
                  const [invoices, issuableOrders] = await Promise.all([
                    invoicingService.invoices(selectedStoreId),
                    grantedPermissions.includes("invoices.issue")
                      ? invoicingService.ordersAwaitingIssue(selectedStoreId)
                      : Promise.resolve(null),
                  ]);
                  result = { invoices, issuableOrders };
                }
                break;
              case "products":
                result = await storesService.managedListings(selectedStoreId);
                break;
              case "appointments":
                result = await storesService.appointments(selectedStoreId);
                break;
              case "locations":
                {
                  const [locations, locationTypes] = await Promise.all([
                    storesService.locations(selectedStoreId),
                    storesService.locationTypes(selectedStoreId),
                  ]);
                  result = { locations, locationTypes };
                }
                break;
              case "customers":
                result = await storesService.customers(selectedStoreId);
                break;
              case "chats":
                result = await chatService.conversations();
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
    grantedPermissions,
    hasAccess,
    refreshIndex,
    section,
    selectedStoreId,
  ]);

  const currentSection = section as EmployeeSection;
  const title = hasAccess ? sectionLabels[currentSection] : "Accès indisponible";
  const inventoryRecord =
    record.value && typeof record.value === "object"
      ? record.value as DataRecord
      : {};
  const invoiceRecord = inventoryRecord;

  if (authLoading || !user || loadingStores) {
    return <main className="center-page"><p>Chargement de votre espace employé…</p></main>;
  }

  return (
    <AppShell
      portal="employee"
      employeeLinks={links}
      employeeStores={stores}
      onEmployeeStoreChange={(storeId) => {
        setStoreId(storeId);
        router.replace("/employee/dashboard");
      }}
    >
      <header className="page-header">
        <div>
          <p className="eyebrow">ESPACE COLLABORATEUR</p>
          <h1>
            {section === "dashboard"
              ? "Tableau de bord de la boutique"
              : title}
          </h1>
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
      {!activeStore ? (
        <Panel title="Aucune boutique associée">
          <p className="muted">Votre compte ne dispose actuellement d’aucune appartenance employé active.</p>
        </Panel>
      ) : !currentCatalog && !catalogError ? (
        <p className="muted" role="status">Chargement des autorisations de la boutique…</p>
      ) : catalogError && section !== "profile" ? (
        <Panel title="Autorisations indisponibles">
          <Notice kind="error">{catalogError}</Notice>
          <p className="muted">La navigation et les données de l’espace employé restent fermées tant que le catalogue d’autorisations ne peut pas être chargé.</p>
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
              <OpticianDashboard
                data={{ sellerDashboard: record.value }}
                isLoading={loading}
                range={dashboardRange}
                onRangeChange={(range) => {
                  setDashboardRange(range);
                  setRefreshIndex((value) => value + 1);
                }}
                portal="employee"
                permissions={grantedPermissions}
              />
            ) : (
        <>
          {loading ? <p className="muted" role="status">Chargement…</p> : section === "appointments" ? (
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
            ) : section === "inventory" ? (
              <OpticianInventory
                key={selectedStoreId}
                inventoryData={inventoryRecord.inventory}
                locationsData={inventoryRecord.locations}
                locationTypesData={inventoryRecord.locationTypes}
                canCreateStock={grantedPermissions.includes("inventory.create")}
                readOnly={!canManageStock}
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
                  await inventoryService.update(
                    selectedStoreId ?? "",
                    stockId,
                    input,
                  );
                  setRefreshIndex((value) => value + 1);
                }}
                onCreateStock={async (input) => {
                  await inventoryService.create(selectedStoreId ?? "", input);
                  setRefreshIndex((value) => value + 1);
                }}
                onUploadFrameImage={(image, input) =>
                  inventoryService.uploadFrameImage(
                    selectedStoreId ?? "",
                    image,
                    input,
                  )
                }
                onReadFrameImage={(imageId) =>
                  inventoryService.readFrameImage(selectedStoreId ?? "", imageId)
                }
                onDeleteFrameImage={async (imageId) => {
                  await inventoryService.deleteFrameImage(
                    selectedStoreId ?? "",
                    imageId,
                  );
                }}
                onSearchCatalogue={(search) =>
                  catalogueService.imageSuggestions(selectedStoreId ?? "", search)
                }
                onSearchExternalCatalogue={(search) =>
                  catalogueService.externalImageSuggestions(
                    selectedStoreId ?? "",
                    search,
                  )
                }
                onSearchPaidCatalogue={(search) =>
                  catalogueService.paidExternalImageSuggestions(
                    selectedStoreId ?? "",
                    search,
                  )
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
            ) : section === "invoices" ? (
              <OpticianInvoices
                storeId={selectedStoreId ?? ""}
                invoicesData={invoiceRecord.invoices}
                issuableOrdersData={invoiceRecord.issuableOrders}
                billingProfileData={null}
                isOwner={false}
                canIssueInvoices={grantedPermissions.includes(
                  "invoices.issue",
                )}
                canCreateCreditNotes={grantedPermissions.includes(
                  "invoices.create_credit_note",
                )}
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
                  invoicingService.creditNotePdf(
                    selectedStoreId ?? "",
                    creditNoteId,
                  )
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
            ) : <DataView value={record.value} />}
        </>
      )}
    </AppShell>
  );
}

function buildEmployeeLinks(grantedPermissions: string[]): { href: EmployeeSection; label: string }[] {
  const granted = new Set(grantedPermissions);
  const visible = (Object.keys(sectionLabels) as EmployeeSection[]).filter((section) => {
    if (section === "dashboard" || section === "profile") return true;
    if (section === "after-sales") {
      return granted.has("after_sales.view") || granted.has("loyalty.view");
    }
    const requiredPermission = requiredSectionPermissions[section];
    return requiredPermission !== undefined && granted.has(requiredPermission);
  });

  return [
    { href: "dashboard" as const, label: "Tableau de bord" },
    ...visible
      .filter((key) => key !== "dashboard" && key !== "profile")
      .map((key) => ({ href: key, label: sectionLabels[key] })),
  ];
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Impossible de charger les données du portail employé.";
}
