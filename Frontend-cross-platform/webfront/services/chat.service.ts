import { apiRequest, type JsonRecord } from "./api";

export const chatService = {
  forOrder: (orderId: string) =>
    apiRequest<JsonRecord>(`chat/orders/${orderId}/conversation`, { method: "POST" }),
  conversations: () => apiRequest<JsonRecord[]>("chat/conversations"),
  conversation: (id: string) => apiRequest<JsonRecord>(`chat/conversations/${id}`),
  markRead: (id: string) =>
    apiRequest<JsonRecord>(`chat/conversations/${id}/read`, { method: "POST" }),
  send: (id: string, contenu: string) =>
    apiRequest<JsonRecord>(`chat/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ contenu }),
    }),
  attach: (id: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiRequest<JsonRecord>(`chat/conversations/${id}/attachments`, {
      method: "POST",
      body,
    });
  },
};
