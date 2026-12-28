"use client";

import { LoaderCircle } from "lucide-react";

export type SocialProvider = "google";

type Props = {
  onSelect: (provider: SocialProvider) => void;
  loadingProvider: SocialProvider | null;
  disabled?: boolean;
};

const providers: { id: SocialProvider; label: string }[] = [
  { id: "google", label: "Continuer avec Google" },
];

export default function SocialButtons({
  onSelect,
  loadingProvider,
  disabled = false,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {providers.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          onClick={() => onSelect(id)}
          disabled={disabled || loadingProvider !== null}
          className="flex min-h-11 items-center justify-center gap-3 rounded-xl border border-line bg-background px-4 text-sm font-semibold text-foreground transition hover:border-accent hover:bg-foreground/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-55 dark:hover:bg-white/[0.08] motion-reduce:transition-none"
        >
          {loadingProvider === id ? (
            <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
          ) : (
            <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 48 48">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.9c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6c4.51-4.16 7.11-10.29 7.11-17.65Z" />
              <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.99 23.99 0 0 0 0 21.56l7.98-6.19Z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
            </svg>
          )}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
