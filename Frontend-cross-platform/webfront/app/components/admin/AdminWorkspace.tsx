"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  Eye,
  Flag,
  Glasses,
  LayoutDashboard,
  LoaderCircle,
  Megaphone,
  MousePointerClick,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Settings2,
  Sparkles,
  Store,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  adminService,
  type AdminAiUsage,
  type AdminAuditEvent,
  type AdminAdvertisement,
  type AdminCampaign,
  type AdminClickSummary,
  type AdminOrder,
  type AdminPlan,
  type AdminPlatformControls,
  type AdminProductReport,
  type AdminProductReportStatus,
  type AdminStore,
  type AdminUser,
} from "@/services/admin.service";
import { ApiError } from "@/services/api";
import LogoWordmark from "../ui/LogoWordmark";
import { AdminSharedCatalogue } from "./AdminSharedCatalogue";
import { AdminProductReports } from "./AdminProductReports";
import { AdminVendorApplications } from "./AdminVendorApplications";
import { AdminSellerOffers } from "./AdminSellerOffers";

export type AdminSection =
  | "overview"
  | "shops"
  | "people"
  | "vendorApplications"
  | "orders"
  | "reports"
  | "activity"
  | "usage"
  | "plans"
  | "sellerOffers"
  | "advertisements"
  | "campaigns"
  | "controls"
  | "sharedCatalogue";

const MODULES = [
  ["dashboard", "Tableau de bord"],
  ["inventory", "Inventaire"],
  ["orders", "Commandes"],
  ["customers", "Clients"],
  ["employees", "Employés"],
  ["transactions", "Transactions"],
  ["shop", "Boutique"],
  ["activity", "Historique d’activité"],
  ["appointments", "Rendez-vous"],
] as const;

const STORE_STATUSES = [
  ["ACTIVE", "Actif"],
  ["BROUILLON", "Brouillon"],
  ["EN_PAUSE", "En pause"],
  ["SUSPENDU", "Suspendu"],
  ["FERME", "Fermé"],
] as const;
const USER_STATUSES = [
  ["ACTIVE", "Actif"],
  ["EN_ATTENTE_VERIFICATION", "En attente de vérification"],
  ["SUSPENDU", "Suspendu"],
  ["DESACTIVE", "Désactivé"],
] as const;
const adStatuses = ["DRAFT", "SCHEDULED", "ACTIVE", "PAUSED", "EXPIRED", "ARCHIVED"];

const navigation: Array<{
  id: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "shops", label: "Boutiques", icon: Store },
  { id: "people", label: "Personnes", icon: Users },
  { id: "vendorApplications", label: "Demandes vendeur", icon: UserCheck },
  { id: "orders", label: "Commandes", icon: ClipboardList },
  { id: "reports", label: "Signalements", icon: Flag },
  { id: "activity", label: "Journal d’audit", icon: Activity },
  { id: "usage", label: "Clics et IA", icon: BarChart3 },
  { id: "plans", label: "Abonnements", icon: ShieldCheck },
  { id: "sellerOffers", label: "Offres vendeur", icon: Package },
  { id: "advertisements", label: "Publicités", icon: Megaphone },
  { id: "campaigns", label: "Campagnes publicitaires", icon: BarChart3 },
  { id: "controls", label: "Contrôles d’urgence", icon: Settings2 },
  { id: "sharedCatalogue", label: "Catalogue partagé", icon: Glasses },
];

type PlanDraft = {
  id?: string;
  code: string;
  name: string;
  description: string;
  modules: string[];
  maxEmployees: string;
  maxListings: string;
  monthlyAiTokens: string;
  active: boolean;
  reason: string;
};

const emptyPlan: PlanDraft = {
  code: "",
  name: "",
  description: "",
  modules: [],
  maxEmployees: "",
  maxListings: "",
  monthlyAiTokens: "",
  active: true,
  reason: "",
};

type AdvertisementDraft = {
  id?: string;
  campaignId: string;
  title: string;
  description: string;
  imageUrl: string;
  destinationUrl: string;
  advertiser: string;
  type: string;
  status: string;
  startsAt: string;
  endsAt: string;
  internalNotes: string;
  reason: string;
};

type CampaignDraft = {
  id?: string;
  name: string;
  status: string;
  targetAudience: string;
  targetLocation: string;
  startsAt: string;
  endsAt: string;
  budget: string;
  internalNotes: string;
  reason: string;
};

