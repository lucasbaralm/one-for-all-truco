import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Nunito lives in the repo (src/app/fonts, OFL license next to it), so neither the build nor the page depends on
// Google. One file per alphabet, as Google serves them: each has every weight, and the browser only downloads the
// second one when a name needs its letters. The `unicode-range` values are Google's.
const nunito = localFont({
  src: [
    { path: "./fonts/nunito-latin.woff2", weight: "400" },
    { path: "./fonts/nunito-latin.woff2", weight: "600" },
    { path: "./fonts/nunito-latin.woff2", weight: "700" },
    { path: "./fonts/nunito-latin.woff2", weight: "900" },
  ],
  variable: "--font-nunito",
  adjustFontFallback: false, // "Nunito Fallback" in globals.css: measured here it would use the file's thinnest weight
});

const nunitoExt = localFont({
  src: [
    { path: "./fonts/nunito-latin-ext.woff2", weight: "400" },
    { path: "./fonts/nunito-latin-ext.woff2", weight: "600" },
    { path: "./fonts/nunito-latin-ext.woff2", weight: "700" },
    { path: "./fonts/nunito-latin-ext.woff2", weight: "900" },
  ],
  variable: "--font-nunito-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+100-2BA, U+2BD-2C5, U+2C7-2CC, U+2CE-2D7, U+2DD-2FF, U+304, U+308, U+329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeSelector } from "@/components/ThemeSelector";
import { MoveNotice } from "@/components/rooms/MoveNotice";

export const metadata: Metadata = {
  title: "Fodinha Multiplayer",
  description: "O melhor jogo de cartas",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${nunito.variable} ${nunitoExt.variable} font-sans h-full antialiased dark`}
    >
      <body className="min-h-full">
        <ThemeProvider>
          <ThemeSelector />
          {children}
          <MoveNotice />
        </ThemeProvider>
      </body>
    </html>
  );
}
