"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

const input = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-base";

/**
 * The tenant's report form. Posts to the public route; the server checks the
 * link, the fields, the photos and the limits. Nothing is kept in the browser.
 */
export function TenantRequestForm({
  token,
  jobTypes,
}: {
  token: string;
  jobTypes: { id: string; name: string }[];
}) {
  const t = useTranslations("tenantLink");
  const te = useTranslations("form.errors");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(data: FormData) {
    setBusy(true);
    setErrors({});
    setFailed(false);
    try {
      const res = await fetch(`/api/public/maintenance/${encodeURIComponent(token)}`, {
        method: "POST",
        body: data,
      });
      if (res.ok) {
        setSent(true);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { fieldErrors?: Record<string, string> };
      if (body.fieldErrors) setErrors(body.fieldErrors);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const err = (name: string) =>
    errors[name] ? (
      <span role="alert" data-testid={`tenant-error-${name}`} className="text-sm text-red-700">
        {te(errors[name])}
      </span>
    ) : null;

  if (sent) {
    return (
      <div className="card p-6" data-testid="tenant-sent" role="status">
        <h2 className="text-lg font-semibold text-gray-900">{t("sentTitle")}</h2>
        <p className="mt-2 text-sm text-gray-600">{t("sentBody")}</p>
        <button
          type="button"
          className="btn btn-secondary mt-4"
          data-testid="tenant-another"
          onClick={() => setSent(false)}
        >
          {t("another")}
        </button>
      </div>
    );
  }

  return (
    <form
      data-testid="tenant-form"
      className="card flex flex-col gap-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">
          {t("jobType")}
          <span className="ms-1 text-red-700">*</span>
        </span>
        <select name="jobTypeId" className={input} defaultValue="" data-testid="tenant-job-type">
          <option value="" disabled>
            {t("choose")}
          </option>
          {jobTypes.map((j) => (
            <option key={j.id} value={j.id}>
              {j.name}
            </option>
          ))}
        </select>
        {err("jobTypeId")}
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">
          {t("description")}
          <span className="ms-1 text-red-700">*</span>
        </span>
        <textarea
          name="description"
          rows={4}
          maxLength={1000}
          className={input}
          data-testid="tenant-description"
        />
        {err("description")}
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">
          {t("phone")}
          <span className="ms-1 text-red-700">*</span>
        </span>
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          className={input}
          data-testid="tenant-phone"
        />
        <span className="text-xs text-gray-600">{t("phoneHint")}</span>
        {err("phone")}
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">{t("photos")}</span>
        <input
          name="photos"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="text-sm"
          data-testid="tenant-photos"
        />
        <span className="text-xs text-gray-600">{t("photosHint")}</span>
        {err("photos")}
      </label>
      {/* Hidden from people; a script that fills every field is ignored. */}
      <div aria-hidden className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {err("_form")}
      {failed && (
        <p role="alert" data-testid="tenant-failed" className="text-sm text-red-700">
          {t("failed")}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy} data-testid="tenant-submit">
        {busy ? t("sending") : t("send")}
      </button>
    </form>
  );
}
