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
import type { Frame } from "@/app/lib/marketplace-types";
import { useAuth } from "@/lib/auth-context";
import { getSignInRedirectUrl } from "@/lib/auth-navigation";
import { getCartStorageKey } from "@/lib/cart";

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
  const { user, status } = useAuth();
  const router = useRouter();
  const storageKey =
    status === "authenticated" && user?.id
      ? getCartStorageKey(user.id)
      : null;
  const [cart, setCart] = useState<{
    storageKey: string;
    items: CartLine[];
  } | null>(null);
  const [cartError, setCartError] = useState<{
    storageKey: string;
    message: string;
  } | null>(null);
  const error =
    storageKey && cartError?.storageKey === storageKey
      ? cartError.message
      : null;
  const items = useMemo(
    () => (storageKey && cart?.storageKey === storageKey ? cart.items : []),
    [cart, storageKey],
  );

  const persist = useCallback((nextItems: CartLine[]) => {
    if (!storageKey) return;
    window.localStorage.setItem(storageKey, JSON.stringify(nextItems));
    setCart({ storageKey, items: nextItems });
    setCartError(null);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;

    let active = true;
    void Promise.resolve().then(() => {
      try {
        const storedItems = readCart(storageKey);
        if (!active) return;
        setCart({ storageKey, items: storedItems });
        setCartError(null);
      } catch (loadError) {
        if (!active) return;
        setCartError({
          storageKey,
          message:
            loadError instanceof Error
              ? loadError.message
              : "Impossible de charger le panier enregistré.",
        });
      }
    });

    const syncCart = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        setCart({ storageKey, items: readCart(storageKey) });
        setCartError(null);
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
  }, [storageKey]);

  const addItem = useCallback(
    (frame: Frame) => {
      if (status === "loading") return false;
      if (status !== "authenticated" || !user?.id) {
        const returnTo = `${window.location.pathname}${window.location.search}`;
        router.push(getSignInRedirectUrl(returnTo));
        return false;
      }
      if (!storageKey) return false;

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
    [persist, router, status, storageKey, user?.id],
  );

  const setQuantity = useCallback(
    (frameId: string, quantity: number) => {
      if (!storageKey) return;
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
      if (!storageKey) return;
      const currentItems = readCart(storageKey);
      persist(currentItems.filter((item) => item.frame.id !== frameId));
    },
    [persist, storageKey],
  );

  const clearCart = useCallback(() => persist([]), [persist]);
  const itemCount = items.reduce((total, item) => total + item.quantity, 0);
  const value = useMemo(
    () => ({
      items,
      itemCount,
      error,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
    }),
    [addItem, clearCart, error, itemCount, items, removeItem, setQuantity],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>");
  return context;
}
