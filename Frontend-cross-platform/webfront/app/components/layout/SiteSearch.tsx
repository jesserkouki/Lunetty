"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import SiteSearchResults from "./SiteSearchResults";

export default function SiteSearch({
  compact = false,
  guestWide = false,
  onResultSelect,
}: {
  compact?: boolean;
  guestWide?: boolean;
  onResultSelect?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const instanceId = useId();
  const inputId = `${instanceId}-input`;
  const hasQuery = Boolean(query.trim());

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={`relative ${
        compact ? "w-full" : guestWide ? "w-52 xl:w-60" : "w-40 xl:w-52"
      }`}
    >
      <form
        action="/recherche"
        method="get"
        className="flex items-center"
        onSubmit={(event) => {
          if (!query.trim()) {
            event.preventDefault();
            return;
          }
          setOpen(false);
          onResultSelect?.();
        }}
      >
        <label className="sr-only" htmlFor={inputId}>
          Rechercher un produit ou une boutique
        </label>
        <input
          id={inputId}
          ref={inputRef}
          name="q"
          type="text"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter") setOpen(true);
          }}
          placeholder="Produit, marque, boutique ou ville…"
          className={`min-w-0 flex-1 border border-r-0 border-stone-300 bg-white px-3 text-sm text-[#241f19] outline-none placeholder:text-stone-500 focus:border-[#806334] focus:ring-1 focus:ring-[#806334] ${
            compact ? "h-11" : "h-10"
          }`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Effacer la recherche"
            className={`grid shrink-0 place-items-center border-y border-stone-300 bg-white text-stone-600 hover:text-stone-900 ${
              compact ? "h-11 w-9" : "h-10 w-8"
            }`}
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          disabled={!hasQuery}
          aria-label="Rechercher"
          title="Rechercher"
          className={`grid shrink-0 place-items-center border border-[#806334] bg-[#241f19] text-white transition-colors hover:bg-[#806334] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
            compact ? "h-11 w-11" : "h-10 w-10"
          }`}
        >
          <Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.7} />
        </button>
      </form>
      {open && hasQuery && (
        <div
          className="absolute left-0 top-[calc(100%+0.5rem)] z-[100] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-stone-200 bg-white text-stone-900 shadow-xl"
        >
          <SiteSearchResults
            query={query}
            onResultSelect={() => {
              setOpen(false);
              onResultSelect?.();
            }}
          />
        </div>
      )}
    </div>
  );
}
