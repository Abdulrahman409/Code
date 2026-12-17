"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

/**
 * The admin uploads or removes the company logo. The file goes to
 * /api/branding/logo, which checks its type from its content.
 */
export function LogoForm({ logoUrl, maxKb }: { logoUrl: string | null; maxKb: number }) {
  const t = useTranslations("branding");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(init: RequestInit, done: string) {
    setBusy(true);
    setMessage(null);
    const res = await fetch("/api/branding/logo", init).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setMessage({ ok: true, text: done });
      router.refresh();
      return;
    }
    const error = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : null;
    const known = ["tooLarge", "fileType", "file"];
    setMessage({
      ok: false,
      text: t(`errors.${known.includes(error ?? "") ? error : "failed"}`, { max: maxKb }),
    });
  }

  return (
    <div data-testid="logo-form" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own protected route
          <img
            src={logoUrl}
            alt={t("current")}
            data-testid="logo-preview"
            className="h-16 w-auto max-w-48 rounded-md border border-gray-200 bg-white object-contain p-1"
          />
        ) : (
          <p data-testid="no-logo" className="text-sm text-gray-600">
            {t("none")}
          </p>
        )}
      </div>
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          void send({ method: "POST", body: new FormData(form) }, t("saved")).then(() =>
            form.reset(),
          );
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-gray-700">{t("file")}</span>
          <input
            type="file"
            name="file"
            accept="image/png,image/jpeg,image/webp"
            required
            data-testid="logo-file"
            className="text-sm"
          />
          <span className="text-xs text-gray-600">{t("hint", { max: maxKb })}</span>
        </label>
        <button type="submit" disabled={busy} data-testid="logo-upload" className="btn btn-primary">
          {t("upload")}
        </button>
        {logoUrl && (
          <button
            type="button"
            disabled={busy}
            data-testid="logo-remove"
            onClick={() => void send({ method: "DELETE" }, t("removed"))}
            className="btn btn-secondary"
          >
            {t("remove")}
          </button>
        )}
      </form>
      {message && (
        <p
          role="status"
          data-testid="logo-result"
          className={`text-sm ${message.ok ? "text-emerald-800" : "text-red-700"}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
