"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import SiteSearchResults from "./SiteSearchResults";

export default function SiteSearch({
  compact = false,
  onResultSelect,
}: {
  compact?: boolean;
  onResultSelect?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [compactOpen, setCompactOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const compactButtonRef = useRef<HTMLButtonElement | null>(null);
  const hasQuery = Boolean(query.trim());

  const closeCompactSearch = () => {
    setCompactOpen(false);
    window.requestAnimationFrame(() => compactButtonRef.current?.focus());
  };

  useEffect(() => {
    if (compact && compactOpen) inputRef.current?.focus();
  }, [compact, compactOpen]);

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

  const form = (
    <form
      action="/recherche"
      method="get"
      role="search"
      className="flex h-11 w-full items-center rounded-full border border-[#ded5c6] bg-[#faf8f4] px-1.5 transition-[border-color,box-shadow] duration-200 focus-within:border-[#b08d57] focus-within:shadow-[0_4px_16px_rgba(128,99,52,0.16)] focus-within:ring-2 focus-within:ring-[#b08d57]/20 motion-reduce:transition-none"
      onSubmit={(event) => {
        if (!query.trim()) {
          event.preventDefault();
          return;
        }
        setOpen(false);
        if (compact) setCompactOpen(false);
        onResultSelect?.();
      }}
    >
      <button
        type="submit"
        disabled={!hasQuery}
        aria-label="Rechercher"
        title="Rechercher"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#806334] transition-colors duration-200 hover:bg-[#eee8dc] hover:text-[#241f19] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#806334] disabled:cursor-not-allowed disabled:opacity-65 motion-reduce:transition-none"
      >
        <Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.8} />
      </button>
      <input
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
          if (event.key === "Escape") {
            event.preventDefault();
            setQuery("");
            setOpen(false);
            if (compact && !query) closeCompactSearch();
          }
        }}
        aria-label="Rechercher une monture, une marque ou une boutique"
        placeholder="Rechercher une monture…"
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm text-[#241f19] placeholder:text-[#756b5f] focus-visible:outline-none"
      />
      {query.length > 0 && !compact && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            inputRef.current?.focus();
          }}
          aria-label="Effacer la recherche"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#615748] transition-colors duration-200 hover:bg-[#eee8dc] hover:text-[#241f19] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#806334] motion-reduce:transition-none"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
      {compact && (
        <button
          type="button"
          onClick={() => {
            if (query) {
              setQuery("");
              inputRef.current?.focus();
              return;
            }
            setOpen(false);
            closeCompactSearch();
          }}
          aria-label={query ? "Effacer la recherche" : "Fermer la recherche"}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#615748] transition-colors duration-200 hover:bg-[#eee8dc] hover:text-[#241f19] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#806334] motion-reduce:transition-none"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </form>
  );

  const resultsPanel = open && hasQuery ? (
    <div
      className={`absolute left-0 top-[calc(100%+0.5rem)] z-[100] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#ded5c6] bg-white text-stone-900 shadow-xl ${
        compact ? "w-full" : "w-[min(24rem,calc(100vw-2rem))]"
      }`}
    >
      <SiteSearchResults
        query={query}
        onResultSelect={() => {
          setOpen(false);
          if (compact) setCompactOpen(false);
          onResultSelect?.();
        }}
      />
    </div>
  ) : null;

  if (compact && !compactOpen) {
    return (
      <button
        ref={compactButtonRef}
        type="button"
        onClick={() => setCompactOpen(true)}
        aria-label="Ouvrir la recherche"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#ded5c6] bg-[#faf8f4] text-[#806334] transition-colors duration-200 hover:border-[#b08d57] hover:text-[#241f19] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#806334] motion-reduce:transition-none"
      >
        <Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.8} />
      </button>
    );
  }

  if (compact) {
    return createPortal(
      <div
        ref={rootRef}
        className="fixed inset-x-4 top-24 z-[1000] w-auto"
      >
        {form}
        {resultsPanel}
      </div>,
      document.body,
    );
  }

  return (
    <div
      ref={rootRef}
      className="relative w-[320px] max-w-full transition-[width] duration-200 ease-out focus-within:w-[400px] motion-reduce:transition-none"
    >
      {form}
      {resultsPanel}
    </div>
  );
}
