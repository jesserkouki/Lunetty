"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Frame } from "@/app/lib/marketplace-types";
import { useAuth } from "@/lib/auth-context";
import { getCartStorageKey } from "@/lib/cart";

export type CartLine = {
  frame: Frame;
  quantity: number;
};

type CartContextValue = {
  items: CartLine[];
  itemCount: number;
  error: string | null;
  addItem: (frame: Frame) => void;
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
  const storageKey = getCartStorageKey(
    status === "authenticated" ? user?.id : null,
  );
  const [cart, setCart] = useState<{
    storageKey: string;
    items: CartLine[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const items = useMemo(
    () => (cart?.storageKey === storageKey ? cart.items : []),
    [cart, storageKey],
  );

  const persist = useCallback((nextItems: CartLine[]) => {
    window.localStorage.setItem(storageKey, JSON.stringify(nextItems));
    setCart({ storageKey, items: nextItems });
    setError(null);
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      try {
        const storedItems = readCart(storageKey);
        if (!active) return;
        setCart({ storageKey, items: storedItems });
        setError(null);
      } catch (loadError) {
        if (!active) return;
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
        setCart({ storageKey, items: readCart(storageKey) });
        setError(null);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger le panier enregistré.",
        );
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
