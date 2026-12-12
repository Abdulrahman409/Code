import { getTranslations } from "next-intl/server";
import { setLocaleAction } from "@/app/actions/locale";

export async function LanguageSwitch() {
  const t = await getTranslations("nav");
  return (
    <form action={setLocaleAction}>
      <button type="submit" className="text-sm text-brand underline" data-testid="language-switch">
        {t("language")}
      </button>
    </form>
  );
}
