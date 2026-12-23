import { apiRequest, JsonRecord, queryString } from "./api";
import type { Page } from "./users.service";

type Filters = Record<string, string | number | undefined>;

export const backofficeService = {
  orders: (
    storeId: string,
    page = 1,
    filters: Filters = {},
    signal?: AbortSignal,
  ) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/orders${queryString({
        page,
        taille: 20,
        q: typeof filters.search === "string" ? filters.search : undefined,
        status: typeof filters.status === "string" ? filters.status : undefined,
        type: typeof filters.type === "string" ? filters.type : undefined,
        tri: typeof filters.tri === "string" ? filters.tri : undefined,
        du: dateStart(filters.from),
        au: dateEnd(filters.to),
      })}`,
      { signal },
    ),
  order: (storeId: string, orderId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders/${orderId}`),
  createCounterOrder: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  prescriptionWarningSettings: (storeId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders/prescription-settings`),
  updatePrescriptionWarningSettings: (
    storeId: string,
    duree_avertissement_ordonnance_mois: number,
  ) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders/prescription-settings`, {
      method: "PATCH",
      body: JSON.stringify({ duree_avertissement_ordonnance_mois }),
    }),
  updateOrderStatus: (storeId: string, orderId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  recordCounterPayment: (storeId: string, orderId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders/${orderId}/payments`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createCounterRefund: (storeId: string, orderId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/orders/${orderId}/refunds`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  transactions: (storeId: string, page = 1, filters: Filters = {}) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/transactions${queryString({
        page,
        limit: 20,
        search: typeof filters.search === "string" ? filters.search : undefined,
        status: typeof filters.status === "string" ? filters.status : undefined,
        provider: typeof filters.provider === "string" ? filters.provider : undefined,
        remboursements: filters.refundsOnly === "1" ? "1" : undefined,
        from: dateStart(filters.from),
        to: dateEnd(filters.to),
      })}`,
    ),
  activity: (storeId: string, page = 1, filters: Filters = {}) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/activity${queryString({
        page,
        limit: 20,
        search: typeof filters.search === "string" ? filters.search : undefined,
        from: dateStart(filters.from),
        to: dateEnd(filters.to),
        actorId: typeof filters.actorId === "string" ? filters.actorId : undefined,
        action: typeof filters.action === "string" ? filters.action : undefined,
        entityType: typeof filters.entityType === "string" ? filters.entityType : undefined,
      })}`,
    ),
  activityDetails: (storeId: string, activityId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/activity/${activityId}`),
};

function dateStart(value: string | number | undefined) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00.000Z`
    : typeof value === "string"
      ? value
      : undefined;
}

function dateEnd(value: string | number | undefined) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T23:59:59.999Z`
    : typeof value === "string"
      ? value
      : undefined;
}
