"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Eye,
  Glasses,
  Heart,
  Mail,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Plus,
  Share2,
  Wrench,
} from "lucide-react";
import { DEMO_STORES } from "../../data/marketplace-demo";
import { getShopDemoDetails } from "../../data/shops-demo";
import type { Frame, OpticianStore } from "../../lib/marketplace-types";
import {
  findStore,
  getStoreHref,
} from "../../lib/marketplace";
import { useAuth } from "../../../lib/auth-context";
import {
  getFavoriteStorageKey,
  LOCAL_OPTICIAN_FAVORITES_KEY,
} from "../../../lib/favorites";
import { getSignInRedirectUrl } from "../../../lib/auth-navigation";
import { employeeService } from "../../../services/employee.service";
import { isOpenDay, parseSchedule } from "./OpenStatusBadge";
import OpenStatusBadge from "./OpenStatusBadge";
import BookingDrawer from "./BookingDrawer";
import { CatalogueExperience } from "./CataloguePage";
import { useMarketplaceData } from "./useMarketplaceData";
import { FrameCard } from "./MarketplaceUI";
import {
  StorefrontProductDeleteDialog,
  StorefrontProductEditDialog,
} from "./StorefrontProductDialogs";
import { StorefrontShopEditDialog } from "./StorefrontShopEditDialog";
import type { StorefrontProductAction } from "./ProductCard";

const PENDING_BOOKING_KEY = "lunetty.pending-shop-booking";
const WEEK_DAYS = [
  { index: 1, label: "Lundi" },
  { index: 2, label: "Mardi" },
  { index: 3, label: "Mercredi" },
  { index: 4, label: "Jeudi" },
  { index: 5, label: "Vendredi" },
  { index: 6, label: "Samedi" },
  { index: 0, label: "Dimanche" },
];

function routeToMaps(store: { latitude?: number; longitude?: number; address: string; district: string; city: string }) {
  const place = typeof store.latitude === "number" && typeof store.longitude === "number"
    ? `${store.latitude},${store.longitude}`
    : [store.address, store.district, store.city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;
}

function readFavorite(id: string, storageKey: string) {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(value) && value.includes(id);
  } catch {
    return false;
  }
}

