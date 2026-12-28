"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Bell, ExternalLink, LogOut, Search } from "lucide-react";
import { useAuth, type Portal } from "../../../contexts/AuthContext";
import {
  employeeService,
  type EmployeeStore,
} from "../../../services/employee.service";
import { getStoreHref } from "@/app/lib/marketplace";
import { storesService, type OwnedStore } from "@/services/stores.service";
import {
  IconDashboard,
  IconOrders,
  IconInventory,
  IconAppointments,
  IconCatalog,
  IconStore,
  IconLocations,
  IconCustomers,
  IconMembers,
  IconProfile,
  IconActivity,
  IconEyeglasses,
  IconPlus,
  IconSparkles,
  IconX,
  IconChevronRight,
} from "../ui/Icons";
import { OpticianAssistantPanel } from "./OpticianAssistantPanel";
import LogoWordmark from "../ui/LogoWordmark";
import { LockedItem } from "../ui/LockedItem";
import { SellerProfileDialog } from "../optician/SellerProfileDialog";
import {
  isSellerWorkspaceRoute,
  isStockManagementRoute,
} from "@/app/lib/stock-routes";

const opticianNavGroups = [
  {
    title: "VUE D'ENSEMBLE",
    links: [
      { href: "dashboard", label: "Tableau de bord", icon: IconDashboard },
    ],
  },
  {
    title: "VENTES & SERVICE",
    links: [
      { href: "orders", label: "Commandes", icon: IconOrders },
      { href: "invoices", label: "Facturation", icon: IconOrders },
      { href: "customers", label: "Clients", icon: IconCustomers },
      { href: "chats", label: "Messages clients", icon: IconCustomers },
      { href: "after-sales", label: "Fidélité & rappels", icon: IconActivity },
    ],
  },
  {
    title: "STOCK & CATALOGUE",
    links: [
      { href: "inventory", label: "Inventaire & Stocks", icon: IconInventory },
      { href: "locations", label: "Emplacements", icon: IconLocations },
      { href: "purchasing", label: "Fournisseurs & commandes d’achat", icon: IconOrders },
    ],
  },
  {
    title: "ÉQUIPE",
    links: [
      { href: "members", label: "Collaborateurs", icon: IconMembers },
    ],
  },
  {
    title: "ADMINISTRATION",
    links: [
      { href: "activity", label: "Journal d'audit", icon: IconActivity },
    ],
  },
];

const clientNavLinks = [
  { href: "dashboard", label: "Tableau de bord", icon: IconDashboard },
  { href: "profile", label: "Profil", icon: IconProfile },
  { href: "stores", label: "Boutiques", icon: IconStore },
  { href: "products", label: "Catalogue", icon: IconCatalog },
  { href: "addresses", label: "Mes adresses", icon: IconLocations },
  { href: "orders", label: "Mes commandes", icon: IconOrders },
  { href: "appointments", label: "Mes rendez-vous", icon: IconAppointments },
  { href: "prescriptions", label: "Mes ordonnances", icon: IconCatalog },
  { href: "favorites", label: "Mes favoris", icon: IconEyeglasses },
  { href: "following", label: "Abonnements", icon: IconMembers },
  { href: "social", label: "Communauté", icon: IconActivity },
  { href: "notifications", label: "Notifications", icon: IconActivity },
  { href: "cart", label: "Mon panier", icon: IconInventory },
  { href: "try-on", label: "Essais virtuels", icon: IconSparkles },
];

const MOBILE_SIDEBAR_QUERY = "(max-width: 900px)";

