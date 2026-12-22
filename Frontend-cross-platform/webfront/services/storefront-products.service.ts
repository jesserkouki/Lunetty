import { apiRequest, apiUrl, type JsonRecord } from "./api";

export type StorefrontProductMedia = {
  id: string;
  mimeType: string;
  url: string;
  order: number;
};

export type StorefrontProduct = {
  id: string;
  storeId: string;
  title: string;
  description: string;
  category: string;
  color: string | null;
  includesLenses: boolean;
  condition: string;
  price: number;
  originalPrice: number | null;
  currency: string;
  publishedAt: string;
  media: StorefrontProductMedia[];
};

export type CreateStorefrontProductInput = {
  title: string;
  description: string;
  category: string;
  includesLenses: boolean;
  color?: string;
  condition: string;
  price: number;
  originalPrice?: number;
  images: File[];
  video?: File;
};

export type UpdateStorefrontProductInput = {
  title?: string;
  description?: string;
  category?: string;
  includesLenses?: boolean;
  color?: string | null;
  condition?: string;
  price?: number;
  originalPrice?: number | null;
};

export const storefrontProductsService = {
  create: (storeId: string, input: CreateStorefrontProductInput) => {
    const body = new FormData();
    body.append("title", input.title);
    body.append("description", input.description);
    body.append("category", input.category);
    body.append("includesLenses", String(input.includesLenses));
    if (input.color) body.append("color", input.color);
    body.append("condition", input.condition);
    body.append("price", String(input.price));
    if (input.originalPrice !== undefined) {
      body.append("originalPrice", String(input.originalPrice));
    }
    for (const image of input.images) body.append("images", image);
    if (input.video) body.append("video", input.video);
    return apiRequest<JsonRecord>(
      `stores/${storeId}/showcase-products`,
      { method: "POST", body },
    );
  },
  update: (
    storeId: string,
    productId: string,
    input: UpdateStorefrontProductInput,
  ) =>
    apiRequest<StorefrontProduct>(
      `stores/${storeId}/showcase-products/${productId}`,
      { method: "PATCH", body: JSON.stringify(input) },
    ),
  remove: (storeId: string, productId: string) =>
    apiRequest<{ success: boolean }>(
      `stores/${storeId}/showcase-products/${productId}`,
      { method: "DELETE" },
    ),
  mediaUrl: (path: string) => apiUrl(path),
};
