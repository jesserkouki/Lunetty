"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth as useClerkAuth } from "@clerk/nextjs";
import { getToken } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";

const PRIVATE_ROUTE_PREFIXES = [
  "/account",
  "/admin",
  "/client",
  "/change-password",
  "/employee",
  "/mes-signalements",
  "/optician",
  "/profile",
  "/vendeur",
];

function isPrivateRoute(pathname: string): boolean {
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function AuthAccessGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoaded: clerkLoaded, isSignedIn: clerkSignedIn } = useClerkAuth();
  const { status, user } = useAuth();
  const privateRoute = isPrivateRoute(pathname);
  const hasPendingSession =
    status === "loading" &&
    (Boolean(getToken()) || clerkSignedIn === true || !clerkLoaded);

  useEffect(() => {
    const accountType = user?.accountType;
    if (
      status === "authenticated" &&
      user?.doit_changer_mot_de_passe &&
      pathname !== "/change-password"
    ) {
      router.replace("/change-password");
      return;
    }
    if (
      status === "authenticated" &&
      accountType === "COLLABORATEUR" &&
      (pathname.startsWith("/optician") ||
        pathname.startsWith("/profile") ||
        pathname.startsWith("/account") ||
        pathname.startsWith("/vendeur"))
    ) {
      router.replace("/employee/dashboard");
      return;
    }
    if (
      status === "authenticated" &&
      accountType !== undefined &&
      accountType !== "COLLABORATEUR" &&
      pathname.startsWith("/employee")
    ) {
      router.replace(
        accountType === "VENDEUR" ? "/optician/dashboard" : "/client/dashboard",
      );
      return;
    }
    if (status === "guest" && privateRoute) {
      router.replace(
        `/sign-in?redirect_url=${encodeURIComponent(pathname)}`,
      );
    }
  }, [
    pathname,
    privateRoute,
    router,
    status,
    user?.accountType,
    user?.doit_changer_mot_de_passe,
  ]);

  if (
    hasPendingSession ||
    (status === "authenticated" &&
      user?.doit_changer_mot_de_passe &&
      pathname !== "/change-password") ||
      (status === "authenticated" &&
        user?.accountType === "COLLABORATEUR" &&
        (pathname.startsWith("/optician") ||
          pathname.startsWith("/profile") ||
          pathname.startsWith("/account") ||
          pathname.startsWith("/vendeur"))) ||
      (status === "authenticated" &&
        user?.accountType !== "COLLABORATEUR" &&
        Boolean(user) &&
        pathname.startsWith("/employee")) ||
    (status === "guest" && privateRoute)
  ) {
    return (
      <main
        className="grid min-h-screen place-items-center bg-[#f5f0e7] px-5 text-[#241f19]"
        role="status"
      >
        Vérification de votre accès…
      </main>
    );
  }

  return children;
}