function subscribeToSidebarBreakpoint(onChange: () => void) {
  const mediaQuery = window.matchMedia(MOBILE_SIDEBAR_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getSidebarBreakpointSnapshot() {
  return window.matchMedia(MOBILE_SIDEBAR_QUERY).matches;
}

export function AppShell({
  portal,
  children,
  employeeLinks = [],
  employeeStores = [],
  onEmployeeStoreChange,
  pendingOrderCount = 0,
}: {
  portal: Portal;
  children: ReactNode;
  employeeLinks?: { href: string; label: string }[];
  employeeStores?: EmployeeStore[];
  onEmployeeStoreChange?: (storeId: string) => void;
  pendingOrderCount?: number;
}) {
  const { user, logout, storeId, setStoreId } = useAuth();
  const pathname = usePathname();
  const isSellerWorkspacePage = isSellerWorkspaceRoute(pathname);
  const isStockManagementPage = isStockManagementRoute(pathname);
  const router = useRouter();
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sellerProfileOpen, setSellerProfileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const globalSearchRef = useRef<HTMLInputElement>(null);
  const isMobile = useSyncExternalStore(
    subscribeToSidebarBreakpoint,
    getSidebarBreakpointSnapshot,
    () => false,
  );
  const [opticianStores, setOpticianStores] = useState<EmployeeStore[]>([]);
  const [ownedStores, setOwnedStores] = useState<OwnedStore[]>([]);
  const [reactivatingStoreId, setReactivatingStoreId] = useState("");
  const [reactivateError, setReactivateError] = useState("");
  const [storeLoadError, setStoreLoadError] = useState("");
  const isSidebarCollapsed = isMobile ? !sidebarCollapsed : sidebarCollapsed;

  useEffect(() => {
    let isMounted = true;
    if (portal !== "optician" || !user) {
      return () => {
        isMounted = false;
      };
    }
    Promise.all([employeeService.me(), storesService.owned()])
      .then(([{ stores }, { stores: owned }]) => {
        if (!isMounted) return;
        const memberships = Array.isArray(stores) ? stores : [];
        const ownerStores = Array.isArray(owned) ? owned : [];
        setOpticianStores(memberships);
        setOwnedStores(ownerStores);
        setStoreLoadError("");
        if (!memberships.some((membership) => membership.storeId === storeId)) {
          setStoreId(memberships[0]?.storeId ?? "");
        }
      })
      .catch((reason: unknown) => {
        if (!isMounted) return;
        setStoreLoadError(
          reason instanceof Error
            ? reason.message
            : "Impossible de charger vos boutiques.",
        );
      });
    return () => {
      isMounted = false;
    };
  }, [portal, setStoreId, storeId, user]);

  const userInitials = (user?.prenom?.[0] || "") + (user?.nom?.[0] || "U");
  const availableStores =
    portal === "employee" ? employeeStores : opticianStores;
  const activeStore = availableStores.find(
    (membership) => membership.storeId === storeId,
  );
  const activeStoreIds = new Set(availableStores.map(({ storeId: id }) => id));
  const sidebarStoreOptions = [
    ...availableStores.map((membership) => ({
      storeId: membership.storeId,
      membershipId: membership.membershipId,
      name: membership.store.nom,
      disabled: false,
    })),
    ...ownedStores
      .filter((owned) => !activeStoreIds.has(owned.storeId))
      .map((owned) => ({
        storeId: owned.storeId,
        membershipId: owned.membershipId,
        name: owned.store.nom,
        disabled: owned.status === "FERME" || owned.deletedAt !== null,
      })),
  ];
  const closedOwnedStores = ownedStores.filter(
    (owned) => owned.status === "FERME" || owned.deletedAt !== null,
  );
  const storeSwitcherCount = sidebarStoreOptions.length;
  const sellerOffer = portal === "optician"
    ? user?.offre_vendeur_snapshot ?? null
    : null;
  const hasEspacePro = activeStore?.features.stock_management === true;
  const hasStockManagement = hasEspacePro;
  const hasGlassesSales = true;
  const hasAiAssistant =
    activeStore?.features.ai_assistant === true &&
    (activeStore.role === "PROPRIETAIRE" || activeStore.assistantEnabled);
  const activeStorePermissions = activeStore?.permissions ?? [];
  const isEmployeeRole = activeStore?.role === "EMPLOYE";
  const reactivateOwnedStore = async (ownedStore: OwnedStore) => {
    setReactivatingStoreId(ownedStore.storeId);
    setReactivateError("");
    try {
      await storesService.reactivate(ownedStore.storeId);
      const { stores } = await employeeService.me();
      setOpticianStores(stores);
      setOwnedStores((current) =>
        current.map((store) =>
          store.storeId === ownedStore.storeId
            ? { ...store, status: "ACTIVE", deletedAt: null }
            : store,
        ),
      );
      setStoreId(ownedStore.storeId);
      router.replace("/optician/dashboard");
    } catch (reason: unknown) {
      setReactivateError(
        reason instanceof Error
          ? reason.message
          : "Impossible de réactiver cette boutique.",
      );
    } finally {
      setReactivatingStoreId("");
    }
  };
  const canViewMembers =
    !isEmployeeRole &&
    (activeStore?.role === "PROPRIETAIRE" ||
      activeStorePermissions.includes("employees.view"));
  const canViewActivity =
    !isEmployeeRole &&
    (activeStore?.role === "PROPRIETAIRE" ||
      activeStorePermissions.includes("activity.view_all") ||
      activeStorePermissions.includes("activity.view_own"));
  const visibleOpticianNavGroups = opticianNavGroups
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        if (link.href === "chats" && portal === "optician") return false;
        if (link.href === "chats" && isStockManagementPage) return false;
        if (!hasEspacePro) return false;
        if (link.href === "inventory" || link.href === "locations") {
          return hasStockManagement;
        }
        if (link.href === "purchasing") {
          return (
            activeStore?.role === "PROPRIETAIRE" ||
            activeStorePermissions.includes("inventory.manage_purchase_orders")
          );
        }
        if (link.href === "members") return canViewMembers;
        if (link.href === "activity") return canViewActivity;
        if (link.href === "invoices") {
          return (
            activeStore?.role === "PROPRIETAIRE" ||
            activeStorePermissions.includes("invoices.view")
          );
        }
        if (link.href === "after-sales") {
          return (
            activeStore?.role === "PROPRIETAIRE" ||
            activeStorePermissions.includes("after_sales.view") ||
            activeStorePermissions.includes("loyalty.view")
          );
        }
        return true;
      }),
    }))
    .filter((group) => group.links.length > 0);
  const visibleEmployeeLinks = employeeLinks.filter((link) => {
    const href = link.href.toLowerCase();
    if (
      href.includes("member") ||
      href.includes("equipe") ||
      href.includes("settings") ||
      href.includes("param") ||
      href.includes("offer") ||
      href.includes("offre") ||
      href.includes("subscription") ||
      href.includes("abonnement")
    ) {
      return false;
    }
    if (
      href === "inventory" ||
      href === "locations" ||
      href.includes("stock")
    ) {
      return hasStockManagement;
    }
    if (href === "purchasing") return hasStockManagement;
    if (href.includes("catalog") || href.includes("product")) {
      return hasGlassesSales;
    }
    return true;
  });
  if (
    portal === "employee" &&
    !visibleEmployeeLinks.some((link) => link.href === "dashboard")
  ) {
    visibleEmployeeLinks.unshift({ href: "dashboard", label: "Tableau de bord" });
  }
  const searchItems =
    portal === "employee"
      ? visibleEmployeeLinks.map((link) => ({
          ...link,
          target: `/employee/${link.href}`,
          icon: IconDashboard,
        }))
      : visibleOpticianNavGroups.flatMap((group) =>
          group.links.map((link) => ({
            ...link,
            target: `/optician/${link.href}`,
          })),
        );
  const searchMatches = searchItems
    .filter((item) =>
      item.label
        .toLocaleLowerCase("fr")
        .includes(globalSearch.trim().toLocaleLowerCase("fr")),
    )
    .slice(0, 6);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setGlobalSearchOpen(true);
        window.requestAnimationFrame(() => globalSearchRef.current?.focus());
      }
      if (event.key === "Escape") setGlobalSearchOpen(false);
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const openSearchResult = (target: string) => {
    router.push(target);
    setGlobalSearch("");
    setGlobalSearchOpen(false);
  };

  const handleLogout = async () => {
    setLogoutError("");
    if (await logout()) {
      router.replace("/");
      return;
    }
    setLogoutError("La déconnexion n’a pas abouti. Veuillez réessayer.");
  };

  return (
    <div className={`app-shell opt-shell${portal === "optician" || portal === "employee" ? " optician-portal" : ""}${isSidebarCollapsed ? " sidebar-collapsed" : " sidebar-expanded"}`}>
      {/* Sidebar */}
      <aside className="sidebar opt-sidebar">
        {/* Brand */}
        <div className="opt-sidebar-brand-block">
          <Link
            className="opt-brand-wrap"
            href={`/${portal}/dashboard`}
            aria-label={
              portal === "optician"
                ? "Lunetty, espace vendeur"
                : portal === "employee"
                  ? "Lunetty, espace collaborateur"
                  : "Lunetty, espace client"
            }
          >
            <div className="opt-brand-copy">
              <LogoWordmark
                className="opt-sidebar-wordmark"
                spacing="0.25em"
                variant="auto"
                size="sm"
                as="div"
              />
              <span className="opt-brand-eyebrow">
                {portal === "optician" || portal === "employee"
                  ? "ATELIER OPTIQUE"
                  : portal === "client"
                    ? "ESPACE CLIENT"
                    : "ESPACE COLLABORATEUR"}
              </span>
            </div>
            <span className="opt-brand-collapsed-mark" aria-hidden="true">L</span>
          </Link>
          {portal === "optician" && activeStore && (
            <Link
              href={getStoreHref({
                id: activeStore.storeId,
                slug: activeStore.store.slug,
              })}
              aria-label="Voir le front office de ma boutique"
              className="grid size-8 shrink-0 place-items-center rounded-full border border-white/20 bg-white/[0.04] text-[#f5f0e7] transition hover:border-[#ebcb8c] hover:text-[#ebcb8c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ebcb8c]"
              title="Voir le front office"
            >
              <ExternalLink aria-hidden="true" size={15} />
            </Link>
          )}
          <button
            aria-expanded={!isSidebarCollapsed}
            aria-label={isSidebarCollapsed ? "Développer la barre latérale" : "Réduire la barre latérale"}
            className="opt-sidebar-toggle"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            title={isSidebarCollapsed ? "Développer la barre latérale" : "Réduire la barre latérale"}
            type="button"
          >
            <IconChevronRight height={18} width={18} />
          </button>
        </div>

        {(portal === "optician" || (portal === "employee" && availableStores.length > 1)) && (
          <div className="field opt-store-widget">
            <span className="opt-store-widget-label">BOUTIQUE</span>
            {portal === "optician" && storeSwitcherCount > 1 ? (
              <select
                aria-label="Boutique active"
                value={activeStore?.storeId ?? ""}
                onChange={(event) => {
                  setStoreId(event.target.value);
                }}
                disabled={availableStores.length < 2}
              >
                {!activeStore && (
                  <option value="" disabled>
                    Choisir une boutique active
                  </option>
                )}
                {sidebarStoreOptions.map((option) => (
                  <option
                    key={option.membershipId}
                    value={option.storeId}
                    disabled={option.disabled}
                  >
                    {option.name}{option.disabled ? " · Fermée" : ""}
                  </option>
                ))}
              </select>
            ) : portal === "employee" ? (
              <select
                aria-label="Boutique active"
                value={activeStore?.storeId ?? ""}
                onChange={(event) => onEmployeeStoreChange?.(event.target.value)}
              >
                {availableStores.map((membership) => (
                  <option
                    key={membership.membershipId}
                    value={membership.storeId}
                  >
                    {membership.store.nom}
                  </option>
                ))}
              </select>
            ) : (
              <span className="opt-store-name">
                {activeStore?.store.nom ??
                  sidebarStoreOptions[0]?.name ??
                  "Aucune boutique associée"}
              </span>
            )}
            {portal === "optician" && storeLoadError && (
              <span className="opt-store-load-error" role="alert">
                {storeLoadError}
              </span>
            )}
            {portal === "optician" &&
              closedOwnedStores.map((owned) => (
                <button
                  key={owned.storeId}
                  className="opt-store-reactivate"
                  disabled={reactivatingStoreId === owned.storeId}
                  onClick={() => void reactivateOwnedStore(owned)}
                  type="button"
                >
                  {reactivatingStoreId === owned.storeId
                    ? "Réactivation…"
                    : `Réactiver ${owned.store.nom}`}
                </button>
              ))}
            {portal === "optician" && reactivateError && (
              <span className="opt-store-load-error" role="alert">
                {reactivateError}
              </span>
            )}
          </div>
        )}
        {portal === "employee" && availableStores.length < 2 && (
          <div className="field opt-store-widget">
            <span className="opt-store-widget-label">BOUTIQUE</span>
            <span className="opt-store-name">
              {activeStore?.store.nom ?? "Aucune boutique associée"}
            </span>
          </div>
        )}

        {/* Navigation Links */}
        <nav
          className="side-nav opt-nav"
          aria-label={`${portal} navigation`}
          data-lenis-prevent
        >
          {portal === "optician" ? (
            <>
              {visibleOpticianNavGroups.map((group) => (
                <div key={group.title} className="opt-nav-group">
                  <span className="opt-nav-group-title">{group.title}</span>
                  {group.links.map((link) => {
                    const target = `/optician/${link.href}`;
                    const isActive = pathname === target || pathname.startsWith(`${target}/`);
                    const Icon = link.icon;
                    return (
                      <Link
                        key={link.href}
                        className={`opt-nav-link ${isActive ? "active" : ""}`}
                        href={target}
                        aria-current={isActive ? "page" : undefined}
                        aria-label={
                          link.href === "orders" && pendingOrderCount > 0
                            ? `${link.label}, ${pendingOrderCount} commandes à préparer`
                            : link.label
                        }
                        title={link.label}
                        onClick={() => {
                          if (isMobile) setSidebarCollapsed(false);
                        }}
                      >
                        <Icon className="opt-nav-icon" height={18} width={18} />
                        <span className="opt-nav-label">{link.label}</span>
                        {link.href === "orders" && pendingOrderCount > 0 && (
                          <span className="opt-nav-badge" aria-hidden="true">
                            {pendingOrderCount > 99 ? "99+" : pendingOrderCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </>
          ) : portal === "client" ? (
            <div className="opt-nav-group">
              <span className="opt-nav-group-title">MON ESPACE</span>
              {clientNavLinks.map((link) => {
                const target = `/client/${link.href}`;
                const isActive =
                  pathname === target || pathname.startsWith(`${target}/`);
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    className={`opt-nav-link ${isActive ? "active" : ""}`}
                    href={target}
                    aria-current={isActive ? "page" : undefined}
                    aria-label={link.label}
                    title={link.label}
                    onClick={() => {
                      if (isMobile) setSidebarCollapsed(false);
                    }}
                  >
                    <Icon className="opt-nav-icon" height={18} width={18} />
                    <span className="opt-nav-label">{link.label}</span>
                  </Link>
                );
              })}
            </div>
          ) : portal === "employee" ? (
            <>
              {opticianNavGroups.map((group) => (
                <div className="opt-nav-group" key={group.title}>
                  <span className="opt-nav-group-title">{group.title}</span>
                  {group.links.map((link) => {
                    const target = `/employee/${link.href}`;
                    const isActive = pathname === target || pathname.startsWith(`${target}/`);
                    const Icon = link.icon;
                    const allowed =
                      link.href === "dashboard" ||
                      (link.href === "orders" && activeStorePermissions.includes("orders.view")) ||
                      (link.href === "invoices" && activeStorePermissions.includes("invoices.view")) ||
                      (link.href === "after-sales" &&
                        (activeStorePermissions.includes("after_sales.view") ||
                          activeStorePermissions.includes("loyalty.view"))) ||
                      ((link.href === "customers" || link.href === "chats") &&
                        !(link.href === "chats" && isStockManagementPage) &&
                        (activeStorePermissions.includes("clients.read") ||
                          activeStorePermissions.includes("dashboard.view_customers"))) ||
                      (link.href === "inventory" &&
                        activeStorePermissions.includes("inventory.view")) ||
                      (link.href === "locations" &&
                        activeStorePermissions.includes("inventory.manage_locations")) ||
                      (link.href === "purchasing" &&
                        hasStockManagement &&
                        activeStorePermissions.includes(
                          "inventory.manage_purchase_orders",
                        ));
                    const ownerOnly = link.href === "members" || link.href === "activity";
                    if (allowed) {
                      return (
                        <Link
                          key={link.href}
                          className={`opt-nav-link ${isActive ? "active" : ""}`}
                          href={target}
                          aria-current={isActive ? "page" : undefined}
                          aria-label={link.label}
                          title={link.label}
                          onClick={() => {
                            if (isMobile) setSidebarCollapsed(false);
                          }}
                        >
                          <Icon className="opt-nav-icon" height={18} width={18} />
                          <span className="opt-nav-label">{link.label}</span>
                        </Link>
                      );
                    }
                    return (
                      <LockedItem
                        key={link.href}
                        ownerOnly={ownerOnly}
                        className="opt-nav-link opt-nav-link-locked"
                      >
                        <Icon className="opt-nav-icon" height={18} width={18} />
                        <span className="opt-nav-label">{link.label}</span>
                      </LockedItem>
                    );
                  })}
                </div>
              ))}
            </>
          ) : null}
        </nav>

        {/* Sidebar Footer User & Actions */}
        <div className="sidebar-actions opt-sidebar-footer">
          <div className="opt-user-profile-card">
            {portal === "optician" ? (
              <button
                className="opt-user-profile-trigger"
                onClick={() => setSellerProfileOpen(true)}
                type="button"
                aria-haspopup="dialog"
              >
                <span className="opt-user-avatar">{userInitials.toUpperCase() || "ME"}</span>
                <span className="opt-user-info">
                  <span className="opt-user-name">{user?.prenom} {user?.nom}</span>
                  <span className="opt-user-role">Vendeur / Gérant</span>
                </span>
              </button>
            ) : (
              <>
                <div className="opt-user-avatar">{userInitials.toUpperCase() || "ME"}</div>
                <div className="opt-user-info">
                  <span className="opt-user-name">{user?.prenom} {user?.nom}</span>
                  <span className="opt-user-role">
                    {portal === "client"
                      ? "Client"
                      : `Collaborateur · ${activeStore?.store.nom ?? "Lunetty"}`}
                  </span>
                </div>
              </>
            )}
            {portal === "optician" && hasEspacePro && !isStockManagementPage && (
              <section className="opt-plan-summary" aria-label="Votre offre vendeur">
                <span className="opt-plan-summary-label">VOTRE OFFRE</span>
                {sellerOffer ? (
                  <>
                    <strong>{sellerOffer.planName}</strong>
                    <span>
                      {sellerOffer.totalPrice} DT / {periodLabel(sellerOffer.billingPeriod)}
                    </span>
                    {sellerOffer.addons.map((addon) => (
                      <span key={addon.id}>{addon.name} inclus</span>
                    ))}
                  </>
                ) : (
                  <span>Aucune offre enregistrée</span>
                )}
              </section>
            )}
          </div>

          <div className="opt-footer-controls">
            {logoutError && <p className="text-sm text-red-700" role="alert">{logoutError}</p>}
            {portal === "optician" && hasAiAssistant && (
              <Link className="button secondary full-width opt-footer-link" href="/">
                Espace client
              </Link>
            )}
            {portal === "client" && (
              <Link className="button secondary full-width opt-footer-link" href="/">
                Retour au site
              </Link>
            )}
            <button
              className="button secondary full-width opt-logout-btn"
              onClick={() => void handleLogout()}
              aria-label="Déconnexion"
              title="Déconnexion"
              type="button"
            >
              <LogOut aria-hidden="true" size={16} />
              <span className="opt-logout-label">Se déconnecter</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Page Area */}
      <main className="main-content opt-main">
        {/* Sticky top action strip for Optician */}
        {(portal === "optician" || portal === "employee") && (
          <div className="opt-top-bar">
            <div className="opt-top-bar-left">
              <div className="opt-global-search-wrap">
                <div className="opt-global-search">
                  <Search aria-hidden="true" size={17} />
                  <input
                    ref={globalSearchRef}
                    aria-label="Recherche globale"
                    autoComplete="off"
                    onChange={(event) => {
                      setGlobalSearch(event.target.value);
                      setGlobalSearchOpen(true);
                    }}
                    onFocus={() => setGlobalSearchOpen(true)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && searchMatches[0]) {
                        event.preventDefault();
                        openSearchResult(searchMatches[0].target);
                      }
                    }}
                    placeholder="Rechercher dans l’espace"
                    value={globalSearch}
                  />
                  <kbd>⌘ / Ctrl K</kbd>
                </div>
                {globalSearchOpen && (
                  <div className="opt-global-search-results" role="group" aria-label="Résultats de recherche">
                    {searchMatches.length > 0 ? (
                      searchMatches.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.href}
                            onClick={() => openSearchResult(item.target)}
                            type="button"
                          >
                            <Icon aria-hidden="true" height={16} width={16} />
                            {item.label}
                          </button>
                        );
                      })
                    ) : (
                      <p role="status">Aucune page ne correspond à cette recherche.</p>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="opt-top-bar-actions">
              {portal === "optician" && canViewActivity && (
                <Link
                  aria-label="Notifications et activité récente"
                  className="opt-icon-button"
                  href="/optician/activity"
                  title="Notifications et activité"
                >
                  <Bell aria-hidden="true" size={18} />
                </Link>
              )}
              {portal === "employee" &&
                (activeStorePermissions.includes("orders.view") ||
                activeStorePermissions.includes("clients.read") ? (
                  <Link
                    aria-label="Notifications"
                    className="opt-icon-button"
                    href="/employee/dashboard"
                    title="Notifications"
                  >
                    <Bell aria-hidden="true" size={18} />
                  </Link>
                ) : (
                  <LockedItem ownerOnly={false} className="opt-icon-button">
                    <Bell aria-hidden="true" size={18} />
                  </LockedItem>
                ))}
              {portal === "optician" &&
                <Link className="button primary opt-new-order-button" href="/optician/orders">
                  <IconPlus aria-hidden="true" height={17} width={17} />
                  <span>Nouvelle commande</span>
                </Link>}
              {portal === "employee" &&
                (activeStorePermissions.includes("orders.create") ? (
                  <Link className="button primary opt-new-order-button" href="/employee/orders">
                    <IconPlus aria-hidden="true" height={17} width={17} />
                    <span>Nouvelle commande</span>
                  </Link>
                ) : (
                  <LockedItem ownerOnly={false} className="button opt-new-order-button opt-new-order-button-locked">
                    <IconPlus aria-hidden="true" height={17} width={17} />
                    <span>Nouvelle commande</span>
                  </LockedItem>
                ))}
            </div>
          </div>
        )}

        {children}
      </main>
      {portal === "optician" && hasEspacePro && !isSellerWorkspacePage && (
        <aside className="chatbot-placeholder" aria-label="Assistant boutique">
          <OpticianAssistantPanel
            key={storeId || "no-store"}
            open={chatbotOpen}
            storeId={storeId}
            storeName={activeStore?.store.nom ?? "Boutique"}
            onClose={() => setChatbotOpen(false)}
          />
          <button
            className="chatbot-trigger opt-chatbot-btn"
            onClick={() => setChatbotOpen((open) => !open)}
            type="button"
            aria-label={chatbotOpen ? "Fermer l’assistant" : "Ouvrir l’assistant"}
            aria-expanded={chatbotOpen}
            title={chatbotOpen ? "Fermer l’assistant" : "Assistant"}
          >
            {chatbotOpen ? <IconX height={23} width={23} /> : <IconSparkles height={23} width={23} />}
          </button>
        </aside>
      )}
      {portal === "optician" && sellerProfileOpen && (
        <SellerProfileDialog
          fullName={`${user?.prenom ?? ""} ${user?.nom ?? ""}`.trim()}
          email={user?.email ?? ""}
          onClose={() => setSellerProfileOpen(false)}
        />
      )}
    </div>
  );
}

function periodLabel(period: "MENSUEL" | "ANNUEL" | "UNIQUE") {
  if (period === "MENSUEL") return "mois";
  if (period === "ANNUEL") return "an";
  return "une fois";
}
