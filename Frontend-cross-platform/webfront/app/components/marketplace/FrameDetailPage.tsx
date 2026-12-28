"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Flag, MapPin, Share2, ShieldCheck, ShoppingCart, X } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { findFrame, findStore, formatPrice, getStoreHref } from "../../lib/marketplace";
import { FrameCard } from "./MarketplaceUI";
import { useMarketplaceData } from "./useMarketplaceData";
import { claimViewerCanvas, releaseViewerCanvas, useViewerCanvas } from "./viewerCanvas";
import { useReducedMotion } from "../../../lib/motion/useReducedMotion";
import FavoriteButton from "../Favorites/FavoriteButton";
import { useAuth } from "@/lib/auth-context";
import { useCart } from "@/contexts/CartContext";
import { featuresService, type ProductReportType } from "@/services/features.service";
import type { CatalogProduct } from "@/services/products.service";

const LazyGlassesViewer3D = dynamic(() => import("./GlassesViewer3D"), { ssr: false });

function parseReportType(value: string): ProductReportType | "" {
  switch (value) {
    case "INAPPROPRIATE_CONTENT":
    case "INCORRECT_INFORMATION":
    case "COUNTERFEIT":
    case "SPAM":
    case "OTHER":
      return value;
    default:
      return "";
  }
}

