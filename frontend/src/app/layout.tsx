import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/components/AppContext";
import { AppHeader, MobileBottomNav } from "@/components/AppHeader";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "Soily — Soil & Season Plan",
  description: "Voice-first soil snapshot and season planning assistant for Ethiopian farmers",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#123826",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen text-stone-900 antialiased">
        <AppProvider>
          <PwaRegister />
          <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col sm:border-x sm:border-[#e6e0d2]/70 sm:bg-[#f6f4ec]/60 sm:shadow-[0_0_50px_-15px_rgba(18,56,38,0.12)]">
            <AppHeader />
            <main className="flex-1 w-full px-3.5 pb-28 pt-4">{children}</main>
            <MobileBottomNav />
          </div>
        </AppProvider>
      </body>
    </html>
  );
}
