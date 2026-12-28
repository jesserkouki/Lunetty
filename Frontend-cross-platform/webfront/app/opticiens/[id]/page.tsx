import { Suspense } from "react";
import type { Metadata } from "next";
import OpticianShowcasePage from "../../components/marketplace/OpticianShowcasePage";

export const metadata: Metadata = {
  title: "Boutiques d’optique | Lunetty",
  description:
    "Découvrez les vitrines des boutiques partenaires Lunetty, leurs montures et leurs services.",
  openGraph: {
    title: "Boutiques d’optique | Lunetty",
    description:
      "Découvrez les vitrines des boutiques partenaires Lunetty, leurs montures et leurs services.",
    images: ["/images/boutiques.svg"],
  },
};

export default function OpticianShowcaseRoute() {
  return (
    <>
      <Suspense fallback={<main id="contenu" className="min-h-screen bg-lunetty-cream px-5 pt-32 text-lunetty-muted">Chargement de la boutique…</main>}>
        <OpticianShowcasePage />
      </Suspense>
    </>
  );
}
