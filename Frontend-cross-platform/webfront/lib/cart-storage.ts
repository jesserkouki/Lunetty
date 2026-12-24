export const GUEST_CART_STORAGE_KEY = "lunetty:storefront-cart:guest";

export function userCartStorageKey(userId: string): string {
  return `lunetty:storefront-cart:user:${encodeURIComponent(userId)}`;
}

export function clearUserCart(storage: Pick<Storage, "removeItem">, userId: string) {
  storage.removeItem(userCartStorageKey(userId));
}
