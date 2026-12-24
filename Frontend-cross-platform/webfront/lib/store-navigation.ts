import type { AccountType } from "./auth";
import type { OwnedStore } from "@/services/stores.service";

export function canAccessStoreSetup(
  accountType: AccountType | null | undefined,
  ownedStores: readonly OwnedStore[],
) {
  return (
    (accountType === "VENDEUR" || accountType === "OPTICIAN") &&
    ownedStores.length === 0
  );
}
