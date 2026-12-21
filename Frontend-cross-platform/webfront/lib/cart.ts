const LOCAL_CART_KEY = "lunetty:storefront-cart";

export function getCartStorageKey(userId: string | null | undefined): string {
  return userId
    ? `${LOCAL_CART_KEY}:account:${encodeURIComponent(userId)}`
    : `${LOCAL_CART_KEY}:guest`;
}
