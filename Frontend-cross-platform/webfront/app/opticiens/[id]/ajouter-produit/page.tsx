import { Suspense } from "react";
import StorefrontProductCreatePage from "../../../components/marketplace/StorefrontProductCreatePage";

export default function AddStorefrontProductRoute() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-lunetty-cream px-5 pb-20 pt-32 text-lunetty-muted">
          Chargement du formulaire…
        </main>
      }
    >
      <StorefrontProductCreatePage />
    </Suspense>
  );
}