function ShopHero({
  store,
  favorite,
  onFavorite,
  onBooking,
  canPublishProducts,
  canUpdateStore,
  onEditStore,
}: {
  store: OpticianStore;
  favorite: boolean;
  onFavorite: () => void;
  onBooking: () => void;
  canPublishProducts: boolean;
  canUpdateStore: boolean;
  onEditStore: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const cover = store.photo || store.cover;
  const handleShare = async () => {
    const shareUrl = new URL(getStoreHref(store), window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({
          title: store.name,
          text: `Découvrez la boutique ${store.name} sur Lunetty`,
          url: shareUrl,
        });
        setShareStatus("Lien partagé.");
        return;
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === "AbortError") return;
        if (!navigator.clipboard?.writeText) {
          setShareStatus(
            shareError instanceof Error
              ? shareError.message
              : "Impossible de partager ce lien.",
          );
          return;
        }
      }
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Le partage n’est pas disponible dans ce navigateur.");
      }
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus("Lien copié. Vous pouvez le partager.");
    } catch (shareError) {
      setShareStatus(
        shareError instanceof Error
          ? shareError.message
          : "Impossible de partager ce lien.",
      );
    }
  };
  return (
    <>
      <header className="relative isolate min-h-[440px] overflow-hidden bg-[#241f18] pt-20 text-white sm:min-h-[500px]">
        {!imageFailed && (
          <Image
            src={cover}
            alt={store.photoAlt || `Vitrine de ${store.name}`}
            fill
            priority
            unoptimized
            sizes="100vw"
            onError={() => setImageFailed(true)}
            className="object-cover"
          />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_72%_22%,rgba(201,164,92,.2),transparent_44%),linear-gradient(90deg,rgba(17,15,12,.85),rgba(17,15,12,.25)),linear-gradient(0deg,rgba(17,15,12,.92),transparent_72%)]" />
        {(canPublishProducts || canUpdateStore) && (
          <div className="absolute right-5 top-24 z-20 flex items-center gap-2 sm:right-8 sm:top-28 lg:right-12">
            {canPublishProducts && (
              <Link
                href={`${getStoreHref(store)}/ajouter-produit`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#d1b16e] px-4 text-sm font-bold text-[#1a1713] shadow-lg transition hover:bg-[#e2c786] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-5"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                Ajouter un produit
              </Link>
            )}
            {canUpdateStore && (
              <button
                type="button"
                onClick={onEditStore}
                aria-label="Modifier ma boutique"
                title="Modifier ma boutique"
                className="grid h-11 w-11 place-items-center rounded-full border border-white/60 bg-white/95 text-lunetty-ink shadow-lg transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Pencil aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <div className="relative mx-auto flex min-h-[440px] max-w-[1600px] flex-col justify-end px-5 pb-12 sm:min-h-[500px] sm:px-8 sm:pb-16 lg:px-12">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-[#e2c47d]">Votre boutique d’optique</p>
          <h1 className="max-w-4xl font-sans text-4xl font-semibold leading-tight sm:text-6xl lg:text-7xl">{store.name}</h1>
          <p className="mt-4 flex items-center gap-2 text-sm text-white/85 sm:text-base">
            <MapPin aria-hidden="true" className="h-4 w-4 text-[#e2c47d]" />
            {[store.district, store.city].filter(Boolean).join(", ")}
            {store.independent && <span className="ml-1 rounded-full border border-white/35 px-3 py-1 text-xs font-semibold">Indépendant</span>}
          </p>
          <div className="mt-5">
            <OpenStatusBadge hours={store.hours} />
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={onBooking} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#d1b16e] px-6 text-sm font-bold text-[#1a1713] transition hover:bg-[#e2c786] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <CalendarDays aria-hidden="true" className="h-4 w-4" /> Réserver un essayage
            </button>
            <a href="#tous-les-produits" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/45 bg-white/10 px-5 text-sm font-semibold backdrop-blur transition hover:bg-white/20">
              Voir les produits
            </a>
            <button type="button" onClick={onFavorite} aria-label={favorite ? "Retirer des boutiques favorites" : "Ajouter aux boutiques favorites"} aria-pressed={favorite} className="grid h-12 w-12 place-items-center rounded-full border border-white/45 bg-white/10 backdrop-blur transition hover:bg-white/20">
              <Heart aria-hidden="true" className={`h-5 w-5 ${favorite ? "fill-current text-[#e6bb76]" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Partager la boutique"
              title="Partager la boutique"
              className="grid h-12 w-12 place-items-center rounded-full border border-white/45 bg-white/10 backdrop-blur transition hover:bg-white/20"
            >
              <Share2 aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
          {shareStatus && <p role="status" className="mt-3 text-sm text-white/85">{shareStatus}</p>}
        </div>
      </header>
      <div className="relative z-10 mx-auto -mt-7 flex max-w-[1600px] items-center gap-4 px-5 sm:px-8 lg:px-12">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-lunetty-cream bg-lunetty-surface shadow-lg sm:h-20 sm:w-20">
          {store.logo && store.logo !== "/images/boutiques.svg"
            ? <Image src={store.logo} alt={`Logo de ${store.name}`} width={80} height={80} unoptimized className="h-full w-full object-cover" />
            : <span aria-hidden="true" className="font-sans text-xl font-bold text-lunetty-gold-dark">{store.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}</span>}
        </div>
        <div className="min-w-0 pt-7">
          <p className="truncate text-sm font-semibold text-lunetty-muted">{store.name}</p>
          <p className="text-sm text-lunetty-muted">
            {store.city}{store.listingCount > 0 ? ` · ${store.listingCount} produit${store.listingCount === 1 ? "" : "s"}` : ""}
          </p>
        </div>
      </div>
    </>
  );
}

function ShopTabs({ activeId }: { activeId: string }) {
  const tabs = [
    ["produits", "Produits"],
    ["apropos", "La boutique"],
    ["services", "Services"],
    ["infos", "Nous trouver"],
  ];
  return (
    <nav aria-label="Sections de la boutique" className="mt-5 border-y border-lunetty-line bg-lunetty-cream px-5 sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-[1600px] gap-2 overflow-x-auto">
        {tabs.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={activeId === id ? "location" : undefined} className={`flex min-h-12 shrink-0 items-center border-b-2 px-3 text-sm font-semibold transition ${activeId === id ? "border-lunetty-gold-dark text-lunetty-ink dark:text-white" : "border-transparent text-lunetty-muted hover:text-lunetty-ink"}`}>
            {label}
          </a>
        ))}
      </div>
    </nav>
  );
}

function ShopServices({ services }: { services: ReturnType<typeof getShopDemoDetails>["services"] }) {
  const icons = { eye: Eye, lens: Glasses, repair: Wrench, progressive: Eye, children: Check };
  if (!services.length) {
    return <p className="rounded-2xl border border-lunetty-line bg-lunetty-surface p-5 text-sm text-lunetty-muted">Les services de cette boutique seront bientôt renseignés.</p>;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {services.map((service) => {
        const Icon = icons[service.icon];
        return (
          <article key={service.id} className="rounded-2xl border border-lunetty-line bg-lunetty-surface p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-lunetty-gold/15 text-lunetty-gold-dark"><Icon aria-hidden="true" className="h-5 w-5" /></span>
            <h3 className="mt-4 text-base font-bold">{service.title}</h3>
            <p className="mt-2 text-sm leading-6 text-lunetty-muted">{service.description}</p>
          </article>
        );
      })}
    </div>
  );
}

function ShopInfo({
  store,
  extras,
  today,
}: {
  store: OpticianStore;
  extras: ReturnType<typeof getShopDemoDetails>;
  today: number | null;
}) {
  const schedule = parseSchedule(store.hours);
  const dayHours = (day: number) => {
    if (!schedule || !isOpenDay(day, schedule)) return "Fermé";
    const format = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    return `${format(schedule.opensAt)} – ${format(schedule.closesAt)}`;
  };
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,.85fr)]">
      <div className="flex flex-col justify-center rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="flex items-start gap-3 text-sm leading-6 text-lunetty-muted">
            <MapPin aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-lunetty-gold-dark" />
            <span>{[store.address, store.district, store.city].filter(Boolean).join(", ")}</span>
          </p>
          <a href={routeToMaps(store)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-lunetty-line px-4 text-sm font-semibold">
            <Navigation aria-hidden="true" className="h-4 w-4" /> Itinéraire
          </a>
        </div>
      </div>
      <aside className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lunetty-gold-dark">Avant votre visite</p>
        <h3 className="mt-2 font-sans text-2xl font-semibold">Horaires et contact</h3>
        {schedule ? (
          <div className="mt-5 space-y-2">
            {WEEK_DAYS.map((day) => {
              const hours = dayHours(day.index);
              return (
                <div key={day.index} className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm ${today === day.index ? "bg-lunetty-gold/15 font-bold" : ""}`}>
                  <span>{day.label}{today === day.index && <span className="sr-only">, aujourd’hui</span>}</span>
                  <span className={hours === "Fermé" ? "text-lunetty-muted" : ""}>{hours}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-5 rounded-xl bg-lunetty-cream px-4 py-3 text-sm leading-6 text-lunetty-muted">
            {store.hours || "Horaires à confirmer directement auprès de la boutique."}
          </p>
        )}
        <div className="mt-5 space-y-3 border-t border-lunetty-line pt-5 text-sm">
          {store.phone && <a href={`tel:${store.phone.replace(/[^\d+]/g, "")}`} className="flex min-h-11 items-center gap-3 font-semibold"><Phone aria-hidden="true" className="h-4 w-4 text-lunetty-gold-dark" />{store.phone}</a>}
          {extras.email && <a href={`mailto:${extras.email}`} className="flex min-h-11 items-center gap-3 font-semibold"><Mail aria-hidden="true" className="h-4 w-4 text-lunetty-gold-dark" />{extras.email}</a>}
        </div>
      </aside>
    </div>
  );
}

function ShopSectionTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return (
    <div className="mb-7 max-w-3xl">
      <p className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-lunetty-gold-dark">{eyebrow}</p>
      <h2 className="font-sans text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      {description && <p className="mt-3 text-sm leading-6 text-lunetty-muted sm:text-base">{description}</p>}
    </div>
  );
}

function readPendingBooking(storeId: string) {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(PENDING_BOOKING_KEY) ?? "null");
    if (!value || typeof value !== "object") return null;
    const pending = value as { storeId?: unknown; frameIds?: unknown; date?: unknown; time?: unknown };
    if (pending.storeId !== storeId || !Array.isArray(pending.frameIds)) return null;
    return {
      frameIds: pending.frameIds.filter((id): id is string => typeof id === "string"),
      date: typeof pending.date === "string" ? pending.date : "",
      time: typeof pending.time === "string" ? pending.time : "",
    };
  } catch (cause) {
    console.error("Impossible de restaurer la réservation en attente.", cause);
    return null;
  }
}

