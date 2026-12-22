import { describe, expect, it } from "vitest";
import { getCartStorageKey } from "./cart";

describe("cart storage scopes", () => {
  it("uses a separate storage key for each account", () => {
    expect(getCartStorageKey("user-a")).not.toBe(getCartStorageKey("user-b"));
    expect(getCartStorageKey("user-a")).toBe(
      "lunetty:storefront-cart:account:user-a",
    );
    expect(getCartStorageKey(null)).toBeNull();
  });
});
