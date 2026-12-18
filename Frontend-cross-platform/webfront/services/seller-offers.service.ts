import type { SellerOffer, SellerOfferSnapshot } from "@/lib/auth";
import { apiRequest } from "./api";

export const sellerOffersService = {
  available: () => apiRequest<SellerOffer[]>("auth/seller-offers"),
  select: (planId: string, addonIds: string[]) =>
    apiRequest<SellerOfferSnapshot>("auth/seller-offer", {
      method: "PUT",
      body: JSON.stringify({ planId, addonIds }),
    }),
  forStore: (storeId: string) =>
    apiRequest<SellerOfferSnapshot>(`auth/stores/${storeId}/seller-offer`),
};
