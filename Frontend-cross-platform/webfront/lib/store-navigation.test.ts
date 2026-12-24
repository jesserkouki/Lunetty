import { describe, expect, it } from "vitest";
import { canAccessStoreSetup } from "./store-navigation";
import type { OwnedStore } from "@/services/stores.service";

const closedStore: OwnedStore = {
  membershipId: "owner-membership",
  storeId: "store-id",
  store: { id: "store-id", nom: "Optique fermée", slug: "optique-fermee" },
  status: "FERME",
  deletedAt: null,
};

describe("canAccessStoreSetup", () => {
  it("allows an approved owner with no owned store", () => {
    expect(canAccessStoreSetup("VENDEUR", [])).toBe(true);
  });

  it("blocks setup when the owner's existing store is closed", () => {
    expect(canAccessStoreSetup("VENDEUR", [closedStore])).toBe(false);
  });

  it("does not allow collaborators or clients to create an owned store", () => {
    expect(canAccessStoreSetup("COLLABORATEUR", [])).toBe(false);
    expect(canAccessStoreSetup("CLIENT", [])).toBe(false);
  });
});
