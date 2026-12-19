import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from "./config";

// The locale comes from a cookie, not the URL. Arabic is the default. A page
// that asks for one language explicitly (the QR sheet's second line, via
// getTranslations({ locale })) gets that language.
export default getRequestConfig(async ({ locale: asked }) => {
  const stored = isLocale(asked) ? asked : (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(stored) ? stored : DEFAULT_LOCALE;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
