import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { accountTrail } from "@/lib/account/trail";
import { getCurrentUser } from "@/lib/authz/guard";
import { ChangePasswordForm } from "./change-password-form";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const t = await getTranslations("changePassword");
  const locale = await getLocale();
  const trail = await accountTrail(user.userId);
  const date = (d: Date) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Riyadh",
    }).format(d);
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      {user.mustChangePassword && <p>{t("intro")}</p>}
      {/* So the account's holder can tell if anyone else used it, for example
          with the temporary password after a reset. */}
      <div className="flex flex-col gap-1 text-sm text-gray-600" data-testid="account-trail">
        {user.mustChangePassword && trail.resetAt && (
          <p data-testid="trail-reset">{t("resetAt", { date: date(trail.resetAt) })}</p>
        )}
        <p data-testid="trail-previous">
          {trail.previousSignIn
            ? t("previousSignIn", { date: date(trail.previousSignIn) })
            : t("noPreviousSignIn")}
        </p>
        {trail.temporaryUses > 1 && (
          <p data-testid="trail-warning" className="font-semibold text-red-700">
            {t("temporaryUsedBefore", { count: trail.temporaryUses - 1 })}
          </p>
        )}
        <p>{t("trailNote")}</p>
      </div>
      <ChangePasswordForm />
    </main>
  );
}
