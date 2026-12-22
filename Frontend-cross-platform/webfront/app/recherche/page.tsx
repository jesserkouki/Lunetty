"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import SiteSearchResults from "../components/layout/SiteSearchResults";

function SearchPageContent() {
  const searchParams = useSearchParams();
  return (
    <SiteSearchResults
      query={searchParams.get("q") ?? ""}
      fullPage
    />
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl px-4 py-10 md:px-8 md:py-14">
          <p role="status" className="text-sm text-stone-600">
            Chargement de la recherche…
          </p>
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
