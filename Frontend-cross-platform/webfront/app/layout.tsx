import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Cinzel, Inter } from "next/font/google";
import "./globals.css";
import "./workspace.css";
import SmoothScroll from "./motion/SmoothScroll";
import Header from "./components/layout/Header";
import Footer from "./components/layout/Footer";
import { AuthProvider } from "@/lib/auth-context";
import { PortalAuthProvider } from "@/contexts/AuthContext";
import { FavoritesProvider } from "@/contexts/FavoritesContext";
import { CartProvider } from "@/contexts/CartContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ClerkProvider } from "@clerk/nextjs";
import ClientChatDock from "./components/chat/ClientChatDock";
import SellerChatDock from "./components/chat/SellerChatDock";
import { AuthAccessGate } from "./components/Auth/AuthAccessGate";
import FloatingAdvisor from "./components/advisor/FloatingAdvisor";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["300", "400", "500", "600", "700"],
});

const logoFont = Cinzel({
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
  variable: "--font-logo",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Lunetty — L'optique, autrement",
    template: "%s · Lunetty",
  },
  description:
    "Lunetty réunit montures, verres et vendeurs dans une expérience d'optique moderne : collections sélectionnées, conseil expert et boutiques partenaires.",
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "Lunetty",
    title: "Lunetty — L'optique, autrement",
    description:
      "Collections de lunettes sélectionnées, conseils de vendeurs et boutiques partenaires.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#f5f0e7",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={`${inter.variable} ${logoFont.variable} font-sans h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ClerkProvider
          appearance={{ variables: { fontFamily: "var(--font-sans)" } }}
        >
          <AuthProvider>
            <ThemeProvider>
              <FavoritesProvider>
                <CartProvider>
                  <PortalAuthProvider>
                    <Suspense fallback={null}>
                      <AuthAccessGate>
                        <SmoothScroll />
                        <Suspense fallback={null}>
                          <Header />
                        </Suspense>
                        <main id="contenu" className="flex-1">
                          {children}
                        </main>
                        <ClientChatDock />
                        <SellerChatDock />
                        <Suspense fallback={null}>
                          <Footer />
                        </Suspense>
                      </AuthAccessGate>
                    </Suspense>
                    <Suspense fallback={null}>
                      <FloatingAdvisor />
                    </Suspense>
                  </PortalAuthProvider>
                </CartProvider>
              </FavoritesProvider>
            </ThemeProvider>
          </AuthProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