export default function OpticianShowcasePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { frames, stores, isDemo, notice, error, loading, reload } = useMarketplaceData();
  const { status, user } = useAuth();
  const favoritesKey =
    status === "authenticated" && user?.id
      ? getFavoriteStorageKey(LOCAL_OPTICIAN_FAVORITES_KEY, user.id)
      : `${LOCAL_OPTICIAN_FAVORITES_KEY}:inactive`;
  const [bookingOpen, setBookingOpen] = useState(false);
  const [initialBooking, setInitialBooking] = useState<{ frameIds: string[]; date: string; time: string } | null>(null);
  const [activeSection, setActiveSection] = useState("produits");
  const [favoriteState, setFavoriteState] = useState<{
    storageKey: string;
    isFavorite: boolean;
  } | null>(null);
  const favorite =
    favoriteState?.storageKey === favoritesKey &&
    favoriteState.isFavorite;
  const [today, setToday] = useState<number | null>(null);
  const [publishPermission, setPublishPermission] = useState<{
    storeId: string;
    userId: string;
    allowed: boolean;
    canUpdateStore: boolean;
  } | null>(null);
  const [shopEditOpen, setShopEditOpen] = useState(false);
  const [productAction, setProductAction] = useState<{
    frame: Frame;
    action: StorefrontProductAction;
  } | null>(null);
  const newestRef = useRef<HTMLDivElement | null>(null);
  const store = findStore(stores, params.id) ?? findStore(DEMO_STORES, params.id);
  const extras = useMemo(() => store ? getShopDemoDetails(store) : null, [store]);
  const shopFrames = useMemo(
    () => store ? frames.filter((frame) => frame.storeId === store.id) : [],
    [frames, store],
  );
  const opticalFrames = useMemo(
    () => shopFrames.filter((frame) => !frame.storefrontProduct),
    [shopFrames],
  );
  const currentStoreId = store?.id;
  const canPublishProducts = Boolean(
    status === "authenticated" &&
      user?.accountType === "VENDEUR" &&
      !isDemo &&
      user.id &&
      store &&
      publishPermission?.storeId === store.id &&
      publishPermission.userId === user.id &&
      publishPermission.allowed,
  );
  const canUpdateStore = Boolean(
    status === "authenticated" &&
      user?.accountType === "VENDEUR" &&
      !isDemo &&
      user.id &&
      store &&
      publishPermission?.storeId === store.id &&
      publishPermission.userId === user.id &&
      publishPermission.canUpdateStore,
  );
  const newestProducts = useMemo(
    () => [...shopFrames]
      .sort((left, right) => {
        const leftDate = Date.parse(left.publishedAt);
        const rightDate = Date.parse(right.publishedAt);
        return (Number.isFinite(rightDate) ? rightDate : 0) -
          (Number.isFinite(leftDate) ? leftDate : 0);
      })
      .slice(0, 8),
    [shopFrames],
  );

  const closeBooking = useCallback(() => setBookingOpen(false), []);
  const manageStorefrontProduct = useCallback(
    (frame: Frame, action: StorefrontProductAction) =>
      setProductAction({ frame, action }),
    [],
  );
  const openBooking = useCallback(() => {
    setInitialBooking(null);
    setBookingOpen(true);
  }, []);

  useEffect(() => {
    let active = true;
    const storeId = currentStoreId;
    if (
      status !== "authenticated" ||
      user?.accountType !== "VENDEUR" ||
      !storeId ||
      isDemo
    ) {
      return () => {
        active = false;
      };
    }

    employeeService.me().then(({ stores: memberships }) => {
      if (!active) return;
      const membership = memberships.find((item) => item.storeId === storeId);
      setPublishPermission({
        storeId,
        userId: user.id,
        allowed: membership?.permissions.includes("shop.manage_products") ?? false,
        canUpdateStore: membership?.permissions.includes("shop.update") ?? false,
      });
    }).catch((cause: unknown) => {
      console.error("Impossible de vérifier les droits de publication.", cause);
      if (active) {
        setPublishPermission({
          storeId,
          userId: user.id,
          allowed: false,
          canUpdateStore: false,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [currentStoreId, isDemo, status, user?.accountType, user?.id]);

  useEffect(() => {
    if (!store) return;
    const pending = status === "authenticated" ? readPendingBooking(store.id) : null;
    const frame = window.requestAnimationFrame(() => {
      setFavoriteState({
        storageKey: favoritesKey,
        isFavorite: readFavorite(store.id, favoritesKey),
      });
      setToday(new Date().getDay());
      if (pending) {
        setInitialBooking(pending);
        setBookingOpen(true);
        window.sessionStorage.removeItem(PENDING_BOOKING_KEY);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [favoritesKey, store, status]);

  useEffect(() => {
    const sections = ["produits", "apropos", "services", "infos"]
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => Boolean(section));
    const observer = new IntersectionObserver((entries) => {
      const current = entries
        .filter((entry) => entry.isIntersecting)
        .sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];
      if (current) setActiveSection(current.target.id);
    }, { rootMargin: "-25% 0px -65% 0px", threshold: [0, 0.25, 0.6] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [store]);

  const toggleFavorite = () => {
    if (!store) return;
    if (status === "loading") return;
    if (status !== "authenticated" || !user?.id) {
      router.push(
        getSignInRedirectUrl(
          `${window.location.pathname}${window.location.search}`,
        ),
      );
      return;
    }
    try {
      const raw: unknown = JSON.parse(window.localStorage.getItem(favoritesKey) ?? "[]");
      const favorites = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
      const updated = favorite
        ? favorites.filter((id) => id !== store.id)
        : [...new Set([...favorites, store.id])];
      window.localStorage.setItem(favoritesKey, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent("lunetty:optician-favorites-changed"));
      setFavoriteState({ storageKey: favoritesKey, isFavorite: !favorite });
    } catch (cause) {
      console.error("Impossible d’enregistrer le favori de boutique.", cause);
    }
  };

  if (!store || !extras) {
    if (loading) {
      return <main className="min-h-screen bg-lunetty-cream px-5 pt-32"><div role="status" className="mx-auto max-w-5xl animate-pulse space-y-4"><div className="h-72 rounded-3xl bg-lunetty-surface" /><div className="h-8 w-1/2 rounded bg-lunetty-surface" /></div></main>;
    }
    return (
      <main id="contenu" className="grid min-h-screen place-items-center bg-lunetty-cream px-5 pt-24 text-lunetty-ink">
        <div className="mx-auto max-w-3xl py-20 text-center">
          <Glasses aria-hidden="true" className="mx-auto h-12 w-12 text-lunetty-gold-dark" />
          <h1 className="mt-5 font-sans text-4xl font-semibold">Boutique introuvable</h1>
          <p className="mt-4 text-sm text-lunetty-muted">{error ?? "Cette vitrine n’est pas disponible pour le moment."}</p>
          <Link className="mt-7 inline-flex min-h-12 items-center rounded-full bg-lunetty-ink px-5 text-sm font-semibold text-white dark:bg-lunetty-gold dark:text-lunetty-ink" href="/opticiens">Voir les vendeurs</Link>
        </div>
      </main>
    );
  }

  const scrollNewest = (direction: -1 | 1) => {
    newestRef.current?.scrollBy({ left: direction * 360, behavior: "smooth" });
  };

  return (
    <main id="contenu" className="min-h-screen bg-lunetty-cream pb-12 text-lunetty-ink sm:pb-20">
      <ShopHero
        store={store}
        favorite={favorite}
        onFavorite={toggleFavorite}
        onBooking={openBooking}
        canPublishProducts={canPublishProducts}
        canUpdateStore={canUpdateStore}
        onEditStore={() => setShopEditOpen(true)}
      />
      <ShopTabs activeId={activeSection} />
      <section id="produits" className="scroll-mt-20 px-4 py-14 sm:px-8 sm:py-20 lg:px-12">
        <div className="mx-auto max-w-[1600px]">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <ShopSectionTitle eyebrow="À découvrir" title="Les nouveautés" description="Les derniers produits arrivés dans cette boutique." />
            {newestProducts.length > 1 && (
              <div className="mb-7 hidden gap-2 sm:flex">
                <button type="button" aria-label="Produits précédents" onClick={() => scrollNewest(-1)} className="grid h-11 w-11 place-items-center rounded-full border border-lunetty-line bg-lunetty-surface"><ArrowLeft aria-hidden="true" className="h-4 w-4" /></button>
                <button type="button" aria-label="Produits suivants" onClick={() => scrollNewest(1)} className="grid h-11 w-11 place-items-center rounded-full border border-lunetty-line bg-lunetty-surface"><ArrowRight aria-hidden="true" className="h-4 w-4" /></button>
              </div>
            )}
          </div>
          {newestProducts.length ? (
            <div ref={newestRef} className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-5 sm:mx-0 sm:px-0">
              {newestProducts.map((product) => (
                <div key={product.id} className="w-[min(82vw,340px)] shrink-0 snap-start">
                  <FrameCard
                    frame={product}
                    badge="Nouveau"
                    onManageStorefrontProduct={
                      canPublishProducts
                        ? manageStorefrontProduct
                        : undefined
                    }
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-lunetty-line bg-lunetty-surface px-6 py-10 text-center">
              <p className="text-sm text-lunetty-muted">Aucun produit n’est publié dans cette boutique pour le moment.</p>
            </div>
          )}

          <div id="tous-les-produits" className="mt-14 border-t border-lunetty-line pt-10 scroll-mt-24">
            <ShopSectionTitle eyebrow="La sélection de la boutique" title="Tous les produits" description="Recherchez un article ou affinez la sélection pour trouver celui qui vous plaît." />
            <CatalogueExperience
              frames={shopFrames}
              storeId={store.id}
              isDemo={isDemo}
              notice={notice}
              error={error}
              loading={loading}
              reload={reload}
              showIntro={false}
              showDemoNotice={false}
              stickyFilters={false}
              onManageStorefrontProduct={
                canPublishProducts ? manageStorefrontProduct : undefined
              }
            />
          </div>
        </div>
      </section>

      <section id="apropos" className="scroll-mt-20 bg-lunetty-surface px-4 py-14 sm:px-8 sm:py-20 lg:px-12">
        <div className="mx-auto grid max-w-[1600px] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(380px,.9fr)] lg:items-center">
          <div>
            <ShopSectionTitle eyebrow="Notre histoire" title="À propos de la boutique" />
            <p className="max-w-2xl text-base leading-8 text-lunetty-muted">{store.description}</p>
            <div className="mt-7 flex flex-wrap gap-2">
              {extras.values.map((value) => <span key={value} className="rounded-full border border-lunetty-line px-4 py-2 text-sm font-semibold">{value}</span>)}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {extras.gallery.slice(0, 3).map((image, index) => (
              <div key={`${image}-${index}`} className={`relative overflow-hidden rounded-2xl bg-lunetty-cream ${index === 0 ? "col-span-2 aspect-[2/1]" : "aspect-square"}`}>
                <Image src={image} alt={`${store.name} — aperçu ${index + 1}`} fill unoptimized sizes="(max-width: 768px) 90vw, 42vw" className="object-cover transition duration-700 hover:scale-[1.03]" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="services" className="scroll-mt-20 px-4 py-14 sm:px-8 sm:py-20 lg:px-12">
        <div className="mx-auto max-w-[1600px]">
          <ShopSectionTitle eyebrow="Un coup de main, tout simplement" title="Nos services" description="Besoin d’un conseil, d’un réglage ou d’un examen de la vue ? Nous sommes là pour vous accompagner." />
          <ShopServices services={extras.services} />
        </div>
      </section>

      <section id="infos" className="scroll-mt-20 bg-lunetty-surface px-4 py-14 sm:px-8 sm:py-20 lg:px-12">
        <div className="mx-auto max-w-[1600px]">
          <ShopSectionTitle eyebrow="On vous accueille" title="Nous trouver" description="Consultez nos horaires, appelez-nous ou préparez votre itinéraire." />
          <ShopInfo store={store} extras={extras} today={today} />
        </div>
      </section>

      {bookingOpen && (
        <BookingDrawer
          key={`${store.id}-${initialBooking?.date ?? "new"}-${initialBooking?.time ?? ""}`}
          store={store}
          frames={opticalFrames}
          initialFrameIds={initialBooking?.frameIds}
          initialDate={initialBooking?.date}
          initialTime={initialBooking?.time}
          initialStep={initialBooking ? 3 : 1}
          onClose={closeBooking}
        />
      )}
      {productAction?.action === "edit" && (
        <StorefrontProductEditDialog
          frame={productAction.frame}
          onClose={() => setProductAction(null)}
          onSaved={reload}
        />
      )}
      {productAction?.action === "delete" && (
        <StorefrontProductDeleteDialog
          frame={productAction.frame}
          onClose={() => setProductAction(null)}
          onDeleted={reload}
        />
      )}
      {shopEditOpen && canUpdateStore && (
        <StorefrontShopEditDialog
          storeId={store.id}
          onClose={() => setShopEditOpen(false)}
          onSaved={reload}
        />
      )}
    </main>
  );
}
