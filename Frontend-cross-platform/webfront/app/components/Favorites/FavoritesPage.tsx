"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ArrowRight, Heart, Store } from "lucide-react";
import { useFavorites } from "@/contexts/FavoritesContext";
import { useAuth } from "@/lib/auth-context";
import {
  getFavoriteStorageKey,
  LOCAL_OPTICIAN_FAVORITES_KEY,
} from "@/lib/favorites";
import type { CatalogProduct } from "@/services/products.service";
import CatalogProductCard from "@/app/components/Catalog/CatalogProductCard";
import OpticianCard from "@/app/components/marketplace/OpticianCard";
import { useMarketplaceData } from "@/app/components/marketplace/useMarketplaceData";

type Props = {
  dark: boolean;
  onBrowse: () => void;
  onBrowseStores?: () => void;
  onReserve?: (product: CatalogProduct) => void;
};

function subscribeToShopFavorites(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("lunetty:optician-favorites-changed", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("lunetty:optician-favorites-changed", onChange);
  };
}

function getShopFavoritesSnapshot(storageKey: string) {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(storageKey) ?? "[]",
    );
    return JSON.stringify(
      Array.isArray(stored)
        ? [...new Set(stored.filter((id): id is string => typeof id === "string"))]
        : [],
    );
  } catch {
    return "[]";
  }
}

export default function FavoritesPage({
  dark,
  onBrowse,
  onBrowseStores = onBrowse,
  onReserve,
}: Props) {
  const { favorites, storefrontFavorites, isLoading, error, refresh } =
    useFavorites();
  const { status, user } = useAuth();
  const { stores, frames, loading: storesLoading, error: storesError, reload } =
    useMarketplaceData();
  const shopFavoritesKey =
    status === "loading"
      ? `${LOCAL_OPTICIAN_FAVORITES_KEY}:loading`
      : getFavoriteStorageKey(
          LOCAL_OPTICIAN_FAVORITES_KEY,
          status === "authenticated" ? user?.id : null,
        );
  const shopFavoritesSnapshot = useSyncExternalStore(
    subscribeToShopFavorites,
    () => getShopFavoritesSnapshot(shopFavoritesKey),
    () => "[]",
  );
  const favoriteShopIds = useMemo(
    () => JSON.parse(shopFavoritesSnapshot) as string[],
    [shopFavoritesSnapshot],
  );
  const shopsById = useMemo(
    () => new Map(stores.map((store) => [store.id, store])),
    [stores],
  );
  const framesByStore = useMemo(() => {
    const grouped = new Map<string, typeof frames>();
    for (const frame of frames) {
      const storeFrames = grouped.get(frame.storeId) ?? [];
      storeFrames.push(frame);
      grouped.set(frame.storeId, storeFrames);
    }
    return grouped;
  }, [frames]);
  const favoriteShops = favoriteShopIds.flatMap((id) => {
    const store = shopsById.get(id);
    return store
      ? [{ ...store, montures: framesByStore.get(id) ?? [] }]
      : [];
  });
  const productsById = new Map(
    [...favorites, ...storefrontFavorites].map((favorite) => [
      favorite.id,
      favorite.produit,
    ]),
  );
  const products = [...productsById.values()];
  const title = dark ? "text-white" : "text-stone-900";
  const muted = dark ? "text-stone-400" : "text-stone-600";

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <span className="text-xs font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-200">
          Votre sélection
        </span>
        <h1 className={`mt-2 text-3xl font-light font-sans ${title}`}>
          Mes favoris
        </h1>
        <p className={`mt-1 text-sm ${muted}`}>
          Retrouvez ici les produits que vous avez enregistrés.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className={`mb-6 flex items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-sm ${
            dark
              ? "border-amber-400/30 bg-amber-500/10 text-amber-100"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="shrink-0 font-semibold underline underline-offset-4"
          >
            Réessayer
          </button>
        </div>
      )}

      <section aria-labelledby="favorite-products-title">
        <h2 id="favorite-products-title" className={`mb-5 text-xl font-semibold ${title}`}>
          Produits favoris
        </h2>
        {isLoading ? (
          <div
            role="status"
            className={`rounded-3xl border p-10 text-center text-sm ${
              dark
                ? "border-white/10 bg-[#171514]/90 text-stone-300"
                : "border-stone-200 bg-white text-stone-600"
            }`}
          >
            Chargement de vos favoris…
          </div>
        ) : products.length ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {products.map((product) => (
              <CatalogProductCard
                key={product.id}
                product={product}
                dark={dark}
                onReserve={onReserve}
              />
            ))}
          </div>
        ) : (
          <div
            className={`rounded-3xl border px-6 py-8 text-center ${
              dark
                ? "border-white/10 bg-[#171514]/90"
                : "border-stone-200 bg-white"
            }`}
          >
            <Heart className="mx-auto h-8 w-8 text-amber-500" aria-hidden />
            <h3 className={`mt-3 font-semibold ${title}`}>Aucun produit favori</h3>
            <p className={`mx-auto mt-2 max-w-md text-sm ${muted}`}>
              Ajoutez des produits avec le bouton cœur pour les retrouver ici.
            </p>
            <button
              type="button"
              onClick={onBrowse}
              className={`mt-5 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                dark
                  ? "bg-stone-100 text-stone-950 hover:bg-amber-100"
                  : "bg-stone-900 text-white hover:bg-stone-800"
              }`}
            >
              Découvrir le catalogue <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="favorite-shops-title" className="mt-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-600 dark:text-amber-200">
              Vos adresses
            </p>
            <h2 id="favorite-shops-title" className={`mt-1 text-xl font-semibold ${title}`}>
              Boutiques favorites
            </h2>
          </div>
          {favoriteShops.length > 0 && (
            <span className={`text-sm ${muted}`}>
              {favoriteShops.length} boutique{favoriteShops.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
        {storesError && (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <span>{storesError}</span>
            <button type="button" onClick={() => void reload()} className="font-semibold underline underline-offset-4">
              Réessayer
            </button>
          </div>
        )}
        {storesLoading ? (
          <p role="status" className={`rounded-3xl border p-8 text-center text-sm ${muted}`}>
            Chargement des boutiques favorites…
          </p>
        ) : favoriteShops.length ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
            {favoriteShops.map((shop) => (
              <OpticianCard key={shop.id} optician={shop} />
            ))}
          </div>
        ) : (
          <div className={`rounded-3xl border px-6 py-8 text-center ${dark ? "border-white/10 bg-[#171514]/90" : "border-stone-200 bg-white"}`}>
            <Store className="mx-auto h-8 w-8 text-amber-500" aria-hidden />
            <h3 className={`mt-3 font-semibold ${title}`}>Aucune boutique favorite</h3>
            <p className={`mx-auto mt-2 max-w-md text-sm ${muted}`}>
              Touchez le cœur sur une boutique pour la retrouver dans cette liste.
            </p>
            <button
              type="button"
              onClick={onBrowseStores}
              className={`mt-5 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                dark
                  ? "bg-stone-100 text-stone-950 hover:bg-amber-100"
                  : "bg-stone-900 text-white hover:bg-stone-800"
              }`}
            >
              Découvrir les boutiques <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>
    </section>
  );
}
