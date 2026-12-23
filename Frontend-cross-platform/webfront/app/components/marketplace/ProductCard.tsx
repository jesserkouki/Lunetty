"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { MapPin, MoreVertical, Pencil, Trash2 } from "lucide-react";
import type { Frame, FrameColorOption } from "../../lib/marketplace-types";
import { getFrameHref } from "../../lib/marketplace";
import type { CatalogProduct } from "@/services/products.service";
import FavoriteButton from "@/app/components/Favorites/FavoriteButton";
import { useReducedMotion } from "../../../lib/motion/useReducedMotion";
import ColorSwatches from "./ColorSwatches";
import TiltCard from "./TiltCard";
import { claimViewerCanvas, releaseViewerCanvas, useViewerCanvas } from "./viewerCanvas";

const FALLBACK_IMAGE = "/images/frame-placeholder.svg";
const LazyGlassesViewer3D = dynamic(() => import("./GlassesViewer3D"), { ssr: false });

export type StorefrontProductAction = "edit" | "delete";

const COLOR_TONES: Record<string, [string, string, string]> = {
  noir: ["#343230", "#111110", "#c5c2bc"],
  argent: ["#343b3e", "#101315", "#d9e3e7"],
  dore: ["#3d352a", "#151311", "#dfc18d"],
  champagne: ["#3c352b", "#141210", "#ead5a9"],
  ecaille: ["#3c2b21", "#120e0b", "#d5a66d"],
  havane: ["#3b2b21", "#140f0c", "#d29a62"],
  brun: ["#392b23", "#130f0d", "#d4a778"],
  olive: ["#303329", "#12130f", "#c0c5a1"],
  bordeaux: ["#3b252b", "#150e11", "#d6939b"],
  rose: ["#3a2c31", "#130f11", "#e7b6ba"],
};

function cardTone(color: string) {
  const key = color.toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const tone = Object.entries(COLOR_TONES).find(([name]) => key.includes(name))?.[1] ?? ["#34312d", "#11100f", "#c6a674"];
  return {
    background: `radial-gradient(ellipse at 50% 34%, ${tone[2]}30 0%, transparent 48%), linear-gradient(145deg, ${tone[0]}, ${tone[1]})`,
  };
}

function formatCardPrice(price: number) {
  return `${new Intl.NumberFormat("fr-TN", { maximumFractionDigits: 3 }).format(price)} DT`;
}

