import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { LanguageSwitch } from "@/components/language-switch";
import { NAV_GROUPS } from "@/components/nav-items";
import { SignOutButton } from "@/components/sign-out-button";
import { requirePageUser } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { companyBrand } from "@/lib/branding";
import { getScopedDb } from "@/lib/db/scoped";

export default async function AppLayout({ children, drawer }: LayoutProps<"/">) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const brand = await companyBrand(getScopedDb(user));
  const groups = NAV_GROUPS.map((g) => ({
    key: g.key,
    items: g.items.filter((item) => can(user.role, item.permission)),
  })).filter((g) => g.items.length > 0);

  return (
    <AppShell
      groups={groups}
      brand={brand}
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/15"
              aria-hidden
            >
              {initial(user.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p data-testid="current-role" className="truncate text-xs text-brand-200">
                {t(`roles.${user.role}`)}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <LanguageSwitch tone="light" />
            <SignOutButton />
          </div>
        </div>
      }
    >
      {children}
      {drawer}
    </AppShell>
  );
}

/** The first letter of a name for the avatar, past the Arabic article "ال". */
function initial(name: string): string {
  const word = name.trim().split(/\s+/)[0] ?? "";
  const stem = word.startsWith("ال") && word.length > 3 ? word.slice(2) : word;
  return Array.from(stem)[0]?.toUpperCase() ?? "";
}