export function AdminWorkspace({
  initialSection = "overview",
}: {
  initialSection?: AdminSection;
}) {
  const { user, status, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [overview, setOverview] = useState<Record<string, number> | null>(null);
  const [stores, setStores] = useState<AdminStore[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [productReports, setProductReports] = useState<AdminProductReport[]>([]);
  const [clicks, setClicks] = useState<AdminClickSummary[]>([]);
  const [usage, setUsage] = useState<AdminAiUsage | null>(null);
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [advertisements, setAdvertisements] = useState<AdminAdvertisement[]>([]);
  const [campaigns, setCampaigns] = useState<AdminCampaign[]>([]);
  const [controls, setControls] = useState<AdminPlatformControls | null>(null);
  const [audit, setAudit] = useState<AdminAuditEvent[]>([]);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [userKind, setUserKind] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [storeFilter, setStoreFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [reportStatusFilter, setReportStatusFilter] = useState<AdminProductReportStatus | "">("");
  const [reportPageNumber, setReportPageNumber] = useState(1);
  const [reportTotalPages, setReportTotalPages] = useState(1);
  const [loading, setLoading] = useState(
    !["sharedCatalogue", "sellerOffers", "vendorApplications"].includes(initialSection),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
  const [advertisementDraft, setAdvertisementDraft] = useState<AdvertisementDraft | null>(null);
  const [campaignDraft, setCampaignDraft] = useState<CampaignDraft | null>(null);
  const [controlsReason, setControlsReason] = useState("");

  const fetchData = useCallback(async () => {
    const [
      metrics, storePage, userPage, orderPage, reportPage, clickPage, ai, planRows,
      auditPage, advertisements, campaigns, controls,
    ] =
      await Promise.all([
        adminService.overview(),
        adminService.stores(search),
        adminService.users(search, userKind || undefined),
        adminService.orders(search),
        adminService.productReports(reportStatusFilter || undefined, reportPageNumber),
        adminService.clicks(search),
        adminService.aiUsage(),
        adminService.plans(),
        adminService.audit({
          ...(entityFilter ? { entite_id: entityFilter } : {}),
          ...(storeFilter ? { magasin_id: storeFilter } : {}),
          ...(userFilter ? { utilisateur_id: userFilter } : {}),
        }),
        adminService.advertisements(),
        adminService.campaigns(),
        adminService.platformControls(),
      ]);
    return {
      metrics,
      stores: storePage.data,
      users: userPage.data,
      orders: orderPage.data,
      productReports: reportPage.data,
      reportTotalPages: reportPage.meta.totalPages,
      clicks: clickPage.data,
      ai,
      plans: planRows,
      audit: auditPage.data,
      advertisements,
      campaigns,
      controls,
    };
  }, [entityFilter, reportPageNumber, reportStatusFilter, search, storeFilter, userFilter, userKind]);

  const navigateTo = (nextSection: AdminSection) => {
    setSection(nextSection);
    if (nextSection === "sharedCatalogue") {
      router.push("/admin/shared-catalogue");
    } else if (pathname !== "/admin") {
      router.push("/admin");
    }
  };

  const applyData = useCallback((data: Awaited<ReturnType<typeof fetchData>>) => {
    setOverview(data.metrics);
    setStores(data.stores);
    setUsers(data.users);
    setOrders(data.orders);
    setProductReports(data.productReports);
    setReportTotalPages(data.reportTotalPages);
    setClicks(data.clicks);
    setUsage(data.ai);
    setPlans(data.plans);
    setAudit(data.audit);
    setAdvertisements(data.advertisements);
    setCampaigns(data.campaigns);
    setControls(data.controls);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      applyData(await fetchData());
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Impossible de charger les données administratives. Veuillez réessayer.",
      );
    } finally {
      setLoading(false);
    }
  }, [applyData, fetchData]);

  useEffect(() => {
    if (
      status === "authenticated" &&
      isSuperAdmin(user?.role) &&
      (pathname === "/admin/shared-catalogue" ? false : section !== "sharedCatalogue")
    ) {
      fetchData()
        .then(applyData)
        .catch((requestError: unknown) => {
          setError(
            requestError instanceof ApiError
              ? requestError.message
              : "Impossible de charger les données administratives. Veuillez réessayer.",
          );
        })
        .finally(() => setLoading(false));
    }
  }, [applyData, fetchData, pathname, section, status, user?.role]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearch(searchText.trim());
  };

  const showError = (reason: unknown) => {
    setError(
      reason instanceof ApiError
        ? reason.message
        : "L’action n’a pas pu être effectuée.",
    );
    setNotice("");
  };

  const runAction = async (action: (reason: string) => Promise<unknown>, message: string) => {
    const reason = window.prompt("Indiquez le motif de cette action administrative :");
    if (!reason?.trim()) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action(reason.trim());
      setNotice(message);
      await loadData();
    } catch (reason) {
      showError(reason);
    } finally {
      setSaving(false);
    }
  };

  const savePlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!planDraft) return;
    const payload = {
      code: planDraft.code,
      name: planDraft.name,
      description: planDraft.description || null,
      modules: planDraft.modules,
      maxEmployees: parseOptionalLimit(planDraft.maxEmployees),
      maxListings: parseOptionalLimit(planDraft.maxListings),
      monthlyAiTokens: parseOptionalLimit(planDraft.monthlyAiTokens),
      active: planDraft.active,
      reason: planDraft.reason.trim(),
    };
    if (payload.reason.length < 3) {
      setError("Saisissez un motif d’au moins 3 caractères pour cette modification d’abonnement.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (planDraft.id) {
        await adminService.updatePlan(planDraft.id, payload);
      } else {
        await adminService.createPlan(payload);
      }
      setPlanDraft(null);
      setNotice(planDraft.id ? "Abonnement mis à jour." : "Abonnement créé.");
      await loadData();
    } catch (reason) {
      showError(reason);
    } finally {
      setSaving(false);
    }
  };

  const saveAdvertisement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!advertisementDraft) return;
    const draft = advertisementDraft;
    const payload = {
      campaignId: draft.campaignId || null,
      title: draft.title.trim(),
      description: draft.description || null,
      imageUrl: draft.imageUrl || null,
      destinationUrl: draft.destinationUrl.trim(),
      advertiser: draft.advertiser.trim(),
      type: draft.type,
      status: draft.status,
      startsAt: dateToIso(draft.startsAt),
      endsAt: dateToIso(draft.endsAt),
      internalNotes: draft.internalNotes || null,
      reason: draft.reason.trim(),
    };
    if (payload.reason.length < 3) {
      setError("Saisissez un motif d’au moins 3 caractères pour cette modification de publicité.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (draft.id) await adminService.updateAdvertisement(draft.id, payload);
      else await adminService.createAdvertisement(payload);
      setAdvertisementDraft(null);
      setNotice(draft.id ? "Publicité mise à jour." : "Publicité créée.");
      await loadData();
    } catch (reason) {
      showError(reason);
    } finally {
      setSaving(false);
    }
  };

  const saveCampaign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!campaignDraft) return;
    const draft = campaignDraft;
    const payload = {
      name: draft.name.trim(),
      status: draft.status,
      targetAudience: draft.targetAudience || null,
      targetLocation: draft.targetLocation || null,
      startsAt: dateToIso(draft.startsAt),
      endsAt: dateToIso(draft.endsAt),
      budget: draft.budget.trim() ? Number(draft.budget) : null,
      internalNotes: draft.internalNotes || null,
      reason: draft.reason.trim(),
    };
    if (payload.reason.length < 3) {
      setError("Saisissez un motif d’au moins 3 caractères pour cette modification de campagne.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (draft.id) await adminService.updateCampaign(draft.id, payload);
      else await adminService.createCampaign(payload);
      setCampaignDraft(null);
      setNotice(draft.id ? "Campagne mise à jour." : "Campagne créée.");
      await loadData();
    } catch (reason) {
      showError(reason);
    } finally {
      setSaving(false);
    }
  };

  const saveControls = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!controls || controlsReason.trim().length < 3) {
      setError("Saisissez un motif d’au moins 3 caractères pour toute modification des contrôles d’urgence.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await adminService.updatePlatformControls({
        storeRegistrationsEnabled: controls.inscriptions_magasins,
        advertisementsEnabled: controls.publicites_activees,
        reason: controlsReason.trim(),
      });
      setControlsReason("");
      setNotice("Contrôles d’urgence mis à jour.");
      await loadData();
    } catch (reason) {
      showError(reason);
    } finally {
      setSaving(false);
    }
  };

  if (status === "loading") {
    return <AdminLoading />;
  }
  if (!user || status !== "authenticated") {
    return (
      <AdminGate
        title="Connexion requise"
        detail="Connectez-vous avec un compte administrateur pour ouvrir la console de la plateforme."
      />
    );
  }
  const activeSection: AdminSection =
    pathname === "/admin/shared-catalogue" ? "sharedCatalogue" : section;
  const adminSections: AdminSection[] = [
    "sharedCatalogue",
    "sellerOffers",
    "vendorApplications",
  ];
  if (
    !isSuperAdmin(user.role) &&
    !(user.role === "ADMIN" && adminSections.includes(activeSection))
  ) {
    return (
      <AdminGate
        title="Accès réservé aux administrateurs"
        detail="Cet espace est réservé aux administrateurs de la plateforme."
      />
    );
  }

  const isSuperAdminUser = isSuperAdmin(user.role);
  const visibleNavigation = isSuperAdminUser
    ? navigation
    : navigation.filter((item) => adminSections.includes(item.id));
  const pageTitle =
    navigation.find((item) => item.id === activeSection)?.label ?? "Vue d’ensemble";

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link className="admin-brand" href="/" aria-label="Lunetty, accueil">
          <span className="admin-brand-mark">L</span>
          <span>
            <LogoWordmark variant="auto" size="sm" as="div" />
            <small>{isSuperAdminUser ? "SUPER ADMIN" : "ADMIN"}</small>
          </span>
        </Link>
        <div className="admin-sidebar-label">ESPACE DE TRAVAIL</div>
        <nav className="admin-nav" aria-label="Sections d’administration">
          {visibleNavigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`admin-nav-item ${activeSection === id ? "is-active" : ""}`}
              onClick={() => navigateTo(id)}
              aria-current={activeSection === id ? "page" : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-user">
          <span className="admin-avatar">{user.prenom?.slice(0, 1) ?? "A"}</span>
          <span className="admin-sidebar-user-copy">
            <strong>{user.prenom} {user.nom}</strong>
            <small>{isSuperAdminUser ? "Super-administrateur" : "Administrateur"}</small>
          </span>
          <button type="button" className="admin-logout" onClick={signOut} title="Se déconnecter">
            <X size={16} />
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <div className="admin-breadcrumb">Lunetty / Administration</div>
            <h1>{pageTitle}</h1>
          </div>
          <div className="admin-topbar-actions">
            {activeSection !== "sharedCatalogue" && (
              <form className="admin-search" onSubmit={submitSearch}>
                <Search size={16} aria-hidden="true" />
                <input
                  aria-label="Rechercher des boutiques, des personnes ou des commandes"
                  placeholder="Rechercher sur la plateforme"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />
                <button type="submit">Rechercher</button>
              </form>
            )}
            <span className="admin-role-pill"><ShieldCheck size={14} /> {isSuperAdminUser ? "SUPER ADMIN" : "ADMIN"}</span>
          </div>
        </header>

        {activeSection !== "sharedCatalogue" && (error || notice) && (
          <div className={`admin-message ${error ? "is-error" : "is-success"}`} role="status">
            <span>{error || notice}</span>
            {error && <button type="button" onClick={() => void loadData()}>Réessayer</button>}
          </div>
        )}

        {activeSection !== "sharedCatalogue" && loading && <div className="admin-loading-line"><LoaderCircle size={15} /> Actualisation des données…</div>}

        {activeSection === "sharedCatalogue" && <AdminSharedCatalogue />}
        {activeSection === "overview" && overview && (
          <OverviewSection
            overview={overview}
            stores={stores.slice(0, 5)}
            onNavigate={navigateTo}
            onViewShop={(id) => {
              setStoreFilter(id);
              setUserFilter("");
              setEntityFilter("");
              setSection("activity");
            }}
          />
        )}
        {activeSection === "shops" && (
          <ShopsSection
            stores={stores}
            plans={plans}
            saving={saving}
            onAssignPlan={(storeId, planId) =>
              void runAction(
              (reason) =>
                  planId
                  ? adminService.assignStorePlan(storeId, planId, reason)
                  : adminService.removeStorePlan(storeId, reason),
                "Abonnement de la boutique mis à jour.",
              )
            }
            onChangeStatus={(storeId, nextStatus) =>
              void runAction(
              (reason) => adminService.updateStoreStatus(storeId, nextStatus, reason),
                "Statut de la boutique mis à jour.",
              )
            }
            onViewActivity={(id) => {
              setStoreFilter(id);
              setUserFilter("");
              setEntityFilter("");
              setSection("activity");
            }}
          />
        )}
        {activeSection === "people" && (
          <PeopleSection
            users={users}
            plans={plans}
            kind={userKind}
            onChangeKind={setUserKind}
            saving={saving}
            onAssignPlan={(id, planId) =>
              void runAction(
                (reason) =>
                  planId
                    ? adminService.assignUserPlan(id, planId, reason)
                    : adminService.removeUserPlan(id, reason),
                "Abonnement de l’utilisateur mis à jour.",
              )
            }
            onChangeStatus={(id, nextStatus) =>
              void runAction(
                (reason) => adminService.updateUserStatus(id, nextStatus, reason),
                "Statut de l’utilisateur mis à jour.",
              )
            }
            onViewActivity={(id) => {
              setUserFilter(id);
              setStoreFilter("");
              setEntityFilter("");
              setSection("activity");
            }}
          />
        )}
        {activeSection === "orders" && <OrdersSection orders={orders} />}
        {activeSection === "vendorApplications" && <AdminVendorApplications />}
        {activeSection === "reports" && (
          <AdminProductReports
            reports={productReports}
            status={reportStatusFilter}
            page={reportPageNumber}
            totalPages={reportTotalPages}
            saving={saving}
            onStatusChange={(nextStatus) => {
              setReportStatusFilter(nextStatus);
              setReportPageNumber(1);
            }}
            onPageChange={setReportPageNumber}
            onUpdateStatus={(reportId, nextStatus, response) =>
              void runAction(
                (reason) =>
                  adminService.updateProductReportStatus(
                    reportId,
                    nextStatus,
                    reason,
                    response,
                  ),
                "Statut du signalement mis à jour.",
              )
            }
            onSaveResponse={(reportId, response) =>
              void runAction(
                (reason) =>
                  adminService.updateProductReportResponse(
                    reportId,
                    response,
                    reason,
                  ),
                "Réponse publique enregistrée.",
              )
            }
            onRemoveProduct={(reportId, response) =>
              void runAction(
                (reason) =>
                  adminService.removeReportedProduct(reportId, reason, response),
                "Produit retiré et signalement résolu.",
              )
            }
            onChangeUserStatus={(reportId, nextStatus, response) =>
              void runAction(
                (reason) =>
                  adminService.updateReportedUserStatus(
                    reportId,
                    nextStatus,
                    reason,
                    response,
                  ),
                "Mesure appliquée au compte et signalement résolu.",
              )
            }
          />
        )}
        {activeSection === "activity" && (
          <ActivitySection
            audit={audit}
            storeFilter={storeFilter}
            userFilter={userFilter}
            entityFilter={entityFilter}
            onStoreFilterChange={(value) => {
              setStoreFilter(value);
              if (value) setUserFilter("");
            }}
            onUserFilterChange={(value) => {
              setUserFilter(value);
              if (value) setStoreFilter("");
            }}
            onEntityFilterChange={setEntityFilter}
            onSubmit={() => void loadData()}
          />
        )}
        {activeSection === "usage" && <UsageSection clicks={clicks} usage={usage} />}
        {activeSection === "plans" && (
          <PlansSection
            plans={plans}
            onCreate={() => setPlanDraft({ ...emptyPlan })}
            onEdit={(plan) => setPlanDraft(toPlanDraft(plan))}
            onToggle={(plan) =>
              void runAction(
                (reason) =>
                  adminService.updatePlan(plan.id, {
                    code: plan.code,
                    name: plan.nom,
                    description: plan.description,
                    modules: plan.modules,
                    maxEmployees: plan.max_employes,
                    maxListings: plan.max_annonces,
                    monthlyAiTokens: plan.tokens_ia_mensuels,
                    active: !plan.actif,
                    reason,
                  }),
                `Abonnement ${plan.actif ? "désactivé" : "activé"}.`,
              )
            }
          />
        )}
        {activeSection === "sellerOffers" && <AdminSellerOffers />}
        {activeSection === "advertisements" && (
          <AdvertisementsSection
            advertisements={advertisements}
            campaigns={campaigns}
            onCreate={() =>
              setAdvertisementDraft({
                campaignId: "",
                title: "",
                description: "",
                imageUrl: "",
                destinationUrl: "",
                advertiser: "",
                type: "BANNER",
                status: "DRAFT",
                startsAt: "",
                endsAt: "",
                internalNotes: "",
                reason: "",
              })
            }
            onEdit={(ad) => setAdvertisementDraft(toAdvertisementDraft(ad))}
          />
        )}
        {activeSection === "campaigns" && (
          <CampaignsSection
            campaigns={campaigns}
            onCreate={() =>
              setCampaignDraft({
                name: "",
                status: "DRAFT",
                targetAudience: "",
                targetLocation: "",
                startsAt: "",
                endsAt: "",
                budget: "",
                internalNotes: "",
                reason: "",
              })
            }
            onEdit={(campaign) => setCampaignDraft(toCampaignDraft(campaign))}
          />
        )}
        {activeSection === "controls" && controls && (
          <PlatformControlsSection
            controls={controls}
            reason={controlsReason}
            saving={saving}
            onReasonChange={setControlsReason}
            onChange={(patch) => setControls({ ...controls, ...patch })}
            onSubmit={saveControls}
          />
        )}
      </main>

      {planDraft && (
        <PlanModal
          draft={planDraft}
          saving={saving}
          onChange={setPlanDraft}
          onClose={() => setPlanDraft(null)}
          onSubmit={savePlan}
        />
      )}
      {advertisementDraft && (
        <AdvertisementModal
          draft={advertisementDraft}
          campaigns={campaigns}
          saving={saving}
          onChange={setAdvertisementDraft}
          onClose={() => setAdvertisementDraft(null)}
          onSubmit={saveAdvertisement}
        />
      )}
      {campaignDraft && (
        <CampaignModal
          draft={campaignDraft}
          saving={saving}
          onChange={setCampaignDraft}
          onClose={() => setCampaignDraft(null)}
          onSubmit={saveCampaign}
        />
      )}
    </div>
  );
}

