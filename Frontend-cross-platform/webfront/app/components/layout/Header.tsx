"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Flag, Heart, LogOut, Plus, Search, Settings, ShieldCheck, ShoppingBag, Store, UserRound } from "lucide-react";
import AuthModal from "../Auth/AuthModal";
import Logo from "../ui/Logo";
import { useAuth as useAppAuth } from "@/lib/auth-context";
import { useAuth as usePortalAuth } from "@/contexts/AuthContext";
import type { AccountType, AuthUser } from "@/lib/auth";
import { getStoreHref } from "@/app/lib/marketplace";
import { employeeService } from "@/services/employee.service";
import type { EmployeeStore } from "@/services/employee.service";
import { storesService, type OwnedStore } from "@/services/stores.service";
import { canAccessStoreSetup } from "@/lib/store-navigation";
import { useReducedMotion } from "@/lib/motion/useReducedMotion";
import { useCart } from "@/contexts/CartContext";
import { SellerOfferUpgradeDialog } from "./SellerOfferUpgradeDialog";
import SiteSearchDialog from "./SiteSearchDialog";

const LINKS = [
  { href: "/", label: "Accueil" },
  { href: "/lunettes", label: "Collection" },
  { href: "/opticiens", label: "Boutiques" },
  { href: "/conseiller", label: "Conseil IA" },
];

const SHOP_LINKS = [
  { href: "/client/favorites", label: "Mes favoris", Icon: Heart },
];

type StorefrontLookup = {
  userId: string;
  requestedStoreId: string;
  attempt: number;
  href?: string;
  error?: string;
};

const noopSubscribe = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydrationSnapshot = () => false;

function isApprovedVendor(accountType: AccountType | null | undefined) {
  return accountType === "VENDEUR";
}

function isVendorApplicationAccount(accountType: AccountType | null | undefined) {
  return accountType === "VENDEUR_PENDING" || accountType === "VENDEUR_REJECTED";
}

