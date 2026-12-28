"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { isSellerWorkspaceRoute } from "@/app/lib/stock-routes";
import styles from "@/app/components/advisor/advisor.module.css";
import ClientChatDock from "./ClientChatDock";
import SellerChatDock from "./SellerChatDock";
import FloatingAdvisor from "../advisor/FloatingAdvisor";

type ActivePanel = "messages" | "advisor";

function AdvisorLaunchButton({ onClick }: { onClick: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);

  useEffect(() => {
    let previousY = window.scrollY;
    const onScroll = () => {
      const currentY = window.scrollY;
      if (currentY < 120 || currentY < previousY) {
        setCollapsed(false);
      } else if (
        currentY > previousY &&
        !hoveredRef.current &&
        !focusedRef.current
      ) {
        setCollapsed(true);
      }
      previousY = currentY;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label="Ouvrir le conseiller optique"
        onMouseEnter={() => {
          hoveredRef.current = true;
          setCollapsed(false);
        }}
        onMouseLeave={() => {
          hoveredRef.current = false;
        }}
        onFocus={() => {
          focusedRef.current = true;
          setCollapsed(false);
        }}
        onBlur={() => {
          focusedRef.current = false;
        }}
        className={`launcher group inline-flex min-h-12 items-center overflow-hidden rounded-full border border-accent/70 bg-[#1c1917]/95 text-[#fbfaf7] shadow-[0_8px_28px_rgba(28,25,23,0.28)] backdrop-blur-xl transition-[width,padding,box-shadow] duration-200 hover:border-[#e0c47e] hover:shadow-[0_10px_32px_rgba(28,25,23,0.36)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent motion-reduce:transition-none dark:border-[#d7b76d]/80 ${
          collapsed
            ? "w-12 justify-center px-0"
            : "w-[min(15rem,calc(100vw-2rem))] justify-start gap-3 px-5"
        }`}
      >
        <svg
          viewBox="0 0 40 40"
          className="h-7 w-7 shrink-0"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <clipPath id="dock-advisor-lens-clip">
              <rect x="4" y="13" width="13" height="11" rx="5" />
              <rect x="23" y="13" width="13" height="11" rx="5" />
            </clipPath>
          </defs>
          <path
            d="M4 16.5c0-2 1.6-3.5 3.5-3.5h6c2 0 3.5 1.5 3.5 3.5v3c0 2.5-1.6 4.5-4 4.5H8c-2.4 0-4-2-4-4.5v-3Zm19 0c0-2 1.6-3.5 3.5-3.5h6c2 0 3.5 1.5 3.5 3.5v3c0 2.5-1.6 4.5-4 4.5h-5c-2.4 0-4-2-4-4.5v-3ZM17 17.5c1.7-1.4 4.3-1.4 6 0M3.5 16 1 14m36 2 2.5-2"
            stroke="#d7b76d"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g clipPath="url(#dock-advisor-lens-clip)">
            <path
              className="lensReflection"
              d="m3 25 10-15 4 2-10 15zM22 25l10-15 4 2-10 15z"
              fill="#fbfaf7"
              fillOpacity=".85"
            />
          </g>
          <path
            d="M32 3.5v5m-2.5-2.5h5m-1 6v2m-1-1h2"
            stroke="#e0c47e"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span
          aria-hidden={collapsed}
          className={`label whitespace-nowrap text-sm font-semibold transition-[opacity,transform] duration-200 motion-reduce:transition-none ${
            collapsed
              ? "w-0 -translate-x-1 overflow-hidden opacity-0"
              : "translate-x-0 opacity-100"
          }`}
        >
          Trouver ma monture
        </span>
      </button>
      <style jsx>{`
        @keyframes lens-reflection {
          from {
            opacity: 0;
            transform: translateX(-17px);
          }
          20% {
            opacity: 0.9;
          }
          to {
            opacity: 0;
            transform: translateX(25px);
          }
        }

        .launcher:hover .lensReflection,
        .launcher:focus-visible .lensReflection {
          animation: lens-reflection 650ms ease-out 1 both;
        }

        @media (prefers-reduced-motion: reduce) {
          .launcher,
          .label,
          .lensReflection {
            animation: none !important;
            transition: none !important;
          }
        }
      `}</style>
    </>
  );
}

export default function ChatDockLayout() {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [advisorOpen, setAdvisorOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<ActivePanel>("messages");
  const [unreadCount, setUnreadCount] = useState(0);

  const mustChangePassword = Boolean(user?.doit_changer_mot_de_passe);
  const clientMessagesAvailable =
    status === "authenticated" &&
    !mustChangePassword &&
    pathname !== "/change-password" &&
    user?.accountType === "CLIENT";
  const sellerMessagesAvailable =
    status === "authenticated" &&
    !mustChangePassword &&
    pathname !== "/change-password" &&
    !isSellerWorkspaceRoute(pathname) &&
    (user?.accountType === "VENDEUR" || user?.accountType === "OPTICIAN");
  const messagesAvailable = clientMessagesAvailable || sellerMessagesAvailable;
  const advisorAvailable = !isSellerWorkspaceRoute(pathname);
  const hasOpenPanel =
    (messagesAvailable && messagesOpen) || (advisorAvailable && advisorOpen);

  const openMessages = useCallback(() => {
    setMessagesOpen(true);
    setActivePanel("messages");
  }, []);

  const openAdvisor = useCallback(() => {
    setAdvisorOpen(true);
    setActivePanel("advisor");
  }, []);

  const closeMessages = useCallback(() => {
    setMessagesOpen(false);
    if (advisorOpen) setActivePanel("advisor");
  }, [advisorOpen]);

  const closeAdvisor = useCallback(() => {
    setAdvisorOpen(false);
    if (messagesOpen) setActivePanel("messages");
  }, [messagesOpen]);

  const selectTab = (panel: ActivePanel) => {
    setActivePanel(panel);
    if (panel === "messages") setMessagesOpen(true);
    else setAdvisorOpen(true);
  };

  useEffect(() => {
    if (!advisorAvailable) return;
    window.addEventListener("lunetty-open-advisor", openAdvisor);
    return () => window.removeEventListener("lunetty-open-advisor", openAdvisor);
  }, [advisorAvailable, openAdvisor]);

  const panelOpenClasses =
    "fixed z-[80] flex flex-col overflow-hidden bg-background text-foreground shadow-[0_20px_64px_-28px_rgba(28,25,23,0.35)] max-[639px]:inset-0 max-[639px]:h-[100dvh] max-[639px]:w-full max-[639px]:rounded-none sm:bottom-24 sm:right-6 sm:h-[min(640px,calc(100dvh-180px))] sm:w-[min(560px,calc(100vw-48px))] sm:rounded-[20px] lg:w-[min(956px,calc(100vw-48px))] lg:flex-row lg:items-end lg:justify-end lg:gap-4 lg:overflow-visible lg:bg-transparent lg:shadow-none";

  if (!messagesAvailable && !advisorAvailable) return null;

  return (
    <div
      className={`${styles.advisorTheme} ${
        hasOpenPanel
          ? panelOpenClasses
          : "fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-[80] flex flex-col items-end gap-2 sm:bottom-24 sm:right-6 sm:flex-row sm:items-center sm:gap-3"
      }`}
    >
      {hasOpenPanel && messagesAvailable && advisorAvailable && (
        <nav role="tablist" className="flex h-12 shrink-0 border-b border-line bg-background/95 px-2 backdrop-blur-md lg:hidden" aria-label="Panneaux de discussion">
          <button
            type="button"
            id="chat-dock-tab-messages"
            onClick={() => selectTab("messages")}
            aria-selected={activePanel === "messages"}
            aria-controls="chat-dock-panel-messages"
            role="tab"
            className={`min-h-11 flex-1 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent motion-reduce:transition-none ${
              activePanel === "messages"
                ? "border-accent text-foreground"
                : "border-transparent text-muted"
            }`}
          >
            Messages
          </button>
          <button
            type="button"
            id="chat-dock-tab-advisor"
            onClick={() => selectTab("advisor")}
            aria-selected={activePanel === "advisor"}
            aria-controls="chat-dock-panel-advisor"
            role="tab"
            className={`min-h-11 flex-1 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent motion-reduce:transition-none ${
              activePanel === "advisor"
                ? "border-accent text-foreground"
                : "border-transparent text-muted"
            }`}
          >
            Conseiller
          </button>
        </nav>
      )}

      <div
        className={`${
          hasOpenPanel
            ? "flex min-h-0 min-w-0 flex-1 gap-4 lg:contents"
            : "hidden"
        }`}
      >
        {hasOpenPanel && messagesAvailable && !messagesOpen && (
          <button
            type="button"
            onClick={openMessages}
            aria-label="Ouvrir les messages clients"
            className="hidden min-h-12 items-center gap-2 rounded-full border border-accent/70 bg-foreground px-4 text-sm font-semibold text-background shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent lg:inline-flex"
          >
            <MessageCircle aria-hidden="true" className="h-4 w-4" />
            Messages clients
          </button>
        )}
        {hasOpenPanel && advisorAvailable && !advisorOpen && (
          <div className="hidden lg:block">
            <AdvisorLaunchButton onClick={openAdvisor} />
          </div>
        )}
        {messagesAvailable && (
          <div
            id="chat-dock-panel-messages"
            role={advisorAvailable ? "tabpanel" : "region"}
            aria-labelledby={advisorAvailable ? "chat-dock-tab-messages" : undefined}
            aria-label={advisorAvailable ? undefined : "Messages clients"}
            className={`h-full min-h-0 min-w-0 flex-1 lg:max-w-[560px] ${
              messagesOpen
                ? activePanel === "messages"
                  ? "flex"
                  : "hidden lg:flex"
                : "hidden"
            }`}
          >
            {clientMessagesAvailable ? (
              <ClientChatDock
                open={messagesOpen}
                onOpen={openMessages}
                onClose={closeMessages}
                onUnreadCountChange={setUnreadCount}
              />
            ) : (
              <SellerChatDock
                open={messagesOpen}
                onClose={closeMessages}
                onUnreadCountChange={setUnreadCount}
              />
            )}
          </div>
        )}
        {advisorAvailable && (
          <div
            id="chat-dock-panel-advisor"
            role={messagesAvailable ? "tabpanel" : "region"}
            aria-labelledby={messagesAvailable ? "chat-dock-tab-advisor" : undefined}
            aria-label={messagesAvailable ? undefined : "Conseiller optique"}
            className={`h-full min-h-0 min-w-0 flex-1 lg:w-[380px] lg:flex-none ${
              advisorOpen
                ? activePanel === "advisor"
                  ? "flex"
                  : "hidden lg:flex"
                : "hidden"
            }`}
          >
            <FloatingAdvisor onClose={closeAdvisor} />
          </div>
        )}
      </div>

      {!hasOpenPanel && (
        <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-3">
          {messagesAvailable && (
            <button
              type="button"
              onClick={openMessages}
              aria-label="Ouvrir les messages clients"
              className="inline-flex min-h-12 items-center gap-2 rounded-full border border-accent/70 bg-foreground px-5 text-sm font-semibold text-background shadow-lg transition hover:border-accent hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent motion-reduce:transition-none"
            >
              <MessageCircle aria-hidden="true" className="h-4 w-4" />
              <span>Messages clients</span>
              {unreadCount > 0 && (
                <span className="grid min-h-6 min-w-6 place-items-center rounded-full bg-red-700 px-1 text-xs font-bold text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
          )}
          {advisorAvailable && (
            <AdvisorLaunchButton onClick={openAdvisor} />
          )}
        </div>
      )}
    </div>
  );
}
