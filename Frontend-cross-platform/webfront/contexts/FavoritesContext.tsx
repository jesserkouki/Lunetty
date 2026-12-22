"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { getSignInRedirectUrl } from "@/lib/auth-navigation";
import {
  getFavoriteStorageKey,
  isFavoriteProductId,
  LOCAL_STOREFRONT_FAVORITES_KEY,
} from "@/lib/favorites";
import { FavoriteProduct, featuresService } from "@/services/features.service";
import { CatalogProduct } from "@/services/products.service";

type FavoriteEntry = {
  id: string;
  cree_le: string;
  produit: CatalogProduct;
};

type FavoritesContextValue = {
  favorites: FavoriteEntry[];
  storefrontFavorites: FavoriteEntry[];
  isLoading: boolean;
  pendingProductIds: ReadonlySet<string>;
  error: string | null;
  isFavorite: (productId: string) => boolean;
  isStorefrontFavorite: (productId: string) => boolean;
  toggleFavorite: (
    productId: string,
    product: CatalogProduct,
  ) => Promise<void>;
  toggleStorefrontFavorite: (
    productId: string,
    product: CatalogProduct,
  ) => Promise<void>;
  refresh: () => Promise<void>;
  clearError: () => void;
};

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

async function getAllProductFavorites(): Promise<FavoriteProduct[]> {
  const favorites: FavoriteProduct[] = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages) {
    const result = await featuresService.favoriteProducts(page, 100);
    favorites.push(...result.data);
    totalPages = result.meta.totalPages;
    page += 1;
  }

  return favorites;
}

function isCatalogProduct(value: unknown): value is CatalogProduct {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const product = value as Record<string, unknown>;
  return (
    typeof product.id === "string" &&
    typeof product.nom === "string" &&
    typeof product.slug === "string" &&
    typeof product.type === "string"
  );
}

function readLocalStorefrontFavorites(storageKey: string): FavoriteEntry[] {
  const stored = window.localStorage.getItem(storageKey);
  if (!stored) return [];

  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    throw new Error("La liste locale des favoris boutique est illisible.");
  }
  if (!Array.isArray(value)) {
    throw new Error("La liste locale des favoris boutique est invalide.");
  }

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const favorite = entry as Record<string, unknown>;
    if (
      typeof favorite.id !== "string" ||
      typeof favorite.cree_le !== "string" ||
      !isCatalogProduct(favorite.produit) ||
      favorite.produit.id !== favorite.id ||
      favorite.produit.storefrontProduct !== true
    ) {
      return [];
    }
    return [
      {
        id: favorite.id,
        cree_le: favorite.cree_le,
        produit: favorite.produit,
      },
    ];
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Une erreur est survenue lors de la mise à jour des favoris.";
}

