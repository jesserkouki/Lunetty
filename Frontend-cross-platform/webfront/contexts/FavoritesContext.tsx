"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/lib/auth-context";
import {
  getFavoriteStorageKey,
  isFavoriteProductId,
  LOCAL_FAVORITES_KEY,
  LOCAL_STOREFRONT_FAVORITES_KEY,
} from "@/lib/favorites";
import { FavoriteProduct, featuresService } from "@/services/features.service";
import {
  CatalogProduct,
  productsService,
} from "@/services/products.service";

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

type LocalFavoriteState = {
  ids: string[];
  productsById: Map<string, CatalogProduct>;
};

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

function readLocalFavoriteState(): LocalFavoriteState {
  const stored = window.localStorage.getItem(LOCAL_FAVORITES_KEY);
  if (!stored) return { ids: [], productsById: new Map() };

  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    throw new Error("La liste locale des favoris est illisible.");
  }
  if (!Array.isArray(value)) {
    throw new Error("La liste locale des favoris est invalide.");
  }

  const productsById = new Map<string, CatalogProduct>();
  const ids = value.flatMap((entry) => {
    if (isFavoriteProductId(entry)) return [entry];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];

    const favorite = entry as Record<string, unknown>;
    if (!isFavoriteProductId(favorite.id)) return [];
    if (
      isCatalogProduct(favorite.produit) &&
      favorite.produit.id === favorite.id
    ) {
      productsById.set(favorite.id, favorite.produit);
    }
    return [favorite.id];
  });

  return { ids: [...new Set(ids)], productsById };
}

function readLocalFavoriteIds(): string[] {
  return readLocalFavoriteState().ids;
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

async function getLocalProductFavorites(
  ids = readLocalFavoriteIds(),
  productsById = readLocalFavoriteState().productsById,
): Promise<FavoriteEntry[]> {
  const missingIds = ids.filter((id) => !productsById.has(id));
  for (let index = 0; index < missingIds.length; index += 100) {
    const products = await productsService.byIds(
      missingIds.slice(index, index + 100),
    );
    for (const product of products) productsById.set(product.id, product);
  }

  const cree_le = new Date().toISOString();
  return ids.flatMap((id) => {
    const produit = productsById.get(id);
    return produit ? [{ id, cree_le, produit }] : [];
  });
}

async function updateLocalFavorite(
  productId: string,
  wasFavorite: boolean,
  product: CatalogProduct,
): Promise<FavoriteEntry[]> {
  const { ids, productsById } = readLocalFavoriteState();
  const nextIds = wasFavorite
    ? ids.filter((id) => id !== productId)
    : [...new Set([...ids, productId])];

  if (wasFavorite) {
    productsById.delete(productId);
  } else {
    productsById.set(productId, product);
  }

  window.localStorage.setItem(
    LOCAL_FAVORITES_KEY,
    JSON.stringify(
      nextIds.map((id) => {
        const savedProduct = productsById.get(id);
        return savedProduct ? { id, produit: savedProduct } : id;
      }),
    ),
  );
  return getLocalProductFavorites(nextIds, productsById);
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
  const currentUserId = user?.id;
  const isAuthenticatedUser =
    status === "authenticated" && Boolean(currentUserId);
  const storefrontFavoritesKey =
    status === "loading"
      ? `${LOCAL_STOREFRONT_FAVORITES_KEY}:loading`
      : getFavoriteStorageKey(
          LOCAL_STOREFRONT_FAVORITES_KEY,
          isAuthenticatedUser ? currentUserId : null,
        );
  const [accountFavorites, setAccountFavorites] = useState<{
    userId: string;
    items: FavoriteEntry[];
  } | null>(null);
  const [localFavorites, setLocalFavorites] = useState<FavoriteEntry[]>([]);
  const [localFavoritesLoaded, setLocalFavoritesLoaded] = useState(false);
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
    storefrontFavoritesLoadedFor === storefrontFavoritesKey;

  const favorites = useMemo(() => {
    if (status === "guest") return localFavorites;
    if (!isAuthenticatedUser) return [];
    return accountFavorites && accountFavorites.userId === currentUserId
      ? accountFavorites.items
      : [];
  }, [
    accountFavorites,
    currentUserId,
    isAuthenticatedUser,
    localFavorites,
    status,
  ]);
  const isLoading =
    status === "loading" ||
    !storefrontFavoritesLoaded ||
    (status === "guest" && !localFavoritesLoaded) ||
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

      try {
        const result = await getLocalProductFavorites();
        if (!isCurrent()) return;
        setLocalFavorites(result);
        setError(null);
      } catch (loadError) {
        if (!isCurrent()) return;
        setLocalFavorites([]);
        setError(errorMessage(loadError));
      } finally {
        if (isCurrent()) {
          setLocalFavoritesLoaded(true);
          setLoadedUserId(null);
        }
      }
    },
    [currentUserId, isAuthenticatedUser],
  );

  const refresh = useCallback(async () => {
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
  }, [loadFavorites, storefrontFavoritesKey]);

  useEffect(() => {
    if (status === "loading") return;
    let active = true;
    void Promise.resolve().then(() => loadFavorites(() => active));
    return () => {
      active = false;
    };
  }, [loadFavorites, status]);

  useEffect(() => {
    if (status === "loading") return;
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
  }, [status, storefrontFavoritesKey]);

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
    async (productId: string, product: CatalogProduct) => {
      if (!isFavoriteProductId(productId)) {
        setError("Un identifiant de produit valide est requis.");
        return;
      }

      const wasFavorite = isFavorite(productId);
      setPendingProductIds((current) => new Set(current).add(productId));
      setError(null);

      try {
        if (!isAuthenticatedUser) {
          const localProducts = await updateLocalFavorite(
            productId,
            wasFavorite,
            product,
          );
          setLocalFavorites(localProducts);
          setLocalFavoritesLoaded(true);
          return;
        }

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
    [isAuthenticatedUser, isFavorite, refresh],
  );

  const toggleStorefrontFavorite = useCallback(
    async (productId: string, product: CatalogProduct) => {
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
    [storefrontFavoritesKey],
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
      error: error ?? storefrontError,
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
