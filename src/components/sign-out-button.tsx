"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { forgetIntakeCache } from "@/lib/intake/outbox";

export function SignOutButton() {
  const t = useTranslations("nav");
  const router = useRouter();
  return (
    <button
      type="button"
      className="flex items-center gap-1.5 text-sm text-white/90 hover:underline"
      onClick={async () => {
        await authClient.signOut();
        // The saved asset list and form page belong to this user (Phase 6).
        await forgetIntakeCache();
        router.replace("/login");
        router.refresh();
      }}
    >
      <Icon name="signOut" className="size-4" />
      {t("signOut")}
    </button>
  );
}
