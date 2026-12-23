import { apiRequest, type JsonRecord } from "./api";

type AfterSalesReminderPage = {
  items: JsonRecord[];
  total: number;
  page: number;
  limit: number;
};

export const afterSalesService = {
  settings: (storeId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/after-sales/settings`),
  updateSettings: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/after-sales/settings`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  reminders: (storeId: string) =>
    apiRequest<AfterSalesReminderPage>(`stores/${storeId}/after-sales/reminders`),
  clients: (storeId: string, search = "") =>
    apiRequest<JsonRecord[]>(
      `stores/${storeId}/after-sales/clients${search ? `?q=${encodeURIComponent(search)}` : ""}`,
    ),
  loyalty: (storeId: string, clientId: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/after-sales/clients/${clientId}/loyalty`,
    ),
  reward: (storeId: string, clientId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/after-sales/clients/${clientId}/rewards`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  consents: (storeId: string, clientId: string) =>
    apiRequest<JsonRecord[]>(
      `stores/${storeId}/after-sales/clients/${clientId}/consents`,
    ),
  updateConsents: (storeId: string, clientId: string, input: JsonRecord) =>
    apiRequest<JsonRecord[]>(
      `stores/${storeId}/after-sales/clients/${clientId}/consents`,
      { method: "PATCH", body: JSON.stringify(input) },
    ),
  unsubscribe: (token: string) =>
    apiRequest<JsonRecord>("after-sales/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ jeton: token }),
    }),
};
