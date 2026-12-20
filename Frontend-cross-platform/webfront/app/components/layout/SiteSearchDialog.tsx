"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search, Store, X } from "lucide-react";
import { formatPrice, getFrameHref, getStoreHref } from "@/app/lib/marketplace";
import { useMarketplaceData } from "@/app/components/marketplace/useMarketplaceData";

function normalizeText(value: string) {
  return value
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export default function SiteSearchDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const { frames, stores, loading, error } = useMarketplaceData();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const results = useMemo(() => {
    const search = normalizeText(query.trim());
    if (!search) return { frames: [], stores: [] };
    return {
      frames: frames
        .filter((frame) =>
          normalizeText(
            `${frame.name} ${frame.brand} ${frame.category} ${frame.storeName} ${frame.city}`,
          ).includes(search),
        )
        .slice(0, 6),
      stores: stores
        .filter((store) =>
          normalizeText(
            `${store.name} ${store.address} ${store.district} ${store.city}`,
          ).includes(search),
        )
        .slice(0, 6),
    };
  }, [frames, query, stores]);
  const hasResults = results.frames.length > 0 || results.stores.length > 0;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pb-8 pt-[12vh] backdrop-blur-sm sm:px-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="site-search-title"
        className="w-full max-w-3xl overflow-hidden rounded-3xl border border-stone-200 bg-[#f8f5ef] text-stone-900 shadow-2xl"
      >
        <h2 id="site-search-title" className="sr-only">
          Rechercher des produits et des boutiques
        </h2>
        <label className="flex min-h-16 items-center gap-3 border-b border-stone-200 px-5">
          <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-amber-700" />
          <span className="sr-only">Rechercher un produit ou une boutique</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Produit, marque, boutique ou ville…"
            className="min-w-0 flex-1 bg-transparent py-4 text-base outline-none placeholder:text-stone-500 sm:text-lg"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Effacer la recherche"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-stone-200"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la recherche"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-stone-200"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </label>

        <div className="max-h-[65vh] overflow-y-auto p-5">
          {loading ? (
            <p role="status" className="py-8 text-center text-sm text-stone-600">
              Chargement des produits et boutiques…
            </p>
          ) : error ? (
            <p role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              {error}
            </p>
          ) : null}
          {!query.trim() ? (
            <p className="py-8 text-center text-sm text-stone-600">
              Saisissez un nom de produit, une marque, une boutique ou une ville.
            </p>
          ) : loading ? null : hasResults ? (
            <div className="space-y-6" aria-live="polite">
              {results.frames.length > 0 && (
                <section aria-labelledby="site-search-products">
                  <h3 id="site-search-products" className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-stone-500">
                    Produits
                  </h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {results.frames.map((frame) => (
                      <li key={frame.id}>
                        <Link
                          href={getFrameHref(frame)}
                          onClick={onClose}
                          className="flex min-h-20 items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3 transition hover:border-amber-600/50 hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                        >
                          <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                            <Image
                              src={frame.image || "/images/frame-placeholder.svg"}
                              alt=""
                              fill
                              unoptimized
                              sizes="56px"
                              className="object-contain p-1"
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{frame.name}</span>
                            <span className="mt-1 block truncate text-xs text-stone-600">
                              {frame.brand} · {frame.storeName}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs font-semibold">{formatPrice(frame.price, frame.currency)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {results.stores.length > 0 && (
                <section aria-labelledby="site-search-stores">
                  <h3 id="site-search-stores" className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-stone-500">
                    Boutiques
                  </h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {results.stores.map((store) => (
                      <li key={store.id}>
                        <Link
                          href={getStoreHref(store)}
                          onClick={onClose}
                          className="flex min-h-20 items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3 transition hover:border-amber-600/50 hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                        >
                          <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-stone-100">
                            {store.logo && store.logo !== "/images/boutiques.svg" ? (
                              <Image
                                src={store.logo}
                                alt=""
                                width={56}
                                height={56}
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Store aria-hidden="true" className="h-6 w-6 text-stone-500" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">{store.name}</span>
                            <span className="mt-1 block truncate text-xs text-stone-600">
                              {[store.district, store.city].filter(Boolean).join(", ")}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <p aria-live="polite" className="py-8 text-center text-sm text-stone-600">
              Aucun produit ni boutique ne correspond à « {query.trim()} ».
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
