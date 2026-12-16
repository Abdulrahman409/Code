import { getTranslations } from "next-intl/server";
import { setLocaleAction } from "@/app/actions/locale";
import { Icon } from "@/components/icons";

/** Switches between Arabic and English. "light" is for the dark side menu. */
export async function LanguageSwitch({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const t = await getTranslations("nav");
  return (
    <form action={setLocaleAction}>
      <button
        type="submit"
        className={`flex items-center gap-1.5 text-sm hover:underline ${
          tone === "light" ? "text-white/90" : "text-brand"
        }`}
        data-testid="language-switch"
      >
        <Icon name="globe" className="size-4" />
        {t("language")}
      </button>
    </form>
  );
}
