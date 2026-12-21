import { describe, expect, it } from "vitest";
import { getCartStorageKey } from "./cart";

describe("cart storage scopes", () => {
  it("uses a separate key for each account and a guest-only key", () => {
    expect(getCartStorageKey("user-a")).not.toBe(getCartStorageKey("user-b"));
    expect(getCartStorageKey("user-a")).not.toBe(getCartStorageKey(null));
    expect(getCartStorageKey(null)).toBe("lunetty:storefront-cart:guest");
  });
});
