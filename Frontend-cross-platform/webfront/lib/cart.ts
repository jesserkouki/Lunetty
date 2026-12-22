const LOCAL_CART_KEY = "lunetty:storefront-cart:account";

export function getCartStorageKey(
  userId: string | null | undefined,
): string | null {
  return userId ? `${LOCAL_CART_KEY}:${encodeURIComponent(userId)}` : null;
}
