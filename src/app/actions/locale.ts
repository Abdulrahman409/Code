"use server";

import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { LOCALE_COOKIE } from "@/i18n/config";

/** Switches between Arabic and English. */
export async function setLocaleAction() {
  const current = await getLocale();
  const next = current === "ar" ? "en" : "ar";
  (await cookies()).set(LOCALE_COOKIE, next, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}