export default function Header() {
  const reduced = useReducedMotion();
  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    getHydratedSnapshot,
    getServerHydrationSnapshot,
  );
  const router = useRouter();
  const pathname = usePathname();
  const { user, status, signIn, updateSellerOfferSnapshot } = useAppAuth();
  const { logout, storeId, setStoreId } = usePortalAuth();
  const { itemCount } = useCart();
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [storefrontLookup, setStorefrontLookup] = useState<StorefrontLookup | null>(null);
  const [storefrontAttempt, setStorefrontAttempt] = useState(0);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [upgradeDialogOpen, setUpgradeDialogOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [membershipStores, setMembershipStores] = useState<EmployeeStore[]>([]);
  const [ownedStores, setOwnedStores] = useState<OwnedStore[]>([]);
  const [ownedStoresLoaded, setOwnedStoresLoaded] = useState(false);
  const [membershipLoading, setMembershipLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const userId = user?.id;
  const accountType = user?.accountType;
  const isVendorApplication = isVendorApplicationAccount(accountType);
  const activeMembership =
    membershipStores.find((membership) => membership.storeId === storeId) ??
    (accountType === "VENDEUR"
      ? membershipStores.find(
          (membership) => membership.role === "PROPRIETAIRE",
        )
      : membershipStores[0]);
  const selectedOwnedStore =
    ownedStores.find((store) => store.storeId === storeId) ??
    (!storeId
      ? ownedStores.find(
      (store) => store.status === "ACTIVE" && store.deletedAt === null,
        ) ?? ownedStores[0] ?? null
      : null);
  const isStoreOwner =
    activeMembership?.role === "PROPRIETAIRE" || selectedOwnedStore !== null;
  const selectedStoreIsClosed =
    selectedOwnedStore !== null &&
    (selectedOwnedStore.status === "FERME" ||
      selectedOwnedStore.deletedAt !== null);
  const hasEspacePro = activeMembership?.features.stock_management === true;
  const canManageOffers =
    isApprovedVendor(accountType) &&
    activeMembership?.role === "PROPRIETAIRE";

  // Le header se masque en descendant, réapparaît en remontant.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setHidden(y > last && y > 160);
      last = y;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Menu mobile : verrouille le scroll et se ferme avec Échap.
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const previous = html.style.overflow;
    html.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      const clickedInside = Object.values(userMenuRefs.current).some((element) =>
        element?.contains(target),
      );
      if (!clickedInside) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setUserMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    if (
      !userId ||
      (accountType !== "VENDEUR" && accountType !== "COLLABORATEUR")
    ) {
      setMembershipStores([]);
      setOwnedStores([]);
      setOwnedStoresLoaded(false);
      setMembershipLoading(false);
      return;
    }
    let active = true;
    setMembershipLoading(true);
    Promise.all([
      employeeService.me(),
      isApprovedVendor(accountType)
        ? storesService.owned()
        : Promise.resolve({ stores: [] as OwnedStore[] }),
    ])
      .then(([{ stores }, { stores: owned }]) => {
        if (!active) return;
        const memberships = Array.isArray(stores) ? stores : [];
        const ownerStores = Array.isArray(owned) ? owned : [];
        setMembershipStores(memberships);
        setOwnedStores(ownerStores);
        setOwnedStoresLoaded(true);
        const activeStore =
          memberships.find((candidate) => candidate.storeId === storeId) ??
          (accountType === "VENDEUR"
            ? memberships.find(
                (candidate) => candidate.role === "PROPRIETAIRE",
              )
            : memberships[0]);
        if (!memberships.some((candidate) => candidate.storeId === storeId)) {
          setStoreId(activeStore?.storeId ?? "");
        }
        if (!activeStore) {
          if (isApprovedVendor(accountType) && ownerStores.length === 0) {
            setStorefrontLookup({
              userId,
              requestedStoreId: storeId,
              attempt: storefrontAttempt,
              error: "Aucune boutique n’est associée à ce compte.",
            });
          }
          return;
        }
        if (isApprovedVendor(accountType) && !storeId) {
          setStorefrontLookup({
            userId,
            requestedStoreId: activeStore.storeId,
            attempt: storefrontAttempt,
            href: getStoreHref({
              id: activeStore.storeId,
              slug: activeStore.store.slug,
            }),
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMembershipStores([]);
        setOwnedStores([]);
        setOwnedStoresLoaded(false);
        setStorefrontLookup({
          userId,
          requestedStoreId: storeId,
          attempt: storefrontAttempt,
          error: error instanceof Error
            ? error.message
            : "Impossible de charger la boutique publique.",
        });
      })
      .finally(() => {
        if (active) setMembershipLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accountType, setStoreId, storeId, storefrontAttempt, userId]);

  useEffect(() => {
    if (!canManageOffers) setUpgradeDialogOpen(false);
  }, [canManageOffers]);

  const duration = reduced ? 0 : 0.6;
  const openAuth = (mode: "login" | "signup") => {
    setAuthMode(mode);
    setAuthOpen(true);
    setOpen(false);
  };
  const openSearch = () => {
    setOpen(false);
    setSearchOpen(true);
  };
  const handleAuthSuccess = (authenticatedUser: AuthUser, accountType: AccountType) => {
    signIn(authenticatedUser, accountType);
    setAuthOpen(false);
    if (authenticatedUser.doit_changer_mot_de_passe) {
      router.replace("/change-password");
      return;
    }
    router.push(
      authenticatedUser.role === "SUPER_ADMIN"
        ? "/admin"
        : isVendorApplicationAccount(accountType)
          ? "/vendeur/en-attente"
          : accountType === "COLLABORATEUR"
            ? "/employee/dashboard"
          : isApprovedVendor(accountType)
            ? "/profile"
            : "/client/dashboard",
    );
  };
  const handleLogout = async () => {
    setLogoutError("");
    if (!(await logout())) {
      setLogoutError("La déconnexion n’a pas abouti. Veuillez réessayer.");
      return;
    }
    setOpen(false);
    setUserMenuOpen(false);
    router.replace("/");
  };

  const accountMenuItems = user?.accountType === "COLLABORATEUR"
    ? [
        {
          href: "/employee/dashboard",
          label: "Espace collaborateur",
          Icon: Store,
        },
      ]
    : [
    { href: "/mes-signalements", label: "Mes signalements", Icon: Flag },
    ...(user?.role === "ADMIN" || user?.role === "SUPER_ADMIN"
      ? [
          { href: "/admin", label: "Administration", Icon: ShieldCheck },
          { href: "/profile", label: "Mon profil et mes commandes", Icon: UserRound },
        ]
      : isApprovedVendor(user?.accountType)
        ? [
            { href: "/profile", label: "Mon profil et mes commandes", Icon: UserRound },
            { href: "/client/favorites", label: "Mes favoris", Icon: Heart },
          ]
        : isVendorApplicationAccount(user?.accountType)
          ? [
              {
                href: "/vendeur/en-attente",
                label:
                  user?.accountType === "VENDEUR_REJECTED"
                    ? "Ma demande vendeur"
                    : "Suivi de ma demande",
                Icon: Store,
              },
              { href: "/profile", label: "Mon profil et mes commandes", Icon: UserRound },
              { href: "/account/settings", label: "Profil et paramètres", Icon: Settings },
            ]
        : [
            { href: "/profile", label: "Mon profil et mes commandes", Icon: UserRound },
            { href: "/client/favorites", label: "Mes favoris", Icon: Heart },
            { href: "/account/settings", label: "Profil et paramètres", Icon: Settings },
          ]),
  ];
  const currentStorefrontLookup =
    storefrontLookup !== null &&
    storefrontLookup.userId === userId &&
    storefrontLookup.requestedStoreId === storeId &&
    storefrontLookup.attempt === storefrontAttempt
      ? storefrontLookup
      : null;
  const storefrontHref = activeMembership
    ? getStoreHref({
        id: activeMembership.storeId,
        slug: activeMembership.store.slug,
      })
    : currentStorefrontLookup?.href;

  const renderProfileMenu = (menuVariant: string) => {
    if (!user) return null;
    const menuId = `account-menu-${menuVariant}`;
    const accountTypeLabel =
      user.role === "ADMIN" || user.role === "SUPER_ADMIN"
        ? "Administration"
        : user.accountType === "VENDEUR"
          ? "Compte vendeur"
          : user.accountType === "COLLABORATEUR"
            ? `Collaborateur · ${activeMembership?.store.nom ?? "Lunetty"}`
          : user.accountType === "VENDEUR_PENDING"
            ? "Demande vendeur en attente"
            : user.accountType === "VENDEUR_REJECTED"
              ? "Demande vendeur refusée"
              : "Compte client";

    return (
      <div
        className="relative"
        ref={(element) => {
          userMenuRefs.current[menuVariant] = element;
        }}
      >
        <button
          type="button"
          onClick={() => setUserMenuOpen((value) => !value)}
          aria-label="Ouvrir le menu du compte"
          aria-expanded={userMenuOpen}
          aria-controls={menuId}
          title={`Compte de ${user.name}`}
          className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-foreground/30 bg-[#f7f3eb] text-sm font-semibold text-[#8b6a36] transition-colors hover:border-[#8b6a36] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {user.url_image_profil ? (
            <Image
              src={user.url_image_profil}
              alt=""
              width={44}
              height={44}
              unoptimized
              className="h-full w-full object-cover"
            />
          ) : (
            user.prenom.trim().charAt(0).toUpperCase() || "?"
          )}
        </button>
        <nav
          id={menuId}
          aria-label="Menu du compte"
          hidden={!userMenuOpen}
          className="absolute right-0 top-full z-[60] mt-2 w-72 border border-black/10 bg-white p-2 text-[#241f19] shadow-xl"
        >
          <div className="border-b border-black/10 px-3 py-3">
            <p className="truncate text-sm font-semibold">{user.name || "Mon compte"}</p>
            <p className="truncate text-xs text-foreground/60">{user.email}</p>
            <p className="mt-1 text-[10px] font-semibold tracking-[0.12em] text-[#8b6a36] uppercase">
              {accountTypeLabel}
            </p>
          </div>
          <div className="py-1">
            {isApprovedVendor(user.accountType) && isStoreOwner ? (
              selectedStoreIsClosed ? (
                <Link
                  href="/optician/dashboard"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setOpen(false);
                  }}
                  className="flex min-h-11 items-center gap-3 px-3 text-sm transition-colors hover:bg-[#f7f3eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Store aria-hidden="true" className="h-4 w-4 text-[#8b6a36]" />
                  Réactiver ma boutique
                </Link>
              ) : storefrontHref ? (
                <>
                  <Link
                    href={storefrontHref}
                    onClick={() => {
                      setUserMenuOpen(false);
                      setOpen(false);
                    }}
                    className="flex min-h-11 items-center gap-3 px-3 text-sm transition-colors hover:bg-[#f7f3eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <Store aria-hidden="true" className="h-4 w-4 text-[#8b6a36]" />
                    Ma boutique
                  </Link>
                  <Link
                    href={`${storefrontHref}/ajouter-produit`}
                    onClick={() => {
                      setUserMenuOpen(false);
                      setOpen(false);
                    }}
                    className="flex min-h-11 items-center gap-3 px-3 text-sm transition-colors hover:bg-[#f7f3eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <Plus aria-hidden="true" className="h-4 w-4 text-[#8b6a36]" />
                    Ajouter un produit
                  </Link>
                </>
              ) : currentStorefrontLookup?.error ? (
                <div className="px-3 py-2 text-sm" role="alert">
                  <p>{currentStorefrontLookup.error}</p>
                  <button
                    type="button"
                    onClick={() => setStorefrontAttempt((attempt) => attempt + 1)}
                    className="mt-1 font-semibold text-[#8b6a36] underline underline-offset-2"
                  >
                    Réessayer
                  </button>
                </div>
              ) : (
                <p className="px-3 py-3 text-sm text-foreground/60" role="status">
                  Chargement de votre boutique…
                </p>
              )
            ) : null}
            {accountMenuItems.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  setUserMenuOpen(false);
                  setOpen(false);
                }}
                className="flex min-h-11 items-center gap-3 px-3 text-sm transition-colors hover:bg-[#f7f3eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Icon aria-hidden="true" className="h-4 w-4 text-[#8b6a36]" />
                {label}
              </Link>
            ))}
          </div>
          {logoutError && <p className="px-3 py-2 text-sm text-red-700" role="alert">{logoutError}</p>}
          <div className="border-t border-black/10 pt-1">
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm text-red-700 transition-colors hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700"
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
              Se déconnecter
            </button>
          </div>
        </nav>
      </div>
    );
  };

  const renderAccountActions = (menuVariant: string) => (
    <div className="flex flex-col items-stretch gap-3 border-t border-line pt-5 lg:flex-row lg:items-center lg:gap-3 lg:border-0 lg:pt-0">
      {!isHydrated ? (
        <span aria-hidden="true" className="h-9 w-40" />
      ) : status === "authenticated" && user ? (
        <>
          <span className="text-base font-semibold tracking-normal normal-case">
            Bonjour, {user.prenom}
          </span>
          {user.role === "SUPER_ADMIN" ? (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
            >
              Espace super-admin
            </Link>
          ) : isVendorApplication ? (
            <Link
              href="/vendeur/en-attente"
              onClick={() => setOpen(false)}
              className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
            >
              {user.accountType === "VENDEUR_REJECTED"
                ? "Voir ma demande"
                : "Demande en attente"}
            </Link>
          ) : isApprovedVendor(user.accountType) ? (
            membershipLoading ? (
              <span className="h-10 w-40" aria-hidden="true" />
            ) : isStoreOwner && selectedStoreIsClosed ? (
              <Link
                href="/optician/dashboard"
                onClick={() => setOpen(false)}
                className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
              >
                Réactiver ma boutique
              </Link>
            ) : isStoreOwner && hasEspacePro ? (
              <Link
                href="/optician/dashboard"
                onClick={() => setOpen(false)}
                className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
              >
                Espace vendeur
              </Link>
            ) : isStoreOwner ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setUserMenuOpen(false);
                  if (canManageOffers) setUpgradeDialogOpen(true);
                }}
                className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
              >
                Espace vendeur
              </button>
            ) : ownedStoresLoaded &&
              canAccessStoreSetup(user.accountType, ownedStores) ? (
              <Link
                href="/optician/setup"
                onClick={() => setOpen(false)}
                className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
              >
                Créer une boutique
              </Link>
            ) : null
          ) : user.accountType === "COLLABORATEUR" ? (
            <Link
              href="/employee/dashboard"
              onClick={() => setOpen(false)}
              className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
            >
              Espace collaborateur
            </Link>
          ) : (
            <Link
              href="/client/dashboard"
              onClick={() => setOpen(false)}
              className="border border-foreground/35 px-4 py-2 text-base font-semibold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background"
            >
              Espace client
            </Link>
          )}
          {menuVariant === "desktop" && renderProfileMenu(menuVariant)}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => openAuth("login")}
            className="border border-foreground/35 px-4 py-2 text-base font-bold tracking-[0.08em] uppercase transition-colors hover:bg-foreground hover:text-background lg:text-center"
          >
            Se connecter
          </button>
        </>
      )}
    </div>
  );

  const renderCartLink = (mobile = false) => (
    <Link
      href="/panier"
      aria-label={`Panier : ${itemCount} produit${itemCount === 1 ? "" : "s"}`}
      title="Mon panier"
      onClick={() => setOpen(false)}
      className={`relative inline-flex items-center gap-3 text-foreground transition-opacity hover:opacity-65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        mobile ? "min-h-11" : "h-10 w-10 justify-center"
      }`}
    >
      <span className="relative inline-flex">
        <ShoppingBag aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
        <span className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#8b6a36] px-1 text-[10px] font-bold leading-none text-white">
          {itemCount}
        </span>
      </span>
      {mobile && <span className="text-sm font-semibold">Mon panier ({itemCount})</span>}
    </Link>
  );

  if (
    pathname === "/change-password" ||
    pathname.startsWith("/optician") ||
    pathname.startsWith("/employee")
  ) {
    return null;
  }

  return (
    <>
      <a href="#contenu" className="skip-link">
        Aller au contenu
      </a>

      <motion.header
        animate={{ y: hidden && !open ? "-100%" : "0%" }}
        transition={{ duration: reduced ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="site-header fixed inset-x-0 top-0 z-50 border-b border-black/10 bg-white text-[#241f19] shadow-sm transition-colors duration-500"
      >
        <div className="mx-auto flex h-20 max-w-[1600px] items-center justify-between gap-5 px-6 md:px-12">
          <Logo onClick={() => setOpen(false)} />

          <nav aria-label="Navigation principale" className="hidden lg:block">
            <ul className="flex items-center gap-4 text-base font-semibold tracking-[-0.2px] normal-case xl:gap-6 xl:text-lg">
              {LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={pathname === "/" && l.href === "/" ? "page" : undefined}
                    className={`group relative py-2 font-semibold ${
                      pathname === "/" && l.href === "/" ? "is-active" : ""
                    }`}
                  >
                    {l.label}
                    <span
                      className={`absolute inset-x-0 bottom-0 h-px origin-left transition-transform duration-500 ease-lux ${
                        pathname === "/" && l.href === "/"
                          ? "scale-x-100 bg-[#b08d57]"
                          : "scale-x-0 bg-accent group-hover:scale-x-100"
                      }`}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="hidden items-center gap-3 lg:flex xl:gap-5">
            <nav aria-label="Actions boutique" className="flex items-center gap-3">
              <button
                type="button"
                onClick={openSearch}
                aria-label="Rechercher un produit ou une boutique"
                title="Rechercher un produit ou une boutique"
                className="grid h-10 w-10 place-items-center text-foreground transition-opacity hover:opacity-65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
              </button>
              {SHOP_LINKS.map(({ href, label, Icon }) => (
                <Link
                  key={href}
                  href={href}
                  aria-label={label}
                  title={label}
                  className="grid h-10 w-10 place-items-center text-foreground transition-opacity hover:opacity-65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
                </Link>
              ))}
              {renderCartLink()}
            </nav>
            <div>{renderAccountActions("desktop")}</div>
          </div>

          <div className="relative z-50 flex items-center gap-2 lg:hidden">
            {status === "authenticated" && user && renderProfileMenu("mobile")}
            <button
              type="button"
              className="relative z-50 flex h-11 w-11 flex-col items-center justify-center gap-[7px]"
              aria-expanded={open}
              aria-controls="menu-mobile"
              aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
              onClick={() => setOpen((v) => !v)}
            >
              <span
                className={`h-px w-7 bg-foreground transition-transform duration-500 ease-lux ${
                  open ? "translate-y-[4px] rotate-45" : ""
                }`}
              />
              <span
                className={`h-px w-7 bg-foreground transition-transform duration-500 ease-lux ${
                  open ? "-translate-y-[4px] -rotate-45" : ""
                }`}
              />
            </button>
          </div>
        </div>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.div
            id="menu-mobile"
            key="menu"
            initial={{ clipPath: "inset(0 0 100% 0)" }}
            animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={{ clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration, ease: [0.76, 0, 0.24, 1] }}
            className="site-header-menu fixed inset-0 z-40 flex flex-col justify-center overflow-y-auto bg-background px-8 py-24 lg:hidden"
          >
            <div className="flex flex-col gap-8">
              <ul className="flex flex-col gap-6">
                {LINKS.map((l, i) => (
                  <motion.li
                    key={l.href}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      delay: reduced ? 0 : 0.25 + i * 0.08,
                      duration: reduced ? 0 : 0.7,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    <Link
                      href={l.href}
                      onClick={() => setOpen(false)}
                      aria-current={pathname === "/" && l.href === "/" ? "page" : undefined}
                      className={`font-sans text-5xl font-light ${
                        pathname === "/" && l.href === "/"
                          ? "is-active underline decoration-[#b08d57] decoration-1 underline-offset-8"
                          : ""
                      }`}
                    >
                      {l.label}
                    </Link>
                  </motion.li>
                ))}
              </ul>
              <nav aria-label="Actions boutique" className="flex flex-col gap-5">
                <button
                  type="button"
                  onClick={openSearch}
                  className="inline-flex min-h-11 items-center gap-3 text-left text-sm font-semibold text-foreground"
                >
                  <Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
                  Rechercher un produit ou une boutique
                </button>
                {SHOP_LINKS.map(({ href, label, Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    aria-label={label}
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-3 text-sm font-semibold text-foreground"
                  >
                    <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.6} />
                    {label}
                  </Link>
                ))}
                {renderCartLink(true)}
              </nav>
              {renderAccountActions("mobile")}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AuthModal
        key={authOpen ? `open-${authMode}` : "closed"}
        open={authOpen}
        initialMode={authMode}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleAuthSuccess}
      />
      {searchOpen && <SiteSearchDialog onClose={() => setSearchOpen(false)} />}
      {upgradeDialogOpen && canManageOffers && (
        <SellerOfferUpgradeDialog
          onClose={() => setUpgradeDialogOpen(false)}
          onSelected={(snapshot) => {
            updateSellerOfferSnapshot(snapshot);
            setUpgradeDialogOpen(false);
            if (snapshot.features.stock_management) {
              router.push("/optician/dashboard");
            }
          }}
        />
      )}
    </>
  );
}
