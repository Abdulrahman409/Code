import type { Metadata } from "next";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { directionOf, type Locale } from "@/i18n/config";
import "./globals.css";

// IBM Plex Sans Arabic, served from our own server (no font CDN).
const plexArabic = localFont({
  variable: "--font-plex-arabic",
  src: [
    { path: "./fonts/plex-arabic-arabic-400.woff2", weight: "400" },
    { path: "./fonts/plex-arabic-arabic-600.woff2", weight: "600" },
    { path: "./fonts/plex-arabic-arabic-700.woff2", weight: "700" },
  ],
});
const plexLatin = localFont({
  variable: "--font-plex-latin",
  src: [
    { path: "./fonts/plex-arabic-latin-400.woff2", weight: "400" },
    { path: "./fonts/plex-arabic-latin-600.woff2", weight: "600" },
    { path: "./fonts/plex-arabic-latin-700.woff2", weight: "700" },
  ],
});

// IBM Plex Mono for codes and references (asset, unit and contract numbers).
const plexMono = localFont({
  variable: "--font-plex-mono",
  src: [{ path: "./fonts/plex-mono-latin-400.woff2", weight: "400" }],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return { title: t("name") };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = (await getLocale()) as Locale;
  return (
    <html
      lang={locale}
      dir={directionOf(locale)}
      className={`${plexArabic.variable} ${plexLatin.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
