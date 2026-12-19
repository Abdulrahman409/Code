import localFont from "next/font/local";

// IBM Plex Sans Arabic, served from our own server (no font CDN).
export const plexArabic = localFont({
  variable: "--font-plex-arabic",
  src: [
    { path: "./fonts/plex-arabic-arabic-400.woff2", weight: "400" },
    { path: "./fonts/plex-arabic-arabic-600.woff2", weight: "600" },
    { path: "./fonts/plex-arabic-arabic-700.woff2", weight: "700" },
  ],
});
export const plexLatin = localFont({
  variable: "--font-plex-latin",
  src: [
    { path: "./fonts/plex-arabic-latin-400.woff2", weight: "400" },
    { path: "./fonts/plex-arabic-latin-600.woff2", weight: "600" },
    { path: "./fonts/plex-arabic-latin-700.woff2", weight: "700" },
  ],
});

// IBM Plex Mono for codes and references (asset, unit and contract numbers).
export const plexMono = localFont({
  variable: "--font-plex-mono",
  src: [{ path: "./fonts/plex-mono-latin-400.woff2", weight: "400" }],
});

/** The font list for places outside the page body, such as print page margins. */
export const sansFamily = `${plexLatin.style.fontFamily}, ${plexArabic.style.fontFamily}, sans-serif`;
