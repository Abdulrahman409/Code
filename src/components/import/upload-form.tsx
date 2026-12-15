"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

const ERRORS = ["file", "tooLarge", "unreadable", "empty", "tooManyRows", "forbidden"] as const;

/** Sends the spreadsheet to the upload route, then opens its mapping screen. */
export function ImportUploadForm({ maxMb }: { maxMb: number }) {
  const t = useTranslations("import");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) return setError("file");
    if (file.size > maxMb * 1024 * 1024) return setError("tooLarge");

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/imports", { method: "POST", body: data });
      const body = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (res.ok && body.id) {
        router.push(`/import/${body.id}`);
        return;
      }
      const code = body.error as (typeof ERRORS)[number];
      setError(ERRORS.includes(code) ? code : "failed");
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      data-testid="import-upload-form"
      className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-4 shadow-sm"
    >
      <label className="flex flex-col gap-1">
        <span>{t("file")}</span>
        <input
          type="file"
          name="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="max-w-full"
        />
        <span className="text-xs text-gray-600">{t("fileHint", { maxMb })}</span>
      </label>
      <button
        type="submit"
        disabled={busy}
        data-testid="import-upload-submit"
        className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {busy ? t("uploading") : t("upload")}
      </button>
      {error && (
        <p role="alert" data-testid="import-upload-error" className="w-full text-sm text-red-700">
          {t(`uploadErrors.${error}`)}
        </p>
      )}
    </form>
  );
}
