import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/components/AppContext";
import { AppHeader } from "@/components/AppHeader";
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
  themeColor: "#1e5631",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f6f8f4] text-stone-900 antialiased">
        <AppProvider>
          <PwaRegister />
          <AppHeader />
          <main className="mx-auto w-full max-w-lg px-3 pb-16 pt-4">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
