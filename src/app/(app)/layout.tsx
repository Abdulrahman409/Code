import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/components/language-switch";
import { NAV_ITEMS } from "@/components/nav-items";
import { SignOutButton } from "@/components/sign-out-button";
import { requirePageUser } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const items = NAV_ITEMS.filter((item) => can(user.role, item.permission));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 bg-brand px-6 py-3 text-white">
        <Link href="/" className="font-semibold">
          {t("app.shortName")}
        </Link>
        <nav data-testid="main-nav" className="flex flex-wrap gap-4">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              data-testid={`nav-${item.key}`}
              className="hover:underline"
            >
              {t(`nav.${item.key}`)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-4 text-sm">
          <span data-testid="current-role">{t(`roles.${user.role}`)}</span>
          <div className="[&_button]:text-white">
            <LanguageSwitch />
          </div>
          <SignOutButton />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-6">{children}</main>
    </div>
  );
}
