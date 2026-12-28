"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import FrameAdvisorChat from "./Chat";
import { isSellerWorkspaceRoute } from "@/app/lib/stock-routes";

export default function FloatingAdvisor() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);

  useEffect(() => {
    const openAdvisor = () => setOpen(true);
    window.addEventListener("lunetty-open-advisor", openAdvisor);
    return () => window.removeEventListener("lunetty-open-advisor", openAdvisor);
  }, []);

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

  if (isSellerWorkspaceRoute(pathname)) return null;

  return (
    <>
      <div
        id="floating-advisor-panel"
        aria-hidden={!open}
        className={`fixed inset-0 z-[70] w-full sm:inset-auto sm:bottom-24 sm:right-6 sm:w-[min(420px,calc(100vw-3rem))] ${
          open ? "" : "hidden"
        }`}
      >
        <div
          role="dialog"
          aria-label="Conseiller IA Lunetty"
          aria-modal="true"
          className="h-full overflow-hidden border border-line bg-background shadow-[0_24px_80px_-28px_rgba(36,31,25,0.5)] sm:h-[min(80vh,680px)] sm:rounded-2xl"
        >
          <FrameAdvisorChat compact onClose={() => setOpen(false)} />
        </div>
      </div>

      <button
        type="button"
        aria-label={open ? "Fermer le conseiller optique" : "Ouvrir le conseiller optique"}
        aria-controls="floating-advisor-panel"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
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
        className={`launcher group fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-[69] inline-flex h-14 items-center overflow-hidden rounded-full border border-[#c9a45c]/75 bg-[#1c1917]/95 text-[#fbfaf7] shadow-[0_8px_28px_rgba(28,25,23,0.28)] backdrop-blur-xl transition-[width,padding,background-color,box-shadow] duration-200 hover:border-[#e0c47e] hover:shadow-[0_10px_32px_rgba(28,25,23,0.36)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c9a45c] motion-reduce:transition-none dark:border-[#d7b76d]/80 dark:bg-[#1c1917]/95 sm:bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] ${
          open || collapsed
            ? "w-14 justify-center px-0"
            : "w-[min(15rem,calc(100vw-2rem))] justify-start gap-3 pl-3 pr-5"
        }`}
      >
        {open ? (
          <X aria-hidden="true" className="h-6 w-6 shrink-0" />
        ) : (
          <>
            <svg
              viewBox="0 0 40 40"
              className="h-8 w-8 shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <clipPath id="advisor-lens-clip">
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
              <g clipPath="url(#advisor-lens-clip)">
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
              className={`label whitespace-nowrap text-[15px] font-semibold tracking-[-0.01em] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${
                collapsed ? "w-0 -translate-x-1 overflow-hidden opacity-0" : "translate-x-0 opacity-100"
              }`}
            >
              Trouver ma monture
            </span>
          </>
        )}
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