export default function ProductCard({
  frame,
  badge,
  onManageStorefrontProduct,
  onAddToCart,
}: {
  frame: Frame;
  badge?: string;
  onAddToCart?: (frame: Frame) => void;
  onManageStorefrontProduct?: (
    frame: Frame,
    action: StorefrontProductAction,
  ) => void;
}) {
  const reducedMotion = useReducedMotion();
  const owner = useId();
  const ownsViewer = useViewerCanvas(owner);
  const [selectedColor, setSelectedColor] = useState<FrameColorOption | undefined>(
    () => frame.colorOptions?.find((option) => option.name === frame.color) ?? frame.colorOptions?.[0],
  );
  const [imageSource, setImageSource] = useState(frame.image || FALLBACK_IMAGE);
  const [viewerRequested, setViewerRequested] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [manageMenuOpen, setManageMenuOpen] = useState(false);
  const manageMenuRef = useRef<HTMLDivElement | null>(null);
  const canManageProduct =
    Boolean(frame.storefrontProduct) && Boolean(onManageStorefrontProduct);

  const requestViewer = useCallback(() => {
    if (!frame.modelUrl || reducedMotion) return;
    claimViewerCanvas(owner);
    setViewerRequested(true);
  }, [frame.modelUrl, owner, reducedMotion]);

  const releaseViewer = useCallback(() => {
    releaseViewerCanvas(owner);
    setViewerRequested(false);
    setViewerReady(false);
  }, [owner]);

  useEffect(() => () => releaseViewerCanvas(owner), [owner]);

  useEffect(() => {
    if (!manageMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !manageMenuRef.current?.contains(event.target)
      ) {
        setManageMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setManageMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [manageMenuOpen]);

  const selectColor = (option: FrameColorOption) => {
    setSelectedColor(option);
    setImageSource(option.image || frame.image || FALLBACK_IMAGE);
    setViewerReady(false);
  };
  const handleImageError = () => {
    if (imageSource !== FALLBACK_IMAGE) setImageSource(FALLBACK_IMAGE);
  };
  const imageFilter = selectedColor?.filter;
  const currentColor = selectedColor?.name ?? frame.color;
  const sponsored = frame.sponsored || badge?.toLocaleLowerCase("fr") === "sponsorisé";
  const href = getFrameHref(frame);
  const canvasActive = viewerRequested && ownsViewer && Boolean(frame.modelUrl);
  const favoriteProduct: CatalogProduct = {
    id: frame.productId,
    nom: frame.name,
    slug: frame.slug,
    marque: frame.brand,
    fabricant: null,
    type: frame.category,
    categorie: frame.category,
    imageUrl: frame.image,
    price: String(frame.price),
    currency: frame.currency,
    storeId: frame.storeId,
    storeName: frame.storeName,
    frameShape: frame.shape,
    storefrontProduct: frame.storefrontProduct,
  };

  return (
    <article className="min-w-0 snap-start">
      <TiltCard
        className="h-full"
        onLongHover={requestViewer}
        onLongHoverEnd={releaseViewer}
      >
        <div className="product-card__surface relative flex h-full flex-col overflow-hidden rounded-[1.35rem] border border-white/10 shadow-[0_14px_38px_rgba(12,10,8,0.2)]" style={cardTone(currentColor)}>
          <Link
            href={href}
            aria-label={`Découvrir ${frame.name}, ${formatCardPrice(frame.price)}, vendu par ${frame.storeName}`}
            className="absolute inset-0 z-10 rounded-[1.35rem] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <span className="sr-only">Découvrir {frame.name}</span>
          </Link>

          <div className="pointer-events-none relative aspect-[5/4] overflow-hidden">
            <div aria-hidden="true" className="product-card__halo absolute inset-[14%] rounded-full" />
            <div className={`absolute z-[2] ${frame.storefrontProduct ? "inset-0" : "inset-y-[10%] inset-x-[12%]"}`}>
              <Image
                src={imageSource}
                alt={`${frame.imageAlt} — ${currentColor}`}
                fill
                unoptimized
                sizes="(max-width: 640px) 78vw, (max-width: 1024px) 42vw, 23vw"
                onError={handleImageError}
                style={frame.storefrontProduct ? undefined : { filter: `${imageFilter ? `${imageFilter} ` : ""}drop-shadow(0 22px 18px rgba(0,0,0,.55))` }}
                className={`product-card__image ${frame.storefrontProduct ? "object-cover" : "object-contain"} ${viewerReady ? "opacity-0" : "opacity-100"}`}
              />
            </div>
            {canvasActive && frame.modelUrl && (
              <div className="absolute inset-[8%] z-20">
                <LazyGlassesViewer3D
                  url={frame.modelUrl}
                  autoRotate={!reducedMotion}
                  onReady={() => setViewerReady(true)}
                />
              </div>
            )}
            {sponsored ? (
              <span className="absolute bottom-3 left-3 z-30 rounded-full border border-white/20 bg-black/65 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white backdrop-blur-md">
                Sponsorisé
              </span>
            ) : badge ? (
              <span className="absolute bottom-3 left-3 z-30 rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white backdrop-blur-md">
                {badge}
              </span>
            ) : null}
            {canManageProduct && onManageStorefrontProduct && (
              <div
                ref={manageMenuRef}
                className="pointer-events-auto absolute right-3 top-3 z-50"
              >
                <button
                  type="button"
                  aria-label={`Options du produit ${frame.name}`}
                  aria-haspopup="menu"
                  aria-expanded={manageMenuOpen}
                  onClick={() => setManageMenuOpen((open) => !open)}
                  className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-[#121110]/85 text-white shadow-lg backdrop-blur-md transition hover:bg-[#121110] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <MoreVertical aria-hidden="true" className="h-5 w-5" />
                </button>
                {manageMenuOpen && (
                  <div
                    role="menu"
                    aria-label={`Gérer ${frame.name}`}
                    className="absolute right-0 top-12 w-44 overflow-hidden rounded-xl border border-white/10 bg-[#171514] p-1 text-white shadow-xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setManageMenuOpen(false);
                        onManageStorefrontProduct(frame, "edit");
                      }}
                      className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                      Modifier
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setManageMenuOpen(false);
                        onManageStorefrontProduct(frame, "delete");
                      }}
                      className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-red-300 hover:bg-red-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-400"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                      Supprimer
                    </button>
                  </div>
                )}
              </div>
            )}
            <FavoriteButton
              productId={frame.productId}
              product={favoriteProduct}
              dark
              localOnly={frame.storefrontProduct}
              offsetForAdjacentAction={canManageProduct}
            />
          </div>

          <div className="pointer-events-none relative z-20 flex flex-1 flex-col px-4 pb-4 pt-1.5 sm:px-5 sm:pb-5">
            <p className="truncate text-[10px] font-medium uppercase tracking-[0.2em] text-white/60 sm:text-[11px]">
              {frame.brand}
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <h3 className="truncate font-sans text-[1.45rem] italic leading-tight text-[#f7f0e5] sm:text-2xl">
                {frame.name}
              </h3>
              <span className="flex shrink-0 flex-col items-end text-xs font-medium text-[#ead7b4] sm:text-sm">
                <span>{formatCardPrice(frame.price)}</span>
                {frame.originalPrice !== undefined && frame.originalPrice > frame.price && (
                  <span className="text-[10px] text-white/55 line-through">
                    {formatCardPrice(frame.originalPrice)}
                  </span>
                )}
              </span>
            </div>
            {frame.storefrontProduct && frame.condition && (
              <p className="mt-2 text-[10px] font-semibold text-white/65">{frame.category} · {frame.condition}</p>
            )}
            <p className={`mt-2 text-xs font-semibold ${frame.available === false ? "text-red-300" : "text-emerald-200"}`}>
              {frame.available === false ? "Rupture" : "Disponible"}
            </p>
            <div className="pointer-events-auto">
              <ColorSwatches
                options={frame.colorOptions ?? []}
                selected={currentColor}
                productName={frame.name}
                onSelect={selectColor}
              />
            </div>
            {onAddToCart && (
              <button
                type="button"
                disabled={frame.available === false}
                onClick={() => onAddToCart(frame)}
                className="pointer-events-auto relative z-30 mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#f7f0e5] px-4 text-sm font-semibold text-[#241f19] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {frame.available === false ? "Indisponible" : "Ajouter au panier"}
              </button>
            )}
            <Link
              href={`/opticiens/${encodeURIComponent(frame.storeSlug || frame.storeId)}`}
              title={frame.storeName}
              className="pointer-events-auto relative z-30 mt-auto flex min-w-0 items-center gap-1.5 pt-3 text-xs text-white/70 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{frame.storeName}</span>
            </Link>
          </div>
        </div>
      </TiltCard>
    </article>
  );
}
