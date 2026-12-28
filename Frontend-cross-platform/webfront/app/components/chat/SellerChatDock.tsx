"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { chatService } from "@/services/chat.service";
import type { JsonRecord } from "@/services/api";
import { isSellerWorkspaceRoute } from "@/app/lib/stock-routes";

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

export default function SellerChatDock() {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<JsonRecord[]>([]);
  const [activeId, setActiveId] = useState("");
  const [detail, setDetail] = useState<JsonRecord | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    try {
      setConversations(await chatService.conversations());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de charger les discussions.");
    }
  };

  useEffect(() => {
    if (
      status !== "authenticated" ||
      user?.doit_changer_mot_de_passe ||
      pathname === "/change-password" ||
      isSellerWorkspaceRoute(pathname) ||
      (user?.accountType !== "VENDEUR" && user?.accountType !== "OPTICIAN")
    ) return;
    const initialLoad = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(interval);
  }, [pathname, status, user?.accountType, user?.doit_changer_mot_de_passe]);

  useEffect(() => {
    if (!activeId) return;
    void chatService.markRead(activeId).then(() => {
      setConversations((current) =>
        current.map((conversation) =>
          text(conversation.id) === activeId
            ? { ...conversation, unreadCount: 0 }
            : conversation,
        ),
      );
    });
    chatService
      .conversation(activeId)
      .then(setDetail)
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : "Impossible d’ouvrir la discussion."),
      );
  }, [activeId]);

  const unreadTotal = conversations.reduce(
    (total, conversation) =>
      total + (typeof conversation.unreadCount === "number" ? conversation.unreadCount : 0),
    0,
  );

  const messages = useMemo(() => {
    const value = detail?.messages;
    return Array.isArray(value)
      ? value.map(record).filter((item): item is JsonRecord => Boolean(item))
      : [];
  }, [detail]);

  const send = async () => {
    if (!activeId || !draft.trim()) return;
    try {
      await chatService.send(activeId, draft.trim());
      setDraft("");
      setDetail(await chatService.conversation(activeId));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le message n’a pas pu être envoyé.");
    }
  };

  const attach = async (file?: File) => {
    if (!activeId || !file) return;
    if (
      !["image/jpeg", "image/png", "application/pdf"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setError("Format non accepté ou fichier trop lourd. Utilisez un JPG, PNG ou PDF de 5 Mo maximum.");
      return;
    }
    try {
      await chatService.attach(activeId, file);
      setDetail(await chatService.conversation(activeId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le fichier n’a pas pu être envoyé.");
    }
  };

  if (
    status !== "authenticated" ||
    user?.doit_changer_mot_de_passe ||
    pathname === "/change-password" ||
    isSellerWorkspaceRoute(pathname) ||
    (user?.accountType !== "VENDEUR" && user?.accountType !== "OPTICIAN")
  ) return null;

  const order = record(detail?.commande);
  const client = record(detail?.client);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-5 right-5 z-[60] grid h-14 w-14 place-items-center rounded-full bg-[#241f19] text-xl text-white shadow-lg"
        aria-label="Ouvrir les messages clients"
      >
        💬
        {unreadTotal > 0 && (
          <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-red-600 px-1 text-xs font-bold text-white">
            {unreadTotal > 99 ? "99+" : unreadTotal}
          </span>
        )}
      </button>
      {open && (
        <aside className="fixed bottom-24 right-5 z-[60] grid h-[560px] w-[min(760px,calc(100vw-40px))] grid-cols-[240px_1fr] overflow-hidden rounded-2xl border border-black/15 bg-white text-[#241f19] shadow-2xl" aria-label="Messages clients">
          <div className="border-r border-black/10">
            <header className="border-b border-black/10 p-4">
              <p className="text-xl font-semibold text-[#241f19]">Messages clients</p>
            </header>
            <div className="max-h-[500px] overflow-auto">
              {conversations.map((conversation) => {
                const conversationOrder = record(conversation.commande);
                const conversationClient = record(conversation.client);
                return (
                  <button
                    key={text(conversation.id)}
                    type="button"
                    onClick={() => setActiveId(text(conversation.id))}
                    className="w-full border-b border-black/10 p-3 text-left text-[#241f19] hover:bg-[#f7f4ed]"
                  >
                    <strong className="block text-base">
                      {text(conversationClient?.prenom)} {text(conversationClient?.nom)}
                    </strong>
                    <span className="text-sm text-black/65">
                      Commande n° {text(conversationOrder?.numero_commande)}
                    </span>
                    {typeof conversation.unreadCount === "number" && conversation.unreadCount > 0 && (
                      <span className="float-right rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
                        {conversation.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
              {conversations.length === 0 && (
                <p className="p-4 text-sm text-black/65">Aucune discussion pour le moment.</p>
              )}
            </div>
          </div>
          <section className="flex min-h-0 flex-col">
            {!activeId ? (
              <div className="grid flex-1 place-items-center p-6 text-center text-base text-black/65">
                Sélectionnez une discussion.
              </div>
            ) : (
              <>
                <header className="border-b border-black/10 p-4">
                  <p className="text-xl font-semibold text-[#241f19]">
                    {text(client?.prenom)} {text(client?.nom)}
                  </p>
                  <p className="mt-1 text-sm text-black/65">
                    Commande n° {text(order?.numero_commande)} · {text(order?.statut)}
                  </p>
                </header>
                <div className="flex-1 space-y-3 overflow-auto p-4">
                  {messages.map((message) => {
                    const auteur = record(message.auteur);
                    const senderId = text(auteur?.id);
                    const senderName = [text(auteur?.prenom), text(auteur?.nom)].filter(Boolean).join(" ");
                    const isMine = senderId === text(user?.id);
                    return (
                      <div key={text(message.id)} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[82%] ${isMine ? "text-right" : "text-left"}`}>
                          <p className="mb-1 text-xs font-semibold text-black/60">{senderName || (isMine ? "Vous" : "Client")}</p>
                          <div className={`rounded-2xl px-3 py-2 text-left text-base leading-6 ${isMine ? "rounded-br-sm bg-[#241f19] text-white" : "rounded-bl-sm bg-[#f1eee7] text-[#241f19]"}`}>
                            {text(message.contenu)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {error && <p role="alert" className="px-4 text-xs text-red-700">{error}</p>}
                <div className="flex gap-2 border-t border-black/10 p-3">
                  <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Écrivez votre réponse…"
                    className="min-w-0 flex-1 rounded-full border border-black/15 px-4 text-base text-[#241f19]"
                  />
                  <button type="button" onClick={() => void send()} className="rounded-full bg-[#241f19] px-4 text-base font-semibold text-white">
                    Envoyer
                  </button>
                </div>
                <label className="cursor-pointer border-t border-black/10 px-4 py-2 text-sm font-semibold text-[#8b6a36]">
                  Joindre un fichier
                  <input type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" onChange={(event) => { void attach(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
                </label>
              </>
            )}
          </section>
        </aside>
      )}
    </>
  );
}
