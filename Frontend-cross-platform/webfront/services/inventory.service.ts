import { apiRequest, apiRequestBlob, JsonRecord, queryString } from "./api";
import type {
  FrameImageUploadInput,
  FrameImageUploadResult,
} from "./catalogue.service";
import type { Page } from "./users.service";

export interface InventoryFilters {
  q?: string;
  type?: string;
  emplacementId?: string;
  tri?: "pertinence" | "marque" | "modele" | "stock" | "prix" | "date";
  ordre?: "asc" | "desc";
  taille?: number;
  type_article?: string;
  marque?: string;
  couleur?: string;
  publicCible?: "FEMME" | "HOMME" | "MIXTE" | "ENFANT";
  etat?: "OK" | "STOCK_BAS" | "RUPTURE";
  recherche?: string;
}

export const inventoryService = {
  list: (
    storeId: string,
    page = 1,
    locationId?: string,
    filters: InventoryFilters = {},
    signal?: AbortSignal,
  ) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/inventory${queryString({
        page,
        limit: 20,
        ...(locationId ? { locationId } : {}),
        ...filters,
      })}`,
      { signal },
    ),
  exportCsv: (storeId: string, filters: InventoryFilters = {}) =>
    apiRequestBlob(
      `stores/${storeId}/inventory/export.csv${queryString({
        type_article: filters.type_article,
        marque: filters.marque,
        etat: filters.etat,
        recherche: filters.recherche,
      })}`,
    ),
  summary: (storeId: string) =>
    apiRequest<{
      references: number;
      unites: number;
      reservees: number;
      valeur_achat: string;
      valeur_vente: string;
      stock_bas: number;
      ruptures: number;
      devise: string;
    }>(`stores/${storeId}/inventory/resume`),
  suggestions: (
    storeId: string,
    input: {
      champ: "marque" | "modele" | "couleur";
      q?: string;
      marque?: string;
      reference?: string;
    },
  ) =>
    apiRequest<{
      suggestions: string[];
      propositionCatalogue: {
        modele: string | null;
        couleur: string | null;
        code_couleur: string | null;
      } | null;
    }>(
      `stores/${storeId}/inventory/suggestions${queryString(input)}`,
    ),
  findByBarcode: (storeId: string, ean: string) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/inventory/par-code-barres/${encodeURIComponent(ean)}`,
    ),
  findDuplicate: (
    storeId: string,
    input: { marque: string; reference: string; couleur?: string },
  ) =>
    apiRequest<JsonRecord | null>(
      `stores/${storeId}/inventory/duplicate${queryString(input)}`,
    ),
  importCsv: (storeId: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest<{ created: number; updated: number }>(
      `stores/${storeId}/inventory/import.csv`,
      { method: "POST", body: formData },
    );
  },
  find: (storeId: string, stockId: string) =>
    apiRequest<JsonRecord>(`stores/${storeId}/inventory/${stockId}`),
  create: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/inventory`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  scanReference: async (storeId: string, image: File) => {
    const formData = new FormData();
    formData.append("image", await resizeReferenceImage(image));
    const result = await apiRequest<{
      reference: { reference_brute: string };
    }>(`stores/${storeId}/inventory/scan-reference`, {
      method: "POST",
      body: formData,
    });
    return result.reference.reference_brute;
  },
  uploadFrameImage: (
    storeId: string,
    image: File,
    input: FrameImageUploadInput,
  ) => {
    const formData = new FormData();
    formData.append("image", image);
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined) formData.append(key, String(value));
    }
    return apiRequest<FrameImageUploadResult>(
      `stores/${storeId}/inventory/frame-images`,
      { method: "POST", body: formData },
    );
  },
  readFrameImage: (storeId: string, imageId: string) =>
    apiRequestBlob(
      `stores/${storeId}/inventory/frame-images/${encodeURIComponent(imageId)}/image`,
    ),
  deleteFrameImage: (storeId: string, imageId: string) =>
    apiRequest<{ success: boolean }>(
      `stores/${storeId}/inventory/frame-images/${encodeURIComponent(imageId)}`,
      { method: "DELETE" },
    ),
  update: (storeId: string, stockId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/inventory/${stockId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  movements: (storeId: string, stockId: string, page = 1) =>
    apiRequest<Page<JsonRecord>>(
      `stores/${storeId}/inventory/${stockId}/movements${queryString({
        page,
        limit: 20,
      })}`,
    ),
  createMovement: (storeId: string, stockId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/inventory/${stockId}/movements`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  receive: (storeId: string, stockId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/inventory/${stockId}/receipt`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  adjust: (storeId: string, stockId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/inventory/${stockId}/adjustment`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  damage: (storeId: string, stockId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(
      `stores/${storeId}/inventory/${stockId}/damage`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  transfer: (storeId: string, input: JsonRecord) =>
    apiRequest<JsonRecord>(`stores/${storeId}/inventory/transfer`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
};

async function resizeReferenceImage(image: File): Promise<File> {
    if (typeof createImageBitmap !== "function") return image;

    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(image);
    } catch {
      return image;
    }

    try {
      const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Impossible de préparer la photo.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result
              ? resolve(result)
              : reject(new Error("Impossible de préparer la photo.")),
          "image/jpeg",
          0.92,
        );
      });
      return new File([blob], "capture.jpg", { type: "image/jpeg" });
    } finally {
      bitmap.close();
    }
}
