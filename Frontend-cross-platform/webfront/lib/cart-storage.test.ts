import { describe, expect, it } from "vitest";
import {
  clearUserCart,
  GUEST_CART_STORAGE_KEY,
  userCartStorageKey,
} from "./cart-storage";

describe("cart storage", () => {
  it("uses a separate key for each account", () => {
    expect(userCartStorageKey("user-a")).not.toBe(userCartStorageKey("user-b"));
    expect(userCartStorageKey("user/a")).toContain(encodeURIComponent("user/a"));
  });

  it("clears only the signed-out user's saved cart", () => {
    const stored = new Map<string, string>([
      [userCartStorageKey("user-a"), "cart-a"],
      [userCartStorageKey("user-b"), "cart-b"],
      [GUEST_CART_STORAGE_KEY, "guest-cart"],
    ]);
    clearUserCart({ removeItem: (key) => stored.delete(key) }, "user-a");

    expect(stored.has(userCartStorageKey("user-a"))).toBe(false);
    expect(stored.get(userCartStorageKey("user-b"))).toBe("cart-b");
    expect(stored.get(GUEST_CART_STORAGE_KEY)).toBe("guest-cart");
  });
});
