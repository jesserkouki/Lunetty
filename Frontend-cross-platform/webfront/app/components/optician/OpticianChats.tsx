"use client";

import { useEffect, useState } from "react";
import { chatService } from "@/services/chat.service";
import type { JsonRecord } from "@/services/api";

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

export function OpticianChats() {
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
    const initialLoad = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => void load(), 15_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
    };
  }, []);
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
    chatService.conversation(activeId).then(setDetail).catch((cause) => setError(cause instanceof Error ? cause.message : "Impossible d’ouvrir la discussion."));
  }, [activeId]);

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
    if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type) || file.size > 5 * 1024 * 1024) {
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

  const messagesValue = detail?.messages;
  const messages = Array.isArray(messagesValue) ? messagesValue.map(record).filter((item): item is JsonRecord => Boolean(item)) : [];
  const order = record(detail?.commande);
  const client = record(detail?.client);
  const quickReplies = [
    ["Virement reçu", `Bonjour ${text(client?.prenom)}, nous avons bien reçu votre acompte. Votre commande n° ${text(order?.numero_commande)} passe en préparation.`],
    ["Virement non trouvé", `Bonjour ${text(client?.prenom)}, nous n'avons pas encore reçu votre virement. Pouvez-vous nous envoyer votre preuve de virement et vérifier que le numéro de commande figure dans le motif ?`],
    ["Commande prête", `Bonjour ${text(client?.prenom)}, votre commande n° ${text(order?.numero_commande)} est prête.`],
  ];

  return (
    <div className="grid min-h-[620px] overflow-hidden rounded-2xl border border-black/10 bg-white md:grid-cols-[280px_1fr]">
      <aside className="border-b border-black/10 md:border-b-0 md:border-r">
        <h2 className="p-4 font-semibold">Messages clients</h2>
        <div>
          {conversations.map((conversation) => {
            const conversationOrder = record(conversation.commande);
            const conversationClient = record(conversation.client);
            return (
              <button key={text(conversation.id)} type="button" onClick={() => setActiveId(text(conversation.id))} className="w-full border-t border-black/10 p-4 text-left hover:bg-[#f7f4ed]">
                <strong className="block text-sm">{text(conversationClient?.prenom)} {text(conversationClient?.nom)}</strong>
                <span className="text-xs text-black/55">Commande n° {text(conversationOrder?.numero_commande)}</span>
                {typeof conversation.unreadCount === "number" && conversation.unreadCount > 0 && (
                  <span className="float-right rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{conversation.unreadCount}</span>
                )}
              </button>
            );
          })}
        </div>
      </aside>
      <section className="flex min-h-[520px] flex-col">
        {!activeId ? (
          <div className="grid flex-1 place-items-center text-sm text-black/55">Sélectionnez une discussion.</div>
        ) : (
          <>
            <header className="border-b border-black/10 p-4">
              <strong>{text(client?.prenom)} {text(client?.nom)}</strong>
              <p className="text-xs text-black/55">Commande n° {text(order?.numero_commande)} · {text(order?.statut)}</p>
            </header>
            <div className="flex-1 space-y-3 overflow-auto p-4">
              {messages.map((message) => {
                const auteur = record(message.auteur);
                const senderId = text(auteur?.id);
                const senderName = [text(auteur?.prenom), text(auteur?.nom)].filter(Boolean).join(" ");
                const isMine = senderId === text(detail?.vendeur_id);
                return (
                  <div key={text(message.id)} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[82%] ${isMine ? "text-right" : "text-left"}`}>
                      <p className="mb-1 text-xs font-semibold text-black/60">{senderName || (isMine ? "Vous" : "Client")}</p>
                      <div className={`rounded-2xl px-3 py-2 text-left text-sm leading-6 ${isMine ? "rounded-br-sm bg-[#241f19] text-white" : "rounded-bl-sm bg-[#f1eee7] text-[#241f19]"}`}>
                        {text(message.contenu)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {error && <p role="alert" className="px-4 text-xs text-red-700">{error}</p>}
            <div className="flex gap-2 border-t border-black/10 p-3">
              <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Écrivez votre message…" className="min-w-0 flex-1 rounded-full border border-black/15 px-4 text-sm" />
              <button type="button" onClick={() => void send()} className="rounded-full bg-[#241f19] px-4 py-2 text-sm font-semibold text-white">Envoyer</button>
            </div>
            <div className="flex flex-wrap gap-2 px-3 pb-2">
              {quickReplies.map(([label, reply]) => (
                <button key={label} type="button" onClick={() => setDraft(reply)} className="rounded-full border border-black/15 px-3 py-1 text-xs">{label}</button>
              ))}
            </div>
            <label className="cursor-pointer border-t border-black/10 px-4 py-2 text-xs font-semibold text-[#8b6a36]">
              Joindre un fichier
              <input type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" onChange={(event) => { void attach(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
            </label>
          </>
        )}
      </section>
    </div>
  );
}
