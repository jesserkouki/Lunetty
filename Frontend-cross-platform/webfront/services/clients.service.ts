import { apiRequest, apiRequestBlob, JsonRecord, queryString } from "./api";
import type { Page } from "./users.service";

export type ClientPrescription = {
  id: string;
  titre: string | null;
  prescrit_le: string | null;
  expire_le: string | null;
  notes: string | null;
  nom_fichier: string | null;
  type_fichier: string | null;
  est_active: boolean;
  document_present: boolean;
};

export const clientsService = {
  storeList: (storeId: string, page = 1, filters: { q?: string; source?: string } = {}) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/clients${queryString({ page, limit: 20, ...filters })}`,
    ),
  storeDetail: (storeId: string, clientId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/clients/${clientId}`),
  createStoreClient: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/clients`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateStoreClient: (storeId: string, clientId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/clients/${clientId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  removeStoreClient: (storeId: string, clientId: string) =>
    apiRequest<{ success: boolean }>(
      `stores/${storeId}/clients/${clientId}`,
      { method: "DELETE" },
    ),
  importStoreClients: (storeId: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiRequest<{
      created: number;
      duplicates: Array<{ ligne: number; client: JsonRecord | null }>;
      invalides: Array<{ ligne: number; raison: string }>;
    }>(`stores/${storeId}/clients/import.csv`, { method: "POST", body });
  },
  storePrescriptions: (storeId: string, clientId: string) =>
    apiRequest<JsonRecord[]>(
      `stores/${storeId}/clients/${clientId}/ordonnances`,
    ),
  createStorePrescription: (
    storeId: string,
    clientId: string,
    input: JsonRecord,
  ) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/clients/${clientId}/ordonnances`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  updateStorePrescription: (
    storeId: string,
    clientId: string,
    prescriptionId: string,
    input: JsonRecord,
  ) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/clients/${clientId}/ordonnances/${prescriptionId}`,
      { method: "PATCH", body: JSON.stringify(input) },
    ),
  removeStorePrescription: (
    storeId: string,
    clientId: string,
    prescriptionId: string,
  ) =>
    apiRequest<{ success: boolean }>(
      `stores/${storeId}/clients/${clientId}/ordonnances/${prescriptionId}`,
      { method: "DELETE" },
    ),
  linkStoreAccount: (storeId: string, clientId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/clients/${clientId}/link`, {
      method: "POST",
      body: JSON.stringify({ consentement_explicite: true }),
    }),
  exportStoreClient: (storeId: string, clientId: string) =>
    apiRequestBlob(`stores/${storeId}/clients/${clientId}/export`),
  me: () => apiRequest<JsonRecord>("clients/me"),
  updateMe: (input: JsonRecord) =>
    apiRequest<JsonRecord>("clients/me", { method: "PATCH", body: JSON.stringify(input) }),
  prescriptions: () => apiRequest<ClientPrescription[]>("clients/me/prescriptions"),
  createPrescription: (input: JsonRecord) =>
    apiRequest<JsonRecord>("clients/me/prescriptions", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  uploadPrescription: (
    file: File,
    input: {
      titre?: string;
      prescrit_le?: string;
      expire_le?: string;
      notes?: string;
      est_active?: boolean;
    },
  ) => {
    const body = new FormData();
    body.append("file", file);
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined) body.append(key, String(value));
    }
    return apiRequest<JsonRecord>("clients/me/prescriptions/upload", {
      method: "POST",
      body,
    });
  },
  replacePrescriptionFile: (id: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiRequest<JsonRecord>(`clients/me/prescriptions/${id}/file`, {
      method: "POST",
      body,
    });
  },
  updatePrescription: (id: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`clients/me/prescriptions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  prescriptionFile: (id: string) =>
    apiRequestBlob(`clients/me/prescriptions/${id}/file`),
  removePrescription: (id: string) =>
    apiRequest<JsonRecord>(`clients/me/prescriptions/${id}`, { method: "DELETE" }),
};