export default function FrameDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const reducedMotion = useReducedMotion();
  const { frames, stores, loading, error } = useMarketplaceData();
  const { status: authStatus } = useAuth();
  const { addItem } = useCart();
  const frame = findFrame(frames, id);
  const productImages = frame?.media?.filter((item) => item.mimeType.startsWith("image/")) ?? [];
  const productVideo = frame?.media?.find((item) => item.mimeType.startsWith("video/"));
  const viewerOwner = `detail:${frame?.id ?? id}`;
  const ownsViewer = useViewerCanvas(viewerOwner);
  const [readyViewer, setReadyViewer] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportType, setReportType] = useState<ProductReportType | "">("");
  const [reportDetails, setReportDetails] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportStatus, setReportStatus] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const store = frame
    ? findStore(stores, frame.storeId)
    : undefined;

  useEffect(() => {
    if (!frame?.modelUrl) return;
    claimViewerCanvas(viewerOwner);
    return () => releaseViewerCanvas(viewerOwner);
  }, [frame?.id, frame?.modelUrl, viewerOwner]);

  useEffect(() => {
    if (!frame) return;
    try {
      const current: unknown = JSON.parse(localStorage.getItem("lunetty:viewed-frames") ?? "[]");
      const history = Array.isArray(current)
        ? current.filter((value): value is string => typeof value === "string")
        : [];
      localStorage.setItem(
        "lunetty:viewed-frames",
        JSON.stringify([frame.id, ...history.filter((value) => value !== frame.id)].slice(0, 20)),
      );
      window.dispatchEvent(new Event("lunetty:viewed-frames-changed"));
    } catch {
      localStorage.setItem("lunetty:viewed-frames", JSON.stringify([frame.id]));
    }
  }, [frame]);

  useEffect(() => {
    if (!reportOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReportOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [reportOpen]);

  const handleViewerReady = useCallback(() => setReadyViewer(viewerOwner), [viewerOwner]);
  const handleAddToCart = () => {
    if (!frame) return;
    if (frame.available === false) {
      setActionStatus("Ce produit est en rupture de stock.");
      return;
    }
    try {
      if (!addItem(frame)) return;
      setActionStatus(`${frame.name} a été ajouté au panier.`);
    } catch (addError) {
      setActionStatus(
        addError instanceof Error
          ? addError.message
          : "Impossible d’ajouter ce produit au panier.",
      );
    }
  };
  const handleBuyNow = () => {
    if (!frame) return;
    if (frame.available === false) {
      setActionStatus("Ce produit est en rupture de stock.");
      return;
    }
    try {
      if (!addItem(frame)) return;
      router.push("/panier");
    } catch (buyError) {
      setActionStatus(
        buyError instanceof Error
          ? buyError.message
          : "Impossible de préparer cet achat.",
      );
    }
  };
  const handleShare = async () => {
    if (!frame) return;
    const shareUrl = new URL(window.location.href).toString();
    if (navigator.share) {
      try {
        await navigator.share({
          title: frame.name,
          text: `Découvrez ${frame.name} sur Lunetty`,
          url: shareUrl,
        });
        setActionStatus("Lien partagé.");
        return;
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === "AbortError") return;
        if (!navigator.clipboard?.writeText) {
          setActionStatus(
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
      setActionStatus("Lien copié. Vous pouvez le partager.");
    } catch (shareError) {
      setActionStatus(
        shareError instanceof Error
          ? shareError.message
          : "Impossible de partager ce lien.",
      );
    }
  };
  const handleReportSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!frame || !reportType || reportSubmitting) return;
    setReportSubmitting(true);
    setReportError(null);
    setReportStatus(null);
    try {
      await featuresService.reportProduct(frame.productId, {
        target:
          frame.reportTarget ??
          (frame.storefrontProduct ? "STOREFRONT" : "STOCK"),
        type: reportType,
        details: reportType === "OTHER" ? reportDetails.trim() : undefined,
      });
      setReportStatus("Merci. Votre signalement a été envoyé à l’équipe de modération.");
    } catch (submitError) {
      setReportError(
        submitError instanceof Error
          ? submitError.message
          : "Impossible d’envoyer le signalement. Réessayez.",
      );
    } finally {
      setReportSubmitting(false);
    }
  };
  const similar = frames
    .filter((candidate) => candidate.id !== frame?.id)
    .sort((a, b) =>
      Number(b.shape === frame?.shape || b.brand === frame?.brand) -
      Number(a.shape === frame?.shape || a.brand === frame?.brand),
    )
    .slice(0, 4);

  if (!frame && loading) {
    return <main id="contenu" className="min-h-screen bg-[#f5f0e7] px-5 pb-20 pt-32 text-center text-stone-700 dark:bg-[#181613] dark:text-[#f5f0e7]" role="status">Chargement de la monture…</main>;
  }
  if (!frame) {
    return (
      <main id="contenu" className="min-h-screen bg-[#f5f0e7] px-5 pb-20 pt-32 text-stone-900 dark:bg-[#181613] dark:text-[#f5f0e7]">
        <div className="mx-auto max-w-3xl py-20 text-center">
          <h1 className="font-sans text-4xl">Monture introuvable</h1>
          <p className="mt-4 text-sm text-stone-600 dark:text-stone-300">{error ?? "Cette monture n’est plus disponible ou son adresse a changé."}</p>
          <Link className="mt-8 inline-flex border border-stone-400 px-5 py-3 text-sm font-semibold hover:bg-[#eee7dc] dark:border-stone-600 dark:hover:bg-stone-800" href="/lunettes">Retour au catalogue</Link>
        </div>
      </main>
    );
  }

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
    <main id="contenu" className="min-h-screen bg-[#f5f0e7] px-5 pb-20 pt-32 text-stone-900 dark:bg-[#181613] dark:text-[#f5f0e7] sm:px-8 lg:px-12">
      <div className="mx-auto max-w-[1400px]">
        <nav aria-label="Fil d’Ariane" className="mb-8 text-sm text-stone-600 dark:text-stone-300">
          <Link href="/lunettes" className="underline-offset-4 hover:underline">Lunettes</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <span>{frame.name}</span>
        </nav>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:gap-16">
          <div>
            <div className="relative min-h-[420px] overflow-hidden rounded-2xl bg-[#e8e0d3] sm:aspect-[5/4] dark:bg-[#211e19]">
              <div className={`absolute ${frame.storefrontProduct ? "inset-0" : "inset-y-[10%] inset-x-[12%]"}`}>
                <Image
                  src={frame.image || "/images/frame-placeholder.svg"}
                  alt={frame.imageAlt}
                  fill
                  unoptimized
                  priority
                  sizes="(max-width: 1024px) 100vw, 58vw"
                  className={`${frame.storefrontProduct ? "object-cover" : "object-contain drop-shadow-[0_22px_18px_rgba(0,0,0,0.35)]"} transition-opacity duration-500 ${readyViewer === viewerOwner && ownsViewer ? "opacity-0" : "opacity-100"}`}
                />
              </div>
              {frame.modelUrl && ownsViewer && (
                <LazyGlassesViewer3D
                  url={frame.modelUrl}
                  autoRotate={!reducedMotion}
                  onReady={handleViewerReady}
                />
              )}
              <FavoriteButton
                productId={frame.productId}
                product={favoriteProduct}
                dark
                localOnly={frame.storefrontProduct}
              />
            </div>
            {productImages.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {productImages.slice(1).map((image) => (
                  <div key={image.id} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#e8e0d3] dark:bg-[#211e19]">
                    <Image src={image.url} alt={frame.imageAlt} fill unoptimized className="object-cover" />
                  </div>
                ))}
              </div>
            )}
            {productVideo && (
              <video className="mt-4 w-full rounded-2xl" controls preload="metadata" src={productVideo.url} />
            )}
          </div>
          <div className="flex flex-col justify-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">{frame.brand}</p>
            <h1 className="mt-3 font-sans text-5xl sm:text-6xl">{frame.name}</h1>
            {typeof frame.rating === "number" && <p className="mt-4 text-sm text-stone-600 dark:text-stone-300">★ {frame.rating.toFixed(1)} · Sélection partenaire</p>}
            <p className="mt-6 text-2xl font-semibold">{formatPrice(frame.price, frame.currency)}</p>
            <p className={`mt-2 text-sm font-semibold ${frame.available === false ? "text-red-600 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>
              {frame.available === false ? "Rupture" : "Disponible"}
            </p>
            {frame.originalPrice !== undefined && frame.originalPrice > frame.price && (
              <p className="mt-1 text-sm text-stone-500 line-through">
                {formatPrice(frame.originalPrice, frame.currency)}
              </p>
            )}
            <p className="mt-5 max-w-xl text-base leading-7 text-stone-700 dark:text-stone-200">{frame.description}</p>
            <p className={`mt-4 inline-flex w-fit items-center rounded-full px-3 py-1.5 text-sm font-semibold ${
              frame.includesLenses
                ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200"
                : "bg-stone-100 text-stone-700 dark:bg-white/10 dark:text-stone-200"
            }`}>
              {frame.includesLenses
                ? "Verres inclus dans le prix"
                : "Monture seule · verres disponibles en option"}
            </p>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-stone-300 py-5 text-sm dark:border-white/10">
              {frame.storefrontProduct ? (
                <>
                  <div><dt className="text-stone-500 dark:text-stone-400">Catégorie</dt><dd className="mt-1 font-medium">{frame.category}</dd></div>
                  <div><dt className="text-stone-500 dark:text-stone-400">État</dt><dd className="mt-1 font-medium">{frame.condition}</dd></div>
                  {frame.color !== "Coloris à découvrir" && <div><dt className="text-stone-500 dark:text-stone-400">Couleur</dt><dd className="mt-1 font-medium">{frame.color}</dd></div>}
                </>
              ) : (
                <>
                  <div><dt className="text-stone-500 dark:text-stone-400">Forme</dt><dd className="mt-1 font-medium">{frame.shape}</dd></div>
                  <div><dt className="text-stone-500 dark:text-stone-400">Matière</dt><dd className="mt-1 font-medium">{frame.material}</dd></div>
                  <div><dt className="text-stone-500 dark:text-stone-400">Coloris</dt><dd className="mt-1 font-medium">{frame.color}</dd></div>
                  <div><dt className="text-stone-500 dark:text-stone-400">Style</dt><dd className="mt-1 font-medium">{frame.style}</dd></div>
                </>
              )}
            </dl>
            {store && (
              <Link href={getStoreHref(store)} className="mt-8 flex items-center gap-4 border border-stone-300 bg-[#faf8f3] p-4 transition hover:border-accent dark:border-stone-700 dark:bg-[#211e19]">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#eee7dc] text-accent"><MapPin aria-hidden="true" className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-[0.15em] text-stone-500 dark:text-stone-400">Vendu par</p>
                  <p className="mt-1 font-semibold">{store.name}</p>
                  <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">{store.city}</p>
                </div>
                <ShieldCheck aria-hidden="true" className="h-5 w-5 text-accent" />
              </Link>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={frame.available === false}
                onClick={handleAddToCart}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-stone-950 px-5 text-sm font-semibold text-[#f5f0e7] transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#f5f0e7] dark:text-stone-950"
              >
                <ShoppingCart aria-hidden="true" className="h-4 w-4" />
                {frame.available === false ? "Indisponible" : "Ajouter au panier"}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-stone-300 px-5 text-sm font-semibold transition hover:bg-[#eee7dc] dark:border-stone-600 dark:hover:bg-stone-800"
              >
                <Share2 aria-hidden="true" className="h-4 w-4" />
                Partager
              </button>
              <button
                type="button"
                onClick={() => {
                  setReportType("");
                  setReportDetails("");
                  setReportStatus(null);
                  setReportError(null);
                  setReportOpen(true);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-stone-300 px-5 text-sm font-semibold transition hover:bg-[#eee7dc] dark:border-stone-600 dark:hover:bg-stone-800"
              >
                <Flag aria-hidden="true" className="h-4 w-4" />
                Signaler le produit
              </button>
            </div>
            {actionStatus && (
              <p role="status" className="mt-3 text-sm text-stone-600 dark:text-stone-300">
                {actionStatus}
              </p>
            )}
            <button
              type="button"
              onClick={handleBuyNow}
              className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 bg-stone-950 px-6 text-sm font-semibold text-[#f5f0e7] transition hover:bg-accent dark:bg-[#f5f0e7] dark:text-stone-950"
            >
              <ShoppingCart aria-hidden="true" className="h-4 w-4" />
              Acheter le produit
            </button>
          </div>
        </div>
        <section className="mt-24 border-t border-stone-300 pt-14 dark:border-white/10">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">Dans le même esprit</p>
          <h2 className="mb-8 font-sans text-4xl">Montures similaires</h2>
          <div className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((candidate) => <FrameCard key={candidate.id} frame={candidate} />)}
          </div>
        </section>
      </div>
      {reportOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setReportOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-report-title"
            className="w-full max-w-lg rounded-2xl bg-[#faf8f3] p-6 text-stone-900 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                  Aidez-nous à améliorer le catalogue
                </p>
                <h2 id="product-report-title" className="mt-2 font-serif text-3xl">
                  Signaler {frame.name}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fermer le formulaire de signalement"
                onClick={() => setReportOpen(false)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/5"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            {reportStatus ? (
              <div className="mt-6">
                <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-800">
                  {reportStatus}
                </p>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="mt-5 min-h-11 rounded-full bg-stone-950 px-5 text-sm font-semibold text-white"
                >
                  Fermer
                </button>
              </div>
            ) : (
              <form onSubmit={(event) => void handleReportSubmit(event)} className="mt-6 space-y-5">
                <label className="block text-sm font-semibold">
                  Motif du signalement
                  <select
                    value={reportType}
                    onChange={(event) => setReportType(parseReportType(event.target.value))}
                    required
                    className="mt-2 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-sm font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
                  >
                    <option value="">Choisir un motif</option>
                    <option value="INAPPROPRIATE_CONTENT">Contenu inapproprié</option>
                    <option value="INCORRECT_INFORMATION">Informations incorrectes</option>
                    <option value="COUNTERFEIT">Produit potentiellement contrefait</option>
                    <option value="SPAM">Spam ou annonce trompeuse</option>
                    <option value="OTHER">Autre</option>
                  </select>
                </label>
                {reportType === "OTHER" && (
                  <label className="block text-sm font-semibold">
                    Décrivez le motif
                    <textarea
                      value={reportDetails}
                      onChange={(event) => setReportDetails(event.target.value)}
                      required
                      minLength={3}
                      maxLength={1000}
                      rows={4}
                      className="mt-2 w-full resize-y rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
                    />
                  </label>
                )}
                {authStatus !== "authenticated" && (
                  <p className="text-sm text-amber-800" role="status">
                    <Link href="/sign-in" className="font-semibold underline underline-offset-2">
                      Connectez-vous
                    </Link>{" "}
                    pour envoyer un signalement.
                  </p>
                )}
                {reportError && (
                  <p className="text-sm text-red-700" role="alert">{reportError}</p>
                )}
                <button
                  type="submit"
                  disabled={reportSubmitting || authStatus !== "authenticated"}
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-stone-950 px-5 text-sm font-semibold text-white transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {reportSubmitting ? "Envoi…" : "Envoyer le signalement"}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
