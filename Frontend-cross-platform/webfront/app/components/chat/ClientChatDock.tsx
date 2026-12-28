"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Glasses, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { chatService } from "@/services/chat.service";
import type { JsonRecord } from "@/services/api";

type ClientChatDockProps = {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onUnreadCountChange: (count: number) => void;
};

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

export default function ClientChatDock({
  open,
  onOpen,
  onClose,
  onUnreadCountChange,
}: ClientChatDockProps) {
  const { status, user } = useAuth();
  const pathname = usePathname();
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
      user?.accountType !== "CLIENT"
    ) return;
    void Promise.resolve().then(load);
    const interval = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(interval);
  }, [pathname, status, user?.accountType, user?.doit_changer_mot_de_passe]);

  useEffect(() => {
    const openChat = (event: Event) => {
      const conversationId = (event as CustomEvent<{ conversationId?: string }>).detail?.conversationId;
      onOpen();
      if (conversationId) setActiveId(conversationId);
    };
    window.addEventListener("lunetty-open-chat", openChat);
    return () => window.removeEventListener("lunetty-open-chat", openChat);
  }, [onOpen]);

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
    chatService.conversation(activeId)
      .then(setDetail)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Impossible d’ouvrir la discussion."));
  }, [activeId]);

  const unreadTotal = conversations.reduce(
    (total, conversation) =>
      total + (typeof conversation.unreadCount === "number" ? conversation.unreadCount : 0),
    0,
  );

  useEffect(() => {
    onUnreadCountChange(unreadTotal);
  }, [onUnreadCountChange, unreadTotal]);

  const messages = useMemo(() => {
    const value = detail?.messages;
    return Array.isArray(value) ? value.map(record).filter((item): item is JsonRecord => Boolean(item)) : [];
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
    user?.accountType !== "CLIENT"
  ) return null;
  const store = record(detail?.magasin);
  const order = record(detail?.commande);

  if (!open) return null;

  return (
        <aside className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[20px] border border-line bg-background text-foreground shadow-[0_20px_64px_-28px_rgba(28,25,23,0.35)] max-[639px]:rounded-none" aria-label="Discussions avec les vendeurs">
          <header className="flex shrink-0 items-center gap-3 border-b border-line bg-background/90 px-4 py-3 backdrop-blur-md">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-accent/30 bg-accent/10 text-accent">
              <Glasses aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{activeId ? `Discussion avec ${text(store?.nom)}` : "Mes discussions"}</p>
              <p className="flex items-center gap-2 text-xs text-muted">
                <span className="h-2 w-2 rounded-full bg-emerald-700" aria-hidden="true" />
                En ligne
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Fermer les messages" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line transition hover:border-accent hover:bg-accent/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none">
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </header>
          {activeId && <p className="shrink-0 border-b border-line px-4 py-2 text-sm text-muted">Commande n° {text(order?.numero_commande)} · {text(order?.statut)}</p>}
          {!activeId ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {conversations.length === 0 ? <p className="p-3 text-sm text-muted">Aucune discussion pour le moment.</p> : conversations.map((conversation) => {
                const conversationOrder = record(conversation.commande);
                const conversationStore = record(conversation.magasin);
                return (
                  <button key={text(conversation.id)} type="button" onClick={() => setActiveId(text(conversation.id))} className="min-h-14 w-full rounded-xl p-3 text-left text-foreground transition hover:bg-accent/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent motion-reduce:transition-none">
                        <strong className="block text-base">{text(conversationStore?.nom)}</strong>
                        <span className="text-sm text-muted">Commande n° {text(conversationOrder?.numero_commande)}</span>
                        {typeof conversation.unreadCount === "number" && conversation.unreadCount > 0 && (
                          <span className="float-right rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{conversation.unreadCount}</span>
                        )}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <button type="button" onClick={() => { setActiveId(""); setDetail(null); }} className="min-h-11 shrink-0 px-4 text-left text-sm font-semibold text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent">← Mes discussions</button>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                <p className="rounded-xl border border-accent/20 bg-accent/5 p-3 text-sm leading-6 text-foreground">Pour votre sécurité, ne communiquez jamais vos informations de carte bancaire ou vos codes. Les coordonnées bancaires officielles figurent uniquement sur la page de paiement de votre commande.</p>
                {messages.length === 0 ? <p className="text-base leading-6 text-muted">Aucun message pour le moment. Écrivez-nous, nous sommes là pour vous aider.</p> : messages.map((message) => {
                  const auteur = record(message.auteur);
                  const senderId = text(auteur?.id);
                  const senderName = [text(auteur?.prenom), text(auteur?.nom)].filter(Boolean).join(" ");
                  const isMine = senderId === text(user?.id);
                  return (
                    <div key={text(message.id)} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[82%] ${isMine ? "text-right" : "text-left"}`}>
                        <p className="mb-1 text-xs font-semibold text-muted">{senderName || (isMine ? "Vous" : "Vendeur")}</p>
                        <div className={`rounded-2xl px-3 py-2 text-left text-base leading-6 ${isMine ? "rounded-br-sm bg-foreground text-background" : "rounded-bl-sm border border-line bg-background text-foreground"}`}>
                          {text(message.contenu)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {error && <p role="alert" className="shrink-0 px-4 text-sm text-red-800 dark:text-red-200">{error}</p>}
              <div className="flex shrink-0 gap-2 border-t border-line p-3">
                <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Écrivez votre message…" className="min-w-0 min-h-11 flex-1 rounded-full border border-line bg-background px-4 text-base text-foreground placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20" />
                <button type="button" onClick={() => void send()} className="min-h-11 rounded-full bg-foreground px-4 text-base font-semibold text-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Envoyer</button>
              </div>
              <label className="min-h-11 shrink-0 cursor-pointer border-t border-line px-4 py-2 text-sm font-semibold text-accent">
                Joindre un fichier
                <input type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" onChange={(event) => { void attach(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
              </label>
            </>
          )}
        </aside>
  );
}
