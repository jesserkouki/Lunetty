"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

export default function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main
          className="grid min-h-[60vh] place-items-center bg-[#f5f0e7] px-5 text-sm text-stone-600 dark:bg-[#181613] dark:text-stone-300"
          role="status"
        >
          Chargement de votre espace client…
        </main>
      }
    >
      <ClientLayoutGuard>{children}</ClientLayoutGuard>
    </Suspense>
  );
}

function ClientLayoutGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, status } = useAuth();
  const isFavoritesPage = pathname === "/client/favorites";

  useEffect(() => {
    if (isFavoritesPage) return;
    if (status === "guest") {
      const returnTo = window.location.pathname || "/client/dashboard";
      router.replace(`/sign-in?redirect_url=${encodeURIComponent(returnTo)}`);
    } else if (status === "authenticated" && user?.role === "SUPER_ADMIN") {
      router.replace("/admin");
    } else if (
      status === "authenticated" &&
      (user?.accountType === "VENDEUR_PENDING" ||
        user?.accountType === "VENDEUR_REJECTED")
    ) {
      router.replace("/vendeur/en-attente");
    } else if (status === "authenticated" && user?.accountType === "VENDEUR") {
      router.replace("/optician/dashboard");
    } else if (
      status === "authenticated" &&
      user?.accountType === "COLLABORATEUR"
    ) {
      router.replace("/employee/dashboard");
    }
  }, [isFavoritesPage, router, status, user?.accountType, user?.role]);

  if (isFavoritesPage) return children;

  if (
    status !== "authenticated" ||
    user?.accountType !== "CLIENT" ||
    user.role === "SUPER_ADMIN"
  ) {
    return (
      <main
        className="grid min-h-[60vh] place-items-center bg-[#f5f0e7] px-5 text-sm text-stone-600 dark:bg-[#181613] dark:text-stone-300"
        role="status"
      >
        Chargement de votre espace client…
      </main>
    );
  }

  return children;
}
