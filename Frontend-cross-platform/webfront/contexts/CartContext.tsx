"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { Frame } from "@/app/lib/marketplace-types";
import { useAuth } from "@/lib/auth-context";
import {
  clearUserCart,
  GUEST_CART_STORAGE_KEY,
  userCartStorageKey,
} from "@/lib/cart-storage";

export type CartLine = {
  frame: Frame;
  quantity: number;
};

type CartContextValue = {
  items: CartLine[];
  itemCount: number;
  error: string | null;
  addItem: (frame: Frame) => boolean;
  setQuantity: (frameId: string, quantity: number) => void;
  removeItem: (frameId: string) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  if (
    typeof line.quantity !== "number" ||
    !Number.isInteger(line.quantity) ||
    line.quantity < 1 ||
    !line.frame ||
    typeof line.frame !== "object" ||
    Array.isArray(line.frame)
  ) {
    return false;
  }
  const frame = line.frame as Record<string, unknown>;
  return (
    typeof frame.id === "string" &&
    typeof frame.name === "string" &&
    typeof frame.price === "number" &&
    typeof frame.image === "string"
  );
}

function readCart(storageKey: string): CartLine[] {
  const stored = window.localStorage.getItem(storageKey);
  if (stored === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error("Le panier enregistré est illisible.");
  }
  if (!Array.isArray(parsed) || !parsed.every(isCartLine)) {
    throw new Error("Le panier enregistré est invalide.");
  }
  return parsed;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const [items, setItems] = useState<CartLine[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const authenticatedUserId = status === "authenticated" ? user?.id ?? null : null;
  const storageKey = authenticatedUserId
    ? userCartStorageKey(authenticatedUserId)
    : GUEST_CART_STORAGE_KEY;
  const previousAuthenticatedUserId = useRef<string | null>(null);
  const visibleItems = loadedFor === storageKey ? items : [];
  const itemCount = visibleItems.reduce((total, item) => total + item.quantity, 0);

  const persist = useCallback((nextItems: CartLine[]) => {
    window.localStorage.setItem(storageKey, JSON.stringify(nextItems));
    setItems(nextItems);
    setLoadedFor(storageKey);
    setError(null);
  }, [storageKey]);

  useEffect(() => {
    if (status === "loading") return;
    if (authenticatedUserId) {
      previousAuthenticatedUserId.current = authenticatedUserId;
    } else if (previousAuthenticatedUserId.current) {
      clearUserCart(window.localStorage, previousAuthenticatedUserId.current);
      previousAuthenticatedUserId.current = null;
      setItems([]);
      setLoadedFor(null);
      setError(null);
      return;
    }

    let active = true;
    void Promise.resolve().then(() => {
      try {
        const storedItems = readCart(storageKey);
        if (!active) return;
        setItems(storedItems);
        setLoadedFor(storageKey);
        setError(null);
      } catch (loadError) {
        if (!active) return;
        setItems([]);
        setLoadedFor(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger le panier enregistré.",
        );
      }
    });

    const syncCart = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        setItems(readCart(storageKey));
        setLoadedFor(storageKey);
        setError(null);
      } catch (loadError) {
        setCartError({
          storageKey,
          message:
            loadError instanceof Error
              ? loadError.message
              : "Impossible de charger le panier enregistré.",
        });
      }
    };
    window.addEventListener("storage", syncCart);
    return () => {
      active = false;
      window.removeEventListener("storage", syncCart);
    };
  }, [authenticatedUserId, status, storageKey]);

  const addItem = useCallback(
    (frame: Frame) => {
      const currentItems = readCart(storageKey);
      const existing = currentItems.find((item) => item.frame.id === frame.id);
      const nextItems = existing
        ? currentItems.map((item) =>
            item.frame.id === frame.id
              ? { ...item, quantity: item.quantity + 1 }
              : item,
          )
        : [...currentItems, { frame, quantity: 1 }];
      persist(nextItems);
      return true;
    },
    [persist, storageKey],
  );

  const setQuantity = useCallback(
    (frameId: string, quantity: number) => {
      const currentItems = readCart(storageKey);
      const nextItems =
        quantity < 1
          ? currentItems.filter((item) => item.frame.id !== frameId)
          : currentItems.map((item) =>
              item.frame.id === frameId ? { ...item, quantity } : item,
            );
      persist(nextItems);
    },
    [persist, storageKey],
  );

  const removeItem = useCallback(
    (frameId: string) => {
      persist(visibleItems.filter((item) => item.frame.id !== frameId));
    },
    [persist, visibleItems],
  );

  const clearCart = useCallback(() => persist([]), [persist]);
  const value = useMemo(
    () => ({
      items: visibleItems,
      itemCount,
      error,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
    }),
    [addItem, clearCart, error, itemCount, removeItem, setQuantity, visibleItems],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>");
  return context;
}
