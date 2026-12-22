"use client";

import { useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Glasses, Search, Store } from "lucide-react";
import { useMarketplaceData } from "@/app/components/marketplace/useMarketplaceData";
import { formatPrice, getFrameHref, getStoreHref } from "@/app/lib/marketplace";
import { findSiteSearchResults } from "@/lib/site-search";

export default function SiteSearchResults({
  query,
  fullPage = false,
  onResultSelect,
}: {
  query: string;
  fullPage?: boolean;
  onResultSelect?: () => void;
}) {
  const { frames, stores, loading, error } = useMarketplaceData();
  const results = useMemo(
    () =>
      findSiteSearchResults(
        frames,
        stores,
        query,
        fullPage ? undefined : 6,
      ),
    [frames, fullPage, query, stores],
  );
  const resultCount = results.frames.length + results.stores.length;
  const hasResults = resultCount > 0;
  const hasBothCategories = results.frames.length > 0 && results.stores.length > 0;
  const sectionsLayout = fullPage
    ? hasBothCategories
      ? "grid gap-6 lg:grid-cols-2"
      : "space-y-8"
    : "space-y-5";
  const sectionStyle = fullPage
    ? "rounded-2xl border border-stone-200 bg-white/90 p-4 shadow-sm sm:p-6"
    : "";
  const listLayout = fullPage && !hasBothCategories
    ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
    : "grid gap-3";
  const displayQuery = query.trim();
  const content = loading ? (
    <p role="status" className="px-4 py-6 text-center text-sm text-stone-600">
      Chargement des produits et boutiques…
    </p>
  ) : error ? (
    <p
      role="alert"
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      {error}
    </p>
  ) : !hasResults ? (
    <p className={`text-center text-sm text-stone-600 ${fullPage ? "rounded-2xl border border-dashed border-stone-300 bg-white/60 px-6 py-12" : "px-4 py-6"}`}>
      {displayQuery
        ? `Aucun produit ni boutique ne correspond à « ${displayQuery} ».`
        : "Saisissez un produit, une marque, une boutique ou une ville pour lancer votre recherche."}
    </p>
  ) : (
    <div className={sectionsLayout}>
      {results.frames.length > 0 && (
        <section className={sectionStyle}>
          <div className={`mb-4 flex items-center justify-between ${fullPage ? "gap-3" : ""}`}>
            <div className="flex items-center gap-3">
              {fullPage && (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f5f0e7] text-[#806334]">
                  <Glasses aria-hidden="true" className="h-5 w-5" />
                </span>
              )}
              <div>
                <h2 className={`${fullPage ? "text-base font-semibold text-stone-900" : "text-xs font-bold uppercase tracking-[0.18em] text-stone-500"}`}>
                  Produits
                </h2>
                {fullPage && (
                  <p className="mt-0.5 text-xs text-stone-500">
                    Montures et articles disponibles
                  </p>
                )}
              </div>
            </div>
            {fullPage && (
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-600">
                {results.frames.length}
              </span>
            )}
          </div>
          <ul className={listLayout}>
            {results.frames.map((frame) => (
              <li key={frame.id}>
                <Link
                  href={getFrameHref(frame)}
                  onClick={onResultSelect}
                  className={`group flex items-center gap-3 rounded-xl border border-stone-200 bg-white transition hover:-translate-y-0.5 hover:border-[#b69a68] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 ${
                    fullPage ? "min-h-28 p-3" : "min-h-16 p-2.5"
                  }`}
                >
                  <span
                    className={`relative shrink-0 overflow-hidden rounded-lg bg-stone-100 ${
                      fullPage ? "h-20 w-20" : "h-12 w-12"
                    }`}
                  >
                    <Image
                      src={frame.image || "/images/frame-placeholder.svg"}
                      alt=""
                      fill
                      unoptimized
                      sizes={fullPage ? "80px" : "48px"}
                      className="object-contain p-1"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {frame.name}
                    </span>
                    <span className="mt-1 block truncate text-xs text-stone-600">
                      {frame.brand} · {frame.storeName}
                    </span>
                  </span>
                  <span className={`shrink-0 ${fullPage ? "rounded-lg bg-[#f5f0e7] px-2.5 py-2 text-xs font-bold text-[#614b28]" : "text-xs font-semibold"}`}>
                    {formatPrice(frame.price, frame.currency)}
                  </span>
                  {fullPage && (
                    <ChevronRight
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-[#806334]"
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {results.stores.length > 0 && (
        <section className={sectionStyle}>
          <div className={`mb-4 flex items-center justify-between ${fullPage ? "gap-3" : ""}`}>
            <div className="flex items-center gap-3">
              {fullPage && (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f5f0e7] text-[#806334]">
                  <Store aria-hidden="true" className="h-5 w-5" />
                </span>
              )}
              <div>
                <h2 className={`${fullPage ? "text-base font-semibold text-stone-900" : "text-xs font-bold uppercase tracking-[0.18em] text-stone-500"}`}>
                  Boutiques
                </h2>
                {fullPage && (
                  <p className="mt-0.5 text-xs text-stone-500">
                    Vendeurs et points de vente
                  </p>
                )}
              </div>
            </div>
            {fullPage && (
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-600">
                {results.stores.length}
              </span>
            )}
          </div>
          <ul className={listLayout}>
            {results.stores.map((store) => (
              <li key={store.id}>
                <Link
                  href={getStoreHref(store)}
                  onClick={onResultSelect}
                  className={`group flex items-center gap-3 rounded-xl border border-stone-200 bg-white transition hover:-translate-y-0.5 hover:border-[#b69a68] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 ${
                    fullPage ? "min-h-28 p-3" : "min-h-16 p-2.5"
                  }`}
                >
                  <span
                    className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-stone-100 ${
                      fullPage ? "h-20 w-20" : "h-12 w-12"
                    }`}
                  >
                    {store.logo && store.logo !== "/images/boutiques.svg" ? (
                      <Image
                        src={store.logo}
                        alt=""
                        width={80}
                        height={80}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Store
                        aria-hidden="true"
                        className="h-5 w-5 text-stone-500"
                      />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">
                      {store.name}
                    </span>
                    <span className="mt-1 block truncate text-xs text-stone-600">
                      {[store.district, store.city].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  {fullPage && (
                    <ChevronRight
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-[#806334]"
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  if (!fullPage) {
    return (
      <div
        className="max-h-[min(60vh,32rem)] overflow-y-auto p-4"
        aria-live="polite"
      >
        {content}
      </div>
    );
  }

  return (
    <section
      className="mx-auto w-full max-w-7xl px-4 py-10 md:px-8 md:py-14"
      aria-labelledby="site-search-results-title"
    >
      <header className="mb-8 flex flex-col gap-5 border-b border-stone-200 pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#806334]">
            <Search aria-hidden="true" className="h-4 w-4" />
            Votre recherche
          </p>
          <h1 id="site-search-results-title" className="mt-3 text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">
            {displayQuery ? (
              <>
                Résultats pour{" "}
                <span className="text-[#806334]">« {displayQuery} »</span>
              </>
            ) : (
              "Explorez le catalogue"
            )}
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Produits et boutiques sélectionnés pour vous.
          </p>
        </div>
        {!loading && !error && (
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 shadow-sm">
            <span className="h-2 w-2 rounded-full bg-[#806334]" />
            {resultCount} résultat{resultCount === 1 ? "" : "s"}
          </span>
        )}
      </header>
      <div aria-live="polite">{content}</div>
    </section>
  );
}