function OverviewSection({
  overview,
  stores,
  onNavigate,
  onViewShop,
}: {
  overview: Record<string, number>;
  stores: AdminStore[];
  onNavigate: (section: AdminSection) => void;
  onViewShop: (id: string) => void;
}) {
  const cards = [
    { label: "Clients", value: overview.clients, icon: Users, tone: "gold" },
    { label: "Vendeurs", value: overview.opticians, icon: Store, tone: "blue" },
    { label: "Boutiques", value: overview.stores, icon: Building2, tone: "violet" },
    { label: "Employés", value: overview.employees, icon: ShieldCheck, tone: "green" },
    { label: "Commandes", value: overview.orders, icon: ClipboardList, tone: "orange" },
    { label: "Clics", value: overview.clicks, icon: MousePointerClick, tone: "pink" },
    { label: "Jetons IA ce mois-ci", value: overview.aiTokensThisMonth, icon: Sparkles, tone: "purple" },
    { label: "Événements d’audit", value: overview.auditEvents, icon: Activity, tone: "slate" },
  ];
  return (
    <div className="admin-content">
      <div className="admin-welcome">
        <div>
          <span className="admin-eyebrow">APERÇU DE LA PLATEFORME</span>
          <h2>Une vue globale de votre réseau optique.</h2>
          <p>Suivez les boutiques, les équipes, l’activité des clients, les commandes et l’utilisation des abonnements.</p>
        </div>
        <div className="admin-welcome-icon"><BarChart3 size={27} /></div>
      </div>
      <div className="admin-stat-grid">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <div className="admin-stat-card" key={label}>
            <span className={`admin-stat-icon tone-${tone}`}><Icon size={18} /></span>
            <span className="admin-stat-label">{label}</span>
            <strong>{formatNumber(value ?? 0)}</strong>
          </div>
        ))}
      </div>
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h3>Boutiques récemment ajoutées</h3><p>Derniers comptes actifs de la plateforme</p></div>
          <button className="admin-text-button" type="button" onClick={() => onNavigate("shops")}>Tout afficher <Eye size={14} /></button>
        </div>
        {stores.length === 0 ? <EmptyState text="Aucune boutique n’a encore été créée." /> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Boutique</th><th>Propriétaire</th><th>Équipe</th><th>Commandes</th><th>Abonnement</th><th>Statut</th><th /></tr></thead>
              <tbody>{stores.map((shop) => (
                <tr key={shop.id}>
                  <td><strong>{shop.nom}</strong><small>/{shop.slug}</small></td>
                  <td>{shop.owner?.prenom ?? "—"} {shop.owner?.nom ?? ""}</td>
                  <td>{formatNumber(shop.employees)}</td>
                  <td>{formatNumber(shop.orders)}</td>
                  <td>{shop.plan?.nom ?? <span className="admin-muted">Aucun abonnement</span>}</td>
                  <td><StatusBadge value={shop.statut} /></td>
                  <td><button className="admin-icon-button" type="button" title="Voir l’activité de la boutique" onClick={() => onViewShop(shop.id)}><Activity size={15} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ShopsSection({
  stores,
  plans,
  saving,
  onAssignPlan,
  onChangeStatus,
  onViewActivity,
}: {
  stores: AdminStore[];
  plans: AdminPlan[];
  saving: boolean;
  onAssignPlan: (storeId: string, planId: string) => void;
  onChangeStatus: (storeId: string, status: string) => void;
  onViewActivity: (id: string) => void;
}) {
  return (
    <div className="admin-content">
      <SectionIntro title="Répertoire des boutiques" detail={`${stores.length} boutiques dans cette vue. Sélectionnez un abonnement ou modifiez le statut de plateforme d’une boutique.`} />
      <div className="admin-panel">
        {stores.length === 0 ? <EmptyState text="Aucune boutique ne correspond à votre recherche." /> : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-wide-table">
              <thead><tr><th>Boutique et propriétaire</th><th>Équipe</th><th>Annonces</th><th>Commandes</th><th>Clics</th><th>Jetons IA</th><th>Abonnement</th><th>Statut</th><th>Journal</th></tr></thead>
              <tbody>{stores.map((shop) => (
                <tr key={shop.id}>
                  <td><strong>{shop.nom}</strong><small>{shop.owner?.email ?? shop.email ?? shop.slug}</small></td>
                  <td>{formatNumber(shop.employees)}</td>
                  <td>{formatNumber(shop.listings)}</td>
                  <td>{formatNumber(shop.orders)}</td>
                  <td>{formatNumber(shop.clicks)}</td>
                  <td>{formatNumber(shop.aiTokens)}</td>
                  <td>
                    <select
                      aria-label={`Abonnement de ${shop.nom}`}
                      value={shop.plan?.id ?? ""}
                      disabled={saving}
                      onChange={(event) => onAssignPlan(shop.id, event.target.value)}
                    >
                      <option value="">Aucun abonnement attribué</option>
                      {plans.filter((plan) => plan.actif).map((plan) => <option value={plan.id} key={plan.id}>{plan.nom}</option>)}
                    </select>
                  </td>
                  <td><select aria-label={`Statut de ${shop.nom}`} value={shop.statut} disabled={saving} onChange={(event) => onChangeStatus(shop.id, event.target.value)}>{STORE_STATUSES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></td>
                  <td><button className="admin-icon-button" type="button" title="Journal d’audit de la boutique" onClick={() => onViewActivity(shop.id)}><Activity size={15} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function PeopleSection({
  users,
  plans,
  kind,
  onChangeKind,
  saving,
  onAssignPlan,
  onChangeStatus,
  onViewActivity,
}: {
  users: AdminUser[];
  plans: AdminPlan[];
  kind: string;
  onChangeKind: (value: string) => void;
  saving: boolean;
  onAssignPlan: (id: string, planId: string) => void;
  onChangeStatus: (id: string, status: string) => void;
  onViewActivity: (id: string) => void;
}) {
  return (
    <div className="admin-content">
      <SectionIntro title="Personnes et accès" detail="Consultez les comptes clients et vendeurs, les appartenances aux boutiques, les statuts, les abonnements et l’utilisation de l’IA." />
      <div className="admin-filter-row">
        <label className="admin-field-label">Type de compte
          <select value={kind} onChange={(event) => onChangeKind(event.target.value)}>
            <option value="">Toutes les personnes</option>
            <option value="clients">Clients</option>
            <option value="opticians">Vendeurs</option>
            <option value="employees">Employés</option>
          </select>
        </label>
      </div>
      <div className="admin-panel">
        {users.length === 0 ? <EmptyState text="Aucune personne ne correspond aux filtres sélectionnés." /> : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-wide-table">
              <thead><tr><th>Personne</th><th>Compte</th><th>Appartenances aux boutiques</th><th>Commandes</th><th>Jetons IA</th><th>Abonnement</th><th>Statut</th><th>Journal</th></tr></thead>
              <tbody>{users.map((person) => (
                <tr key={person.id}>
                  <td><strong>{person.prenom} {person.nom}</strong><small>{person.email}</small></td>
                  <td>{person.profil_opticien ? "Vendeur" : person.profil_client ? "Client" : "Compte plateforme"}</td>
                  <td>{person.adhesions.length ? person.adhesions.map((membership) => `${membership.magasin.nom} · ${membership.role}`).join(", ") : "—"}</td>
                  <td>{formatNumber(person.orders)}</td>
                  <td>{formatNumber(person.aiTokens)}</td>
                  <td>
                    <select
                      aria-label={`Abonnement de ${person.prenom} ${person.nom}`}
                      value={person.plan?.id ?? ""}
                      disabled={saving}
                      onChange={(event) => onAssignPlan(person.id, event.target.value)}
                    >
                      <option value="">Aucun abonnement attribué</option>
                      {plans.filter((plan) => plan.actif).map((plan) => <option value={plan.id} key={plan.id}>{plan.nom}</option>)}
                    </select>
                  </td>
                  <td><select aria-label={`Statut de ${person.email}`} value={person.statut} disabled={saving} onChange={(event) => onChangeStatus(person.id, event.target.value)}>{USER_STATUSES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></td>
                  <td><button className="admin-icon-button" type="button" title="Journal d’audit de l’utilisateur" onClick={() => onViewActivity(person.id)}><Activity size={15} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function OrdersSection({ orders }: { orders: AdminOrder[] }) {
  return (
    <div className="admin-content">
      <SectionIntro title="Commandes de la plateforme" detail="Vue globale des commandes avec client, boutique, total et statut actuel." />
      <div className="admin-panel">
        {orders.length === 0 ? <EmptyState text="Aucune commande ne correspond à votre recherche." /> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Commande</th><th>Boutique</th><th>Client</th><th>Total</th><th>Statut</th><th>Créée le</th></tr></thead>
              <tbody>{orders.map((order) => (
                <tr key={order.id}>
                  <td><strong>#{order.numero_commande}</strong></td>
                  <td>{order.magasin.nom}</td>
                  <td>
                    {order.client_magasin
                      ? `${order.client_magasin.prenom} ${order.client_magasin.nom}`
                      : order.utilisateur
                        ? `${order.utilisateur.prenom} ${order.utilisateur.nom}`
                        : "Client"}
                    {order.utilisateur?.email && <small>{order.utilisateur.email}</small>}
                  </td>
                  <td>{formatMoney(order.total_general, order.devise)}</td>
                  <td><StatusBadge value={order.statut} /></td>
                  <td>{formatDate(order.cree_le)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ActivitySection({
  audit,
  storeFilter,
  userFilter,
  entityFilter,
  onStoreFilterChange,
  onUserFilterChange,
  onEntityFilterChange,
  onSubmit,
}: {
  audit: AdminAuditEvent[];
  storeFilter: string;
  userFilter: string;
  entityFilter: string;
  onStoreFilterChange: (value: string) => void;
  onUserFilterChange: (value: string) => void;
  onEntityFilterChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="admin-content">
      <SectionIntro title="Journal d’audit" detail="Historique d’audit immuable sur les boutiques et les comptes gérés par la plateforme." />
      <form className="admin-journal-filter" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        <div className="admin-journal-fields">
          <label>Identifiant boutique<input value={storeFilter} onChange={(event) => onStoreFilterChange(event.target.value)} placeholder="Filtrer par boutique" /></label>
          <label>Identifiant utilisateur<input value={userFilter} onChange={(event) => onUserFilterChange(event.target.value)} placeholder="Filtrer les actions liées à l’utilisateur" /></label>
          <label>Identifiant d’entité<input value={entityFilter} onChange={(event) => onEntityFilterChange(event.target.value)} placeholder="Filtrer par entité" /></label>
          <button className="admin-button admin-button-dark" type="submit"><Search size={15} /> Filtrer le journal</button>
        </div>
      </form>
      <div className="admin-panel">
        {audit.length === 0 ? <EmptyState text="Aucun événement d’audit ne correspond à ce filtre." /> : (
          <div className="admin-audit-list">
            {audit.map((event) => (
              <article className="admin-audit-row" key={event.id}>
                <span className="admin-audit-icon"><Activity size={16} /></span>
                <div className="admin-audit-copy">
                  <div><strong>{event.description || event.action}</strong><span className="admin-audit-action">{event.action}</span></div>
                  <p>{event.acteur_identite || "Système"} · {event.type_entite}{event.entite_id ? ` · ${event.entite_id}` : ""}{event.magasin_id ? ` · boutique ${event.magasin_id}` : ""}</p>
                  {event.raison && <p>Motif : {event.raison}</p>}
                </div>
                <time>{formatDate(event.cree_le)}</time>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function UsageSection({
  clicks,
  usage,
}: {
  clicks: AdminClickSummary[];
  usage: AdminAiUsage | null;
}) {
  return (
    <div className="admin-content">
      <SectionIntro title="Clics et utilisation de l’IA" detail="La consommation mensuelle de jetons IA provient des réponses du fournisseur ; les dépassements sont signalés, sans blocage." />
      <div className="admin-usage-cards">
        <div className="admin-usage-summary"><MousePointerClick size={20} /><span>Nombre total de clics enregistrés</span><strong>{formatNumber(clicks.reduce((sum, item) => sum + item.profileClicks + item.listingClicks, 0))}</strong><small>Profils de boutiques et fiches produits</small></div>
        <div className="admin-usage-summary"><Sparkles size={20} /><span>Jetons IA ce mois-ci</span>        <strong>{formatNumber([...(usage?.stores ?? []), ...(usage?.users ?? [])].reduce((sum, item) => sum + item.tokens, 0))}</strong><small>{usage?.month ? `Depuis ${formatDate(usage.month)}` : "Aucune utilisation enregistrée"}</small></div>
      </div>
      <div className="admin-two-column">
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h3>Clics sur les boutiques</h3><p>Activité des profils et des fiches</p></div></div>
          {clicks.length === 0 ? <EmptyState text="Aucun clic n’a encore été enregistré." /> : (
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Boutique</th><th>Profil</th><th>Fiches</th><th>Total</th></tr></thead><tbody>
              {clicks.map((row) => <tr key={row.magasin_id}><td><strong>{row.store?.nom ?? "Boutique supprimée"}</strong><small>{row.store?.slug ?? row.magasin_id}</small></td><td>{formatNumber(row.profileClicks)}</td><td>{formatNumber(row.listingClicks)}</td><td>{formatNumber(row.profileClicks + row.listingClicks)}</td></tr>)}
            </tbody></table></div>
          )}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><h3>Utilisation de l’IA par boutique</h3><p>Les avertissements de quota ne bloquent pas les requêtes</p></div></div>
          {!usage?.stores.length ? <EmptyState text="Aucune consommation de jetons du fournisseur n’est disponible pour ce mois." /> : (
            <div className="admin-usage-list">{usage.stores.map((row) => <UsageRow key={row.id ?? row.name} name={row.name} tokens={row.tokens} requests={row.requests} limit={row.limit} overLimit={row.overLimit} />)}</div>
          )}
        </section>
      </div>
      <section className="admin-panel">
        <div className="admin-panel-heading"><div><h3>Utilisation de l’IA par utilisateur</h3><p>Inclut le compte à l’origine d’une demande IA de boutique ; aucun appel IA côté client n’est actuellement effectué.</p></div></div>
        {!usage?.users.length ? <EmptyState text="Aucune utilisation IA individuelle n’est disponible pour ce mois." /> : (
          <div className="admin-usage-list">{usage.users.map((row) => <UsageRow key={row.id ?? row.name} name={row.name} detail={row.email ?? undefined} tokens={row.tokens} requests={row.requests} limit={row.limit} overLimit={row.overLimit} />)}</div>
        )}
      </section>
    </div>
  );
}

function UsageRow({
  name,
  detail,
  tokens,
  requests,
  limit,
  overLimit,
}: {
  name: string;
  detail?: string;
  tokens: number;
  requests: number;
  limit: number | null;
  overLimit: boolean;
}) {
  const percentage = limit ? Math.min(100, Math.round((tokens / limit) * 100)) : 0;
  return (
    <div className={`admin-usage-row ${overLimit ? "is-over-limit" : ""}`}>
      <div className="admin-usage-row-head"><span><strong>{name}</strong>{detail && <small>{detail}</small>}</span><span>{formatNumber(tokens)} jetons / {requests} demandes</span></div>
      <div className="admin-progress-track"><span style={{ width: `${percentage}%` }} /></div>
      <div className="admin-usage-row-foot"><span>{limit === null ? "Aucune limite mensuelle définie" : `${formatNumber(limit)} jetons maximum`}</span>{overLimit && <strong>Dépassement · avertissement uniquement</strong>}</div>
    </div>
  );
}

function PlansSection({
  plans,
  onCreate,
  onEdit,
  onToggle,
}: {
  plans: AdminPlan[];
  onCreate: () => void;
  onEdit: (plan: AdminPlan) => void;
  onToggle: (plan: AdminPlan) => void;
}) {
  return (
    <div className="admin-content">
      <div className="admin-section-intro">
        <div><span className="admin-eyebrow">ACCÈS ET LIMITES</span><h2>Abonnements</h2><p>Créez des niveaux, choisissez les modules activés et définissez les limites d’employés, d’annonces et de jetons IA mensuels.</p></div>
        <button className="admin-button admin-button-dark" type="button" onClick={onCreate}><Plus size={16} /> Nouvel abonnement</button>
      </div>
      {plans.length === 0 ? (
        <div className="admin-panel"><EmptyState text="Créez un abonnement pour commencer à attribuer des accès aux boutiques et aux utilisateurs." /></div>
      ) : (
        <div className="admin-plan-grid">
          {plans.map((plan) => (
            <article className={`admin-plan-card ${!plan.actif ? "is-disabled" : ""}`} key={plan.id}>
              <div className="admin-plan-card-top"><span className="admin-plan-symbol"><ShieldCheck size={19} /></span><span className={`admin-plan-status ${plan.actif ? "is-active" : ""}`}>{plan.actif ? "ACTIF" : "DÉSACTIVÉ"}</span></div>
              <h3>{plan.nom}</h3><p>{plan.description || "Sans description"}</p>
              <div className="admin-plan-code">{plan.code} · {plan._count.attributions} attributions</div>
              <div className="admin-plan-limits">
                <span><Users size={15} /> {plan.max_employes ?? "Illimité"} employés</span>
                <span><Package size={15} /> {plan.max_annonces ?? "Illimité"} annonces</span>
                <span><Sparkles size={15} /> {plan.tokens_ia_mensuels === null ? "Sans plafond IA" : `${formatNumber(plan.tokens_ia_mensuels)} jetons mensuels`}</span>
              </div>
              <div className="admin-module-tags">{plan.modules.map((module) => <span key={module}>{module}</span>)}</div>
              <div className="admin-plan-actions">
                <button className="admin-button admin-button-light" type="button" onClick={() => onEdit(plan)}><Pencil size={14} /> Modifier l’abonnement</button>
                <button className="admin-button admin-button-quiet" type="button" onClick={() => onToggle(plan)}>{plan.actif ? "Désactiver" : "Activer"}</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="admin-note"><ShieldCheck size={16} /><span>Les accès aux modules et les plafonds d’employés/d’annonces sont appliqués par l’API lors de l’attribution d’un abonnement. Les quotas IA restent uniquement informatifs.</span></div>
    </div>
  );
}

function AdvertisementsSection({
  advertisements,
  campaigns,
  onCreate,
  onEdit,
}: {
  advertisements: AdminAdvertisement[];
  campaigns: AdminCampaign[];
  onCreate: () => void;
  onEdit: (advertisement: AdminAdvertisement) => void;
}) {
  return (
    <div className="admin-content">
      <div className="admin-section-intro">
        <div>
          <span className="admin-eyebrow">MARKETING</span>
          <h2>Publicités</h2>
          <p>Gérez les créations publicitaires et leurs calendriers. Ce module réservé aux administrateurs ne publie pas de publicités sur les pages clients.</p>
        </div>
        <button className="admin-button admin-button-dark" type="button" onClick={onCreate}><Plus size={16} /> Nouvelle publicité</button>
      </div>
      <div className="admin-panel">
        {advertisements.length === 0 ? <EmptyState text="Aucune publicité n’a été créée." /> : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-wide-table">
              <thead><tr><th>Publicité</th><th>Campagne</th><th>Annonceur</th><th>Statut</th><th>Calendrier</th><th>Impressions</th><th>Clics / taux</th><th /></tr></thead>
              <tbody>{advertisements.map((ad) => (
                <tr key={ad.id}>
                  <td><strong>{ad.titre}</strong><small>{humanize(ad.type)}</small></td>
                  <td>{ad.campagne?.nom ?? "—"}</td>
                  <td>{ad.annonceur}</td>
                  <td><StatusBadge value={ad.statut} /></td>
                  <td>{ad.date_debut ? formatDate(ad.date_debut) : "Non programmée"}<small>{ad.date_fin ? `Jusqu’au ${formatDate(ad.date_fin)}` : "Sans date de fin"}</small></td>
                  <td>{formatNumber(ad.impressions)}</td>
                  <td>{formatNumber(ad.clicks)} / {ad.clickThroughRate === null ? "—" : `${ad.clickThroughRate}%`}</td>
                  <td><button className="admin-button admin-button-light" type="button" onClick={() => onEdit(ad)}><Pencil size={14} /> Modifier / archiver</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      <div className="admin-note"><Megaphone size={16} /><span>Les impressions et les clics proviennent uniquement des événements enregistrés. Aucun point de suivi ni emplacement publicitaire côté client n’est activé.</span></div>
      {campaigns.length === 0 && <p className="admin-muted">Créez d’abord une campagne publicitaire si vous souhaitez associer des créations à des campagnes.</p>}
    </div>
  );
}

function CampaignsSection({
  campaigns,
  onCreate,
  onEdit,
}: {
  campaigns: AdminCampaign[];
  onCreate: () => void;
  onEdit: (campaign: AdminCampaign) => void;
}) {
  return (
    <div className="admin-content">
      <div className="admin-section-intro">
        <div><span className="admin-eyebrow">MARKETING</span><h2>Campagnes publicitaires</h2><p>Définissez l’audience, la zone géographique, le budget, le calendrier et les notes administratives.</p></div>
        <button className="admin-button admin-button-dark" type="button" onClick={onCreate}><Plus size={16} /> Nouvelle campagne</button>
      </div>
      <div className="admin-panel">
        {campaigns.length === 0 ? <EmptyState text="Aucune campagne publicitaire n’a été créée." /> : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-wide-table">
              <thead><tr><th>Campagne</th><th>Statut</th><th>Cible</th><th>Calendrier</th><th>Budget</th><th>Créations</th><th /></tr></thead>
              <tbody>{campaigns.map((campaign) => (
                <tr key={campaign.id}>
                  <td><strong>{campaign.nom}</strong></td>
                  <td><StatusBadge value={campaign.statut} /></td>
                  <td>{campaign.public_cible ?? "Toute audience"}<small>{campaign.lieu_cible ?? "Toutes zones"}</small></td>
                  <td>{campaign.date_debut ? formatDate(campaign.date_debut) : "Non programmée"}<small>{campaign.date_fin ? `Jusqu’au ${formatDate(campaign.date_fin)}` : "Sans date de fin"}</small></td>
                  <td>{campaign.budget === null ? "—" : formatMoney(campaign.budget, "TND")}</td>
                  <td>{formatNumber(campaign._count.publicites)}</td>
                  <td><button className="admin-button admin-button-light" type="button" onClick={() => onEdit(campaign)}><Pencil size={14} /> Modifier</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function PlatformControlsSection({
  controls,
  reason,
  saving,
  onReasonChange,
  onChange,
  onSubmit,
}: {
  controls: AdminPlatformControls;
  reason: string;
  saving: boolean;
  onReasonChange: (reason: string) => void;
  onChange: (patch: Partial<AdminPlatformControls>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="admin-content">
      <SectionIntro title="Contrôles d’urgence" detail="Interrompez certaines opérations de la plateforme en cas d’incident. Les modifications sont auditées avec l’administrateur et le motif." />
      <form className="admin-panel admin-controls-form" onSubmit={onSubmit}>
        <label className="admin-checkbox-row">
          <input type="checkbox" checked={controls.inscriptions_magasins} onChange={(event) => onChange({ inscriptions_magasins: event.target.checked })} />
          <span><strong>Autoriser les nouvelles inscriptions de boutiques</strong><small>Lorsqu’elle est désactivée, la création d’une nouvelle boutique est refusée par le serveur.</small></span>
        </label>
        <label className="admin-checkbox-row">
          <input type="checkbox" checked={controls.publicites_activees} onChange={(event) => onChange({ publicites_activees: event.target.checked })} />
          <span><strong>Publicités activées</strong><small>Interrupteur global destiné à une diffusion publicitaire future ; l’affichage côté client n’est pas implémenté.</small></span>
        </label>
        <label>Motif de cette modification<textarea required minLength={3} maxLength={1000} value={reason} onChange={(event) => onReasonChange(event.target.value)} rows={3} /></label>
        <div className="admin-controls-meta">Dernière modification {formatDate(controls.modifie_le)}</div>
        <button className="admin-button admin-button-dark" type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer les contrôles d’urgence"}</button>
      </form>
    </div>
  );
}

function AdvertisementModal({
  draft,
  campaigns,
  saving,
  onChange,
  onClose,
  onSubmit,
}: {
  draft: AdvertisementDraft;
  campaigns: AdminCampaign[];
  saving: boolean;
  onChange: (draft: AdvertisementDraft | null) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const update = (patch: Partial<AdvertisementDraft>) => onChange({ ...draft, ...patch });
  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="admin-plan-modal" onSubmit={onSubmit}>
        <div className="admin-modal-heading"><div><span className="admin-eyebrow">MARKETING</span><h2>{draft.id ? "Modifier la publicité" : "Créer une publicité"}</h2></div><button type="button" className="admin-icon-button" onClick={onClose} aria-label="Fermer la boîte de dialogue"><X size={18} /></button></div>
        <div className="admin-form-grid">
          <label>Titre<input required maxLength={160} value={draft.title} onChange={(event) => update({ title: event.target.value })} /></label>
          <label>Annonceur<input required maxLength={160} value={draft.advertiser} onChange={(event) => update({ advertiser: event.target.value })} /></label>
          <label>Type<select value={draft.type} onChange={(event) => update({ type: event.target.value })}><option value="BANNER">Bandeau</option><option value="SPONSORED_LISTING">Annonce sponsorisée</option><option value="PROMOTION">Promotion</option></select></label>
          <label>Statut<select value={draft.status} onChange={(event) => update({ status: event.target.value })}>{adStatuses.map((status) => <option key={status} value={status}>{humanize(status)}</option>)}</select></label>
          <label>Campagne<select value={draft.campaignId} onChange={(event) => update({ campaignId: event.target.value })}><option value="">Aucune campagne</option>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.nom}</option>)}</select></label>
          <label>Lien vers l’image<input type="url" value={draft.imageUrl} onChange={(event) => update({ imageUrl: event.target.value })} placeholder="https://" /></label>
          <label className="admin-span-two">Lien de destination<input required type="url" value={draft.destinationUrl} onChange={(event) => update({ destinationUrl: event.target.value })} placeholder="https://" /></label>
          <label>Début<input type="datetime-local" value={draft.startsAt} onChange={(event) => update({ startsAt: event.target.value })} /></label>
          <label>Fin<input type="datetime-local" value={draft.endsAt} onChange={(event) => update({ endsAt: event.target.value })} /></label>
          <label className="admin-span-two">Description<textarea rows={2} value={draft.description} onChange={(event) => update({ description: event.target.value })} /></label>
          <label className="admin-span-two">Notes internes<textarea rows={2} value={draft.internalNotes} onChange={(event) => update({ internalNotes: event.target.value })} /></label>
          <label className="admin-span-two">Motif de cette modification<textarea required minLength={3} maxLength={1000} rows={2} value={draft.reason} onChange={(event) => update({ reason: event.target.value })} /></label>
        </div>
        <div className="admin-modal-actions"><button type="button" className="admin-button admin-button-light" onClick={onClose}>Annuler</button><button type="submit" className="admin-button admin-button-dark" disabled={saving}>{saving ? "Enregistrement…" : draft.id ? "Enregistrer la publicité" : "Créer la publicité"}</button></div>
      </form>
    </div>
  );
}

function CampaignModal({
  draft,
  saving,
  onChange,
  onClose,
  onSubmit,
}: {
  draft: CampaignDraft;
  saving: boolean;
  onChange: (draft: CampaignDraft | null) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const update = (patch: Partial<CampaignDraft>) => onChange({ ...draft, ...patch });
  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="admin-plan-modal" onSubmit={onSubmit}>
        <div className="admin-modal-heading"><div><span className="admin-eyebrow">MARKETING</span><h2>{draft.id ? "Modifier la campagne" : "Créer la campagne"}</h2></div><button type="button" className="admin-icon-button" onClick={onClose} aria-label="Fermer la boîte de dialogue"><X size={18} /></button></div>
        <div className="admin-form-grid">
          <label className="admin-span-two">Nom de la campagne<input required maxLength={160} value={draft.name} onChange={(event) => update({ name: event.target.value })} /></label>
          <label>Statut<select value={draft.status} onChange={(event) => update({ status: event.target.value })}>{adStatuses.map((status) => <option key={status} value={status}>{humanize(status)}</option>)}</select></label>
          <label>Audience cible<input maxLength={80} value={draft.targetAudience} onChange={(event) => update({ targetAudience: event.target.value })} /></label>
          <label>Zone cible<input maxLength={160} value={draft.targetLocation} onChange={(event) => update({ targetLocation: event.target.value })} /></label>
          <label>Budget (TND)<input type="number" min="0" step="0.001" value={draft.budget} onChange={(event) => update({ budget: event.target.value })} /></label>
          <label>Début<input type="datetime-local" value={draft.startsAt} onChange={(event) => update({ startsAt: event.target.value })} /></label>
          <label>Fin<input type="datetime-local" value={draft.endsAt} onChange={(event) => update({ endsAt: event.target.value })} /></label>
          <label className="admin-span-two">Notes internes<textarea rows={3} value={draft.internalNotes} onChange={(event) => update({ internalNotes: event.target.value })} /></label>
          <label className="admin-span-two">Motif de cette modification<textarea required minLength={3} maxLength={1000} rows={2} value={draft.reason} onChange={(event) => update({ reason: event.target.value })} /></label>
        </div>
        <div className="admin-modal-actions"><button type="button" className="admin-button admin-button-light" onClick={onClose}>Annuler</button><button type="submit" className="admin-button admin-button-dark" disabled={saving}>{saving ? "Enregistrement…" : draft.id ? "Enregistrer la campagne" : "Créer la campagne"}</button></div>
      </form>
    </div>
  );
}

function PlanModal({
  draft,
  saving,
  onChange,
  onClose,
  onSubmit,
}: {
  draft: PlanDraft;
  saving: boolean;
  onChange: (draft: PlanDraft | null) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const update = (patch: Partial<PlanDraft>) => onChange({ ...draft, ...patch });
  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="admin-plan-modal" onSubmit={onSubmit}>
        <div className="admin-modal-heading"><div><span className="admin-eyebrow">{draft.id ? "MODIFIER L’ABONNEMENT" : "NOUVEL ABONNEMENT"}</span><h2>{draft.id ? "Modifier l’abonnement" : "Créer l’abonnement"}</h2></div><button type="button" className="admin-icon-button" onClick={onClose} aria-label="Fermer la boîte de dialogue"><X size={18} /></button></div>
        <div className="admin-form-grid">
          <label>Nom de l’abonnement<input required value={draft.name} onChange={(event) => update({ name: event.target.value })} placeholder="Essentiel" /></label>
          <label>Code de l’abonnement<input required pattern="[A-Za-z0-9_-]+" value={draft.code} onChange={(event) => update({ code: event.target.value.toLowerCase() })} placeholder="essentiel" disabled={Boolean(draft.id)} /></label>
          <label className="admin-span-two">Description<textarea value={draft.description} onChange={(event) => update({ description: event.target.value })} rows={2} /></label>
          <label>Nombre maximum d’employés<input type="number" min="0" value={draft.maxEmployees} onChange={(event) => update({ maxEmployees: event.target.value })} placeholder="Illimité" /></label>
          <label>Annonces maximum<input type="number" min="0" value={draft.maxListings} onChange={(event) => update({ maxListings: event.target.value })} placeholder="Illimité" /></label>
          <label className="admin-span-two">Jetons IA mensuels<input type="number" min="0" value={draft.monthlyAiTokens} onChange={(event) => update({ monthlyAiTokens: event.target.value })} placeholder="Sans limite" /></label>
          <label className="admin-span-two">Motif de cette modification d’abonnement<textarea required minLength={3} maxLength={1000} rows={2} value={draft.reason} onChange={(event) => update({ reason: event.target.value })} /></label>
        </div>
        <fieldset className="admin-module-fieldset"><legend>Modules de boutique inclus</legend><div className="admin-module-options">
          {MODULES.map(([code, label]) => <label key={code}><input type="checkbox" checked={draft.modules.includes(code)} onChange={(event) => update({ modules: event.target.checked ? [...draft.modules, code] : draft.modules.filter((value) => value !== code) })} /><span>{label}</span></label>)}
        </div></fieldset>
        <label className="admin-checkbox-row"><input type="checkbox" checked={draft.active} onChange={(event) => update({ active: event.target.checked })} /> Abonnement actif et attribuable</label>
        <div className="admin-modal-actions"><button type="button" className="admin-button admin-button-light" onClick={onClose}>Annuler</button><button type="submit" className="admin-button admin-button-dark" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer l’abonnement"}</button></div>
      </form>
    </div>
  );
}

function SectionIntro({ title, detail }: { title: string; detail: string }) {
  return <div className="admin-section-intro"><div><span className="admin-eyebrow">RÉPERTOIRE DE LA PLATEFORME</span><h2>{title}</h2><p>{detail}</p></div></div>;
}

function StatusBadge({ value }: { value: string }) {
  return <span className={`admin-status-badge status-${value.toLowerCase()}`}>{humanize(value)}</span>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="admin-empty"><span><Eye size={19} /></span><p>{text}</p></div>;
}

function AdminLoading() {
  return <div className="admin-gate"><LoaderCircle size={24} className="admin-spin" /><span>Chargement de la session administrateur…</span></div>;
}

function AdminGate({ title, detail }: { title: string; detail: string }) {
  return <div className="admin-gate"><span className="admin-gate-icon"><ShieldCheck size={23} /></span><h1>{title}</h1><p>{detail}</p><Link href="/">Retourner sur Lunetty</Link></div>;
}

function isSuperAdmin(role: string | undefined) {
  return role === "SUPER_ADMIN";
}

function parseOptionalLimit(value: string) {
  return value.trim() === "" ? null : Number(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("fr-FR").format(value);
}

function formatMoney(value: string | number, currency: string) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("fr-TN", { style: "currency", currency }).format(amount)
    : `${value} ${currency}`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function humanize(value: string) {
  const translations: Record<string, string> = {
    DRAFT: "Brouillon",
    SCHEDULED: "Programmé",
    ACTIVE: "Actif",
    PAUSED: "En pause",
    EXPIRED: "Expiré",
    ARCHIVED: "Archivé",
    BROUILLON: "Brouillon",
    EN_PAUSE: "En pause",
    SUSPENDU: "Suspendu",
    FERME: "Fermé",
    EN_ATTENTE_VERIFICATION: "En attente de vérification",
    DESACTIVE: "Désactivé",
  };
  return translations[value] ?? value.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function toPlanDraft(plan: AdminPlan): PlanDraft {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.nom,
    description: plan.description ?? "",
    modules: plan.modules,
    maxEmployees: plan.max_employes?.toString() ?? "",
    maxListings: plan.max_annonces?.toString() ?? "",
    monthlyAiTokens: plan.tokens_ia_mensuels?.toString() ?? "",
    active: plan.actif,
    reason: "",
  };
}

function toAdvertisementDraft(ad: AdminAdvertisement): AdvertisementDraft {
  return {
    id: ad.id,
    campaignId: ad.campagne_id ?? "",
    title: ad.titre,
    description: ad.description ?? "",
    imageUrl: ad.url_image ?? "",
    destinationUrl: ad.url_destination,
    advertiser: ad.annonceur,
    type: ad.type,
    status: ad.statut,
    startsAt: dateToLocalInput(ad.date_debut),
    endsAt: dateToLocalInput(ad.date_fin),
    internalNotes: ad.notes_internes ?? "",
    reason: "",
  };
}

function toCampaignDraft(campaign: AdminCampaign): CampaignDraft {
  return {
    id: campaign.id,
    name: campaign.nom,
    status: campaign.statut,
    targetAudience: campaign.public_cible ?? "",
    targetLocation: campaign.lieu_cible ?? "",
    startsAt: dateToLocalInput(campaign.date_debut),
    endsAt: dateToLocalInput(campaign.date_fin),
    budget: campaign.budget?.toString() ?? "",
    internalNotes: campaign.notes_internes ?? "",
    reason: "",
  };
}

function dateToIso(value: string) {
  return value ? new Date(value).toISOString() : null;
}

function dateToLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}