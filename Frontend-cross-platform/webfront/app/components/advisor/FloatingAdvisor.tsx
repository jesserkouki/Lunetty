"use client";

import { useState } from "react";
import { Bot, X } from "lucide-react";
import FrameAdvisorChat from "./Chat";

export default function FloatingAdvisor() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div
        id="floating-advisor-panel"
        aria-hidden={!open}
        className={`fixed bottom-[5.75rem] right-24 z-[70] w-[min(28rem,calc(100vw-7rem))] sm:bottom-24 sm:right-24 ${
          open ? "" : "hidden"
        }`}
      >
        <div
          role="dialog"
          aria-label="Conseiller IA Lunetty"
          className="overflow-hidden rounded-2xl border border-line bg-background shadow-[0_24px_80px_-28px_rgba(36,31,25,0.5)]"
        >
          <FrameAdvisorChat compact onClose={() => setOpen(false)} />
        </div>
      </div>

      <div className="fixed bottom-4 right-24 z-[71] flex items-center gap-3 sm:bottom-6 sm:right-24">
        {!open && (
          <span className="rounded-full border border-line bg-background px-4 py-2 text-sm font-semibold text-foreground shadow-lg">
            besoin d&apos;aide ?
          </span>
        )}
        <button
          type="button"
          aria-label={open ? "Fermer le conseiller IA" : "Ouvrir le conseiller IA"}
          aria-controls="floating-advisor-panel"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className="grid h-14 w-14 place-items-center rounded-full bg-[#241f19] text-white shadow-xl transition hover:bg-[#806334] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#806334]"
        >
          {open ? (
            <X aria-hidden="true" className="h-6 w-6" />
          ) : (
            <Bot
              aria-hidden="true"
              className="lunetty-advisor-robot-wave h-7 w-7"
            />
          )}
        </button>
      </div>
    </>
  );
}
