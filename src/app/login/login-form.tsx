"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { FILTER_PREFIX } from "@/components/filter-reveal";
import { FLOW_PREFIX } from "@/components/flow-figure";

export function LoginForm() {
  const t = useTranslations("login");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (error) {
      setPending(false);
      setError(error.status === 429 ? t("rateLimited") : t("failed"));
      return;
    }
    // A new sign-in starts clean: no figure or filter remembered from the
    // session before it, which may have been another person's.
    try {
      for (const key of Object.keys(window.sessionStorage)) {
        if (key.startsWith(FLOW_PREFIX) || key.startsWith(FILTER_PREFIX)) {
          window.sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Storage is closed: nothing was kept.
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700">{t("email")}</span>
        <span className="relative" dir="ltr">
          <Icon
            name="mail"
            className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-gray-500"
          />
          <input
            name="email"
            type="email"
            required
            dir="ltr"
            autoComplete="username"
            className="w-full rounded-md border border-gray-300 bg-white h-[42px] ps-10 pe-3"
          />
        </span>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700">{t("password")}</span>
        <span className="relative" dir="ltr">
          <Icon
            name="lock"
            className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 text-gray-500"
          />
          <input
            name="password"
            type={shown ? "text" : "password"}
            required
            dir="ltr"
            autoComplete="current-password"
            className="w-full rounded-md border border-gray-300 bg-white h-[42px] ps-10 pe-11"
          />
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? t("hidePassword") : t("showPassword")}
            aria-pressed={shown}
            data-testid="toggle-password"
            className="absolute end-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          >
            <Icon name={shown ? "eyeOff" : "eye"} className="size-4.5" />
          </button>
        </span>
      </label>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      <button
        type="submit"
        data-testid="login-submit"
        disabled={pending}
        aria-busy={pending}
        className="btn btn-primary mt-2 h-[42px]"
      >
        {pending && (
          <span
            aria-hidden
            className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
          />
        )}
        {pending ? t("pending") : t("submit")}
      </button>
    </form>
  );
}
