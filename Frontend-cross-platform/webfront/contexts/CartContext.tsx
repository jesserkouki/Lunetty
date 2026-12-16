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

const CART_STORAGE_KEY = "lunetty:storefront-cart";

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

function readCart(): CartLine[] {
  const stored = window.localStorage.getItem(CART_STORAGE_KEY);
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
  const [items, setItems] = useState<CartLine[]>([]);
  const [error, setError] = useState<string | null>(null);

  const persist = useCallback((nextItems: CartLine[]) => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(nextItems));
    setItems(nextItems);
    setError(null);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      try {
        const storedItems = readCart();
        if (!active) return;
        setItems(storedItems);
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
      if (event.key !== CART_STORAGE_KEY && event.key !== null) return;
      try {
        setItems(readCart());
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
  }, []);

  const addItem = useCallback(
    (frame: Frame) => {
      const currentItems = readCart();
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
    [persist],
  );

  const setQuantity = useCallback(
    (frameId: string, quantity: number) => {
      const currentItems = readCart();
      const nextItems =
        quantity < 1
          ? currentItems.filter((item) => item.frame.id !== frameId)
          : currentItems.map((item) =>
              item.frame.id === frameId ? { ...item, quantity } : item,
            );
      persist(nextItems);
    },
    [persist],
  );

  const removeItem = useCallback(
    (frameId: string) => {
      persist(items.filter((item) => item.frame.id !== frameId));
    },
    [items, persist],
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
