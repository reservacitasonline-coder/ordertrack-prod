import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const hankenGrotesk = localFont({
  src: "./fonts/hanken-grotesk-latin.woff2",
  variable: "--font-hanken",
  weight: "400 700",
  display: "swap",
});

const zillaSlab = localFont({
  src: "./fonts/zilla-slab-600-latin.woff2",
  variable: "--font-zilla",
  weight: "600",
  display: "swap",
});

const ibmPlexSans = localFont({
  src: "./fonts/ibm-plex-sans-latin.woff2",
  variable: "--font-plex",
  weight: "400 600",
  display: "swap",
});

export const metadata: Metadata = {
  title: "OrderTrack — Control de Órdenes de Trabajo",
  description: "Control y seguimiento de Órdenes de Trabajo",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${hankenGrotesk.variable} ${zillaSlab.variable} ${ibmPlexSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#FAF9F6] text-[#121A19]">
        {children}
      </body>
    </html>
  );
}
