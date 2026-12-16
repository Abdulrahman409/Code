import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { LanguageSwitch } from "@/components/language-switch";
import { NAV_GROUPS } from "@/components/nav-items";
import { SignOutButton } from "@/components/sign-out-button";
import { requirePageUser } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const groups = NAV_GROUPS.map((g) => ({
    key: g.key,
    items: g.items.filter((item) => can(user.role, item.permission)),
  })).filter((g) => g.items.length > 0);

  return (
    <AppShell
      groups={groups}
      footer={
        <div className="flex flex-col gap-3">
          <div>
            <p className="font-semibold">{user.name}</p>
            <p data-testid="current-role" className="text-white/70">
              {t(`roles.${user.role}`)}
            </p>
          </div>
          <div className="flex items-center justify-between">
            <LanguageSwitch tone="light" />
            <SignOutButton />
          </div>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
