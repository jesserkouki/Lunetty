import { apiRequest, JsonRecord, queryString } from "./api";
import type { Page } from "./users.service";

export const purchasingService = {
  suppliers: (storeId: string) =>
    apiRequest<JsonRecord[]>(`stores/${storeId}/suppliers`),
  createSupplier: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/suppliers`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateSupplier: (storeId: string, supplierId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/suppliers/${supplierId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  stockOptions: (storeId: string) =>
    apiRequest<JsonRecord[]>(`stores/${storeId}/purchase-orders/stock-options`),
  pendingCustomerOrderLines: (storeId: string) =>
    apiRequest<JsonRecord[]>(
      `stores/${storeId}/purchase-orders/customer-order-lines`,
    ),
  purchaseOrders: (storeId: string, page = 1) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/purchase-orders${queryString({ page, limit: 50 })}`,
    ),
  createPurchaseOrder: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/purchase-orders`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePurchaseOrder: (
    storeId: string,
    purchaseOrderId: string,
    input: JsonRecord,
  ) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/purchase-orders/${purchaseOrderId}`,
      { method: "PATCH", body: JSON.stringify(input) },
    ),
  sendPurchaseOrder: (storeId: string, purchaseOrderId: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/purchase-orders/${purchaseOrderId}/send`,
      { method: "POST" },
    ),
  cancelPurchaseOrder: (storeId: string, purchaseOrderId: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/purchase-orders/${purchaseOrderId}/cancel`,
      { method: "POST" },
    ),
  receivePurchaseOrder: (
    storeId: string,
    purchaseOrderId: string,
    input: JsonRecord,
  ) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/purchase-orders/${purchaseOrderId}/receive`,
      { method: "POST", body: JSON.stringify(input) },
    ),
};
