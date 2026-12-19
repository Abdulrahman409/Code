import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/icons";
import { LanguageSwitch } from "@/components/language-switch";
import { getCurrentUser } from "@/lib/authz/guard";
import { LoginForm } from "./login-form";

/**
 * Sign-in page (DESIGN-GUIDE.md section 3.1): the form on a white half, the
 * platform's deep teal-navy panel with a faint plot-grid pattern and one value
 * line on the other. On phones the panel becomes a thin bar at the top.
 * Everything is drawn here or served from our own server.
 */
export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const t = await getTranslations();

  return (
    <main
      className="grid min-h-screen bg-white lg:h-screen lg:grid-cols-[55fr_45fr]"
      data-testid="page-login"
    >
      <section className="flex flex-col border-t-[6px] border-brand px-6 py-6 lg:border-t-0 lg:px-12 lg:py-10">
        <div className="flex justify-end">
          <LanguageSwitch />
        </div>
        <div className="mx-auto my-auto w-full max-w-[380px] py-10">
          <p className="flex flex-col items-start gap-3 text-base font-semibold text-brand">
            <span
              className="grid size-11 place-items-center rounded-md bg-brand text-white"
              aria-hidden
            >
              <Icon name="building" className="size-6" />
            </span>
            {t("app.name")}
          </p>
          <h1 className="mt-8 text-2xl font-semibold text-gray-900">{t("login.heading")}</h1>
          <LoginForm />
        </div>
      </section>

      <section
        className="login-brand relative hidden flex-col justify-end overflow-hidden bg-brand px-12 py-10 text-white lg:flex"
        aria-hidden
      >
        <p className="max-w-sm text-lg leading-relaxed text-white/85">{t("login.valueLine")}</p>
      </section>
    </main>
  );
}
