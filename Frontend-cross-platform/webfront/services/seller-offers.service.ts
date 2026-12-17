import type { SellerOfferSnapshot } from "@/lib/auth";
import { apiRequest } from "./api";

export const sellerOffersService = {
  forStore: (storeId: string) =>
    apiRequest<SellerOfferSnapshot>(`auth/stores/${storeId}/seller-offer`),
};