export function FavoritesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, status } = useAuth();
  const router = useRouter();
  const currentUserId = user?.id;
  const isAuthenticatedUser =
    status === "authenticated" && Boolean(currentUserId);
  const storefrontFavoritesKey =
    isAuthenticatedUser && currentUserId
      ? getFavoriteStorageKey(LOCAL_STOREFRONT_FAVORITES_KEY, currentUserId)
      : `${LOCAL_STOREFRONT_FAVORITES_KEY}:inactive`;
  const [accountFavorites, setAccountFavorites] = useState<{
    userId: string;
    items: FavoriteEntry[];
  } | null>(null);
  const [storefrontFavoritesState, setStorefrontFavoritesState] = useState<{
    storageKey: string;
    items: FavoriteEntry[];
  } | null>(null);
  const [storefrontFavoritesLoadedFor, setStorefrontFavoritesLoadedFor] =
    useState<string | null>(null);
  const [storefrontError, setStorefrontError] = useState<string | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [pendingProductIds, setPendingProductIds] = useState<Set<string>>(
    new Set(),
  );
  const [error, setError] = useState<string | null>(null);
  const storefrontFavorites = useMemo(
    () =>
      storefrontFavoritesState?.storageKey === storefrontFavoritesKey
        ? storefrontFavoritesState.items
        : [],
    [storefrontFavoritesKey, storefrontFavoritesState],
  );
  const storefrontFavoritesLoaded =
    !isAuthenticatedUser ||
    storefrontFavoritesLoadedFor === storefrontFavoritesKey;

  const favorites = useMemo(() => {
    if (!isAuthenticatedUser) return [];
    return accountFavorites && accountFavorites.userId === currentUserId
      ? accountFavorites.items
      : [];
  }, [
    accountFavorites,
    currentUserId,
    isAuthenticatedUser,
  ]);
  const isLoading =
    status === "loading" ||
    !storefrontFavoritesLoaded ||
    (isAuthenticatedUser && loadedUserId !== currentUserId);

  const loadFavorites = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (isAuthenticatedUser && currentUserId) {
        try {
          const result = await getAllProductFavorites();
          if (!isCurrent()) return;
          setAccountFavorites({ userId: currentUserId, items: result });
          setError(null);
        } catch (loadError) {
          if (!isCurrent()) return;
          setAccountFavorites({ userId: currentUserId, items: [] });
          setError(errorMessage(loadError));
        } finally {
          if (isCurrent()) setLoadedUserId(currentUserId);
        }
        return;
      }

      if (isCurrent()) {
        setLoadedUserId(null);
        setError(null);
      }
    },
    [currentUserId, isAuthenticatedUser],
  );

  const refresh = useCallback(async () => {
    if (!isAuthenticatedUser) return;
    await loadFavorites();
    try {
      const items = readLocalStorefrontFavorites(storefrontFavoritesKey);
      setStorefrontFavoritesState({
        storageKey: storefrontFavoritesKey,
        items,
      });
      setStorefrontError(null);
    } catch (loadError) {
      setStorefrontFavoritesState({
        storageKey: storefrontFavoritesKey,
        items: [],
      });
      setStorefrontError(errorMessage(loadError));
    } finally {
      setStorefrontFavoritesLoadedFor(storefrontFavoritesKey);
    }
  }, [isAuthenticatedUser, loadFavorites, storefrontFavoritesKey]);

  useEffect(() => {
    if (status !== "authenticated" || !currentUserId) return;
    let active = true;
    void Promise.resolve().then(() => loadFavorites(() => active));
    return () => {
      active = false;
    };
  }, [currentUserId, loadFavorites, status]);

  useEffect(() => {
    if (status === "loading") return;
    if (!isAuthenticatedUser) return;
    let active = true;
    void Promise.resolve().then(() => {
      try {
        const result = readLocalStorefrontFavorites(storefrontFavoritesKey);
        if (!active) return;
        setStorefrontFavoritesState({
          storageKey: storefrontFavoritesKey,
          items: result,
        });
        setStorefrontError(null);
      } catch (loadError) {
        if (!active) return;
        setStorefrontFavoritesState({
          storageKey: storefrontFavoritesKey,
          items: [],
        });
        setStorefrontError(errorMessage(loadError));
      } finally {
        if (active) setStorefrontFavoritesLoadedFor(storefrontFavoritesKey);
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthenticatedUser, status, storefrontFavoritesKey]);

  const isFavorite = useCallback(
    (productId: string) =>
      favorites.some((favorite) => favorite.produit.id === productId),
    [favorites],
  );

  const isStorefrontFavorite = useCallback(
    (productId: string) =>
      storefrontFavorites.some((favorite) => favorite.id === productId),
    [storefrontFavorites],
  );

  const toggleFavorite = useCallback(
    async (productId: string) => {
      if (status === "loading") return;
      if (!isAuthenticatedUser) {
        const returnTo = `${window.location.pathname}${window.location.search}`;
        router.push(getSignInRedirectUrl(returnTo));
        return;
      }
      if (!isFavoriteProductId(productId)) {
        setError("Un identifiant de produit valide est requis.");
        return;
      }

      const wasFavorite = isFavorite(productId);
      setPendingProductIds((current) => new Set(current).add(productId));
      setError(null);

      try {
        if (wasFavorite) {
          await featuresService.unfavoriteProduct(productId);
        } else {
          await featuresService.favoriteProduct(productId);
        }
        await refresh();
      } catch (toggleError) {
        setError(errorMessage(toggleError));
      } finally {
        setPendingProductIds((current) => {
          const next = new Set(current);
          next.delete(productId);
          return next;
        });
      }
    },
    [isAuthenticatedUser, isFavorite, refresh, router, status],
  );

  const toggleStorefrontFavorite = useCallback(
    async (productId: string, product: CatalogProduct) => {
      if (status === "loading") return;
      if (!isAuthenticatedUser) {
        const returnTo = `${window.location.pathname}${window.location.search}`;
        router.push(getSignInRedirectUrl(returnTo));
        return;
      }
      if (!isFavoriteProductId(productId) || product.id !== productId) {
        setStorefrontError("Un identifiant de produit valide est requis.");
        return;
      }

      setPendingProductIds((current) => new Set(current).add(productId));
      try {
        const current = readLocalStorefrontFavorites(storefrontFavoritesKey);
        const wasFavorite = current.some(
          (favorite) => favorite.id === productId,
        );
        const next = wasFavorite
          ? current.filter((favorite) => favorite.id !== productId)
          : [
              ...current,
              {
                id: productId,
                cree_le: new Date().toISOString(),
                produit: { ...product, storefrontProduct: true },
              },
            ];
        window.localStorage.setItem(
          storefrontFavoritesKey,
          JSON.stringify(next),
        );
        setStorefrontFavoritesState({
          storageKey: storefrontFavoritesKey,
          items: next,
        });
        setStorefrontFavoritesLoadedFor(storefrontFavoritesKey);
        setStorefrontError(null);
      } catch (toggleError) {
        setStorefrontError(errorMessage(toggleError));
      } finally {
        setPendingProductIds((current) => {
          const next = new Set(current);
          next.delete(productId);
          return next;
        });
      }
    },
    [isAuthenticatedUser, router, status, storefrontFavoritesKey],
  );

  const clearError = useCallback(() => {
    setError(null);
    setStorefrontError(null);
  }, []);
  const value = useMemo(
    () => ({
      favorites,
      storefrontFavorites,
      isLoading,
      pendingProductIds,
      error: isAuthenticatedUser ? error ?? storefrontError : null,
      isFavorite,
      isStorefrontFavorite,
      toggleFavorite,
      toggleStorefrontFavorite,
      refresh,
      clearError,
    }),
    [
      clearError,
      error,
      favorites,
      isFavorite,
      isStorefrontFavorite,
      isLoading,
      isAuthenticatedUser,
      pendingProductIds,
      refresh,
      storefrontError,
      storefrontFavorites,
      toggleFavorite,
      toggleStorefrontFavorite,
    ],
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error("useFavorites must be used inside <FavoritesProvider>");
  }
  return context;
}
