"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

const KINDS = ["DEED", "PHOTO", "OTHER"] as const;
const ERRORS = ["kind", "file", "tooLarge", "fileType", "forbidden"] as const;

/** Sends one file to the upload route, then reloads the asset page data. */
export function UploadForm({ assetId, maxMb }: { assetId: string; maxMb: number }) {
  const t = useTranslations("attachments");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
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
      const res = await fetch(`/api/assets/${assetId}/attachments`, { method: "POST", body: data });
      if (res.ok) {
        form.current?.reset();
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { error?: string };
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
      ref={form}
      onSubmit={submit}
      data-testid="upload-form"
      className="mt-4 flex flex-wrap items-end gap-3 border-t pt-4"
    >
      <label className="flex flex-col gap-1">
        <span>{t("kind")}</span>
        <select
          name="kind"
          defaultValue="PHOTO"
          className="rounded border border-gray-300 bg-white px-3 py-2"
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kinds.${k}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("file")}</span>
        <input
          type="file"
          name="file"
          accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,.heic"
          className="max-w-full"
        />
        <span className="text-xs text-gray-600">{t("fileHint", { maxMb })}</span>
      </label>
      <button
        type="submit"
        disabled={busy}
        data-testid="upload-submit"
        className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {busy ? t("uploading") : t("upload")}
      </button>
      {error && (
        <p role="alert" data-testid="upload-error" className="w-full text-sm text-red-700">
          {t(`errors.${error}`)}
        </p>
      )}
    </form>
  );
}
