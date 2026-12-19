import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import { isDemoMode } from "@/lib/app-mode";
import DemoBanner from "@/components/demo/DemoBanner";
import DemoBannerGate from "@/components/demo/DemoBannerGate";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "GHIAS Hospital Management System",
  description: "Hospital workflow management and digital health record system",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-demo={isDemoMode() ? "true" : undefined}
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <DemoBannerGate>
          <DemoBanner />
        </DemoBannerGate>
        {children}
      </body>
    </html>
  );
}
