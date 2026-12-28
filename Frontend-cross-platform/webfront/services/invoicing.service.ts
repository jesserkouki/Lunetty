import { apiRequest, apiRequestBlob, type JsonRecord } from "./api";
import type { Page } from "./users.service";

export const invoicingService = {
  billingProfile: (storeId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/invoices/billing-profile`),
  updateBillingProfile: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/invoices/billing-profile`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  validateBillingProfile: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/invoices/billing-profile/validate`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  invoices: (storeId: string) =>
    apiRequest<Page<JsonRecord>>(`stores/${storeId}/invoices`),
  ordersAwaitingIssue: (storeId: string) =>
    apiRequest<Page<JsonRecord> & { mode_cible: string }>(
      `stores/${storeId}/invoices/orders-awaiting-issue`,
    ),
  invoice: (storeId: string, invoiceId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/invoices/${invoiceId}`),
  invoiceForOrder: (storeId: string, orderId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/invoices/orders/${orderId}`),
  previewInvoice: (storeId: string, orderId: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/invoices/orders/${orderId}/preview`,
    ),
  issue: (storeId: string, orderId: string, previewHash: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/invoices/orders/${orderId}/issue`,
      {
        method: "POST",
        body: JSON.stringify({
          confirmation: true,
          preview_hash: previewHash,
        }),
      },
    ),
  previewRegularization: (storeId: string, orderId: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/invoices/orders/${orderId}/regularization-preview`,
    ),
  confirmRegularization: (
    storeId: string,
    orderId: string,
    input: JsonRecord,
  ) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/invoices/orders/${orderId}/regularize`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  createCreditNote: (storeId: string, invoiceId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/invoices/${invoiceId}/credit-notes`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  invoicePdf: (storeId: string, invoiceId: string) =>
    apiRequestBlob(`stores/${storeId}/invoices/${invoiceId}/pdf`),
  creditNotePdf: (storeId: string, creditNoteId: string) =>
    apiRequestBlob(
      `stores/${storeId}/invoices/credit-notes/${creditNoteId}/pdf`,
    ),
};
