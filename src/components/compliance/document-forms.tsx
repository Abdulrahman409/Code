"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

/**
 * Forms for compliance documents. Each posts to a route under /api; the
 * server checks the role, the scope, the dates and the file.
 */

const input = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm";

function useSubmit(url: string, onDone: () => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  async function submit(data: FormData) {
    setBusy(true);
    setErrors({});
    setFailed(false);
    try {
      const res = await fetch(url, { method: "POST", body: data });
      if (res.ok) {
        onDone();
        router.refresh();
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
  return { busy, errors, failed, submit };
}

function Field({
  label,
  name,
  errors,
  prefix,
  required,
  children,
}: {
  label: string;
  name: string;
  errors: Record<string, string>;
  prefix: string;
  required?: boolean;
  children: ReactNode;
}) {
  const te = useTranslations("form.errors");
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-gray-700">
        {label}
        {required && <span className="ms-1 text-red-700">*</span>}
      </span>
      {children}
      {errors[name] && (
        <span role="alert" data-testid={`${prefix}-error-${name}`} className="text-xs text-red-700">
          {te(errors[name])}
        </span>
      )}
    </label>
  );
}

function Problems({
  errors,
  failed,
  prefix,
}: {
  errors: Record<string, string>;
  failed: boolean;
  prefix: string;
}) {
  const t = useTranslations("compliance");
  const te = useTranslations("form.errors");
  return (
    <>
      {errors._form && (
        <p role="alert" data-testid={`${prefix}-error-_form`} className="text-sm text-red-700">
          {te(errors._form)}
        </p>
      )}
      {failed && (
        <p role="alert" data-testid={`${prefix}-failed`} className="text-sm text-red-700">
          {t("failed")}
        </p>
      )}
    </>
  );
}

/** Number, authority, dates, note and file: the same for a new record and a renewal. */
function DocumentFields({
  prefix,
  errors,
  expires,
  authority,
}: {
  prefix: string;
  errors: Record<string, string>;
  expires: boolean;
  authority: string;
}) {
  const t = useTranslations("compliance");
  const common = { errors, prefix };
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("number")} name="number" {...common}>
          <input name="number" dir="ltr" maxLength={60} className={input} />
        </Field>
        <Field label={t("authority")} name="authority" {...common}>
          <input name="authority" defaultValue={authority} maxLength={120} className={input} />
        </Field>
        <Field label={t("issueDate")} name="issueDate" {...common}>
          <input name="issueDate" type="date" className={input} />
        </Field>
        {expires ? (
          <Field label={t("expiryDate")} name="expiryDate" required {...common}>
            <input
              name="expiryDate"
              type="date"
              className={input}
              data-testid={`${prefix}-expiry`}
            />
          </Field>
        ) : (
          <p className="self-end pb-2 text-sm text-gray-600">{t("noExpiry")}</p>
        )}
      </div>
      <Field label={t("note")} name="note" {...common}>
        <textarea name="note" rows={2} maxLength={500} className={input} />
      </Field>
      <Field label={t("file")} name="file" required {...common}>
        <input
          name="file"
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="text-sm"
          data-testid={`${prefix}-file`}
        />
        <span className="text-xs text-gray-600">{t("fileHint")}</span>
      </Field>
    </>
  );
}

export type TypeChoice = { id: string; name: string; expires: boolean; authority: string };

/** Records a document on a property, or on a unit for unit-level types. */
export function AddDocumentForm({
  assetId,
  unitId,
  types,
  presetTypeId,
  testId = "doc-add",
}: {
  assetId: string;
  unitId: string | null;
  types: TypeChoice[];
  presetTypeId?: string;
  testId?: string;
}) {
  const t = useTranslations("compliance");
  const [open, setOpen] = useState(false);
  const [typeId, setTypeId] = useState(presetTypeId ?? "");
  const { busy, errors, failed, submit } = useSubmit(`/api/assets/${assetId}/compliance`, () =>
    setOpen(false),
  );
  const type = types.find((x) => x.id === typeId);
  if (!open) {
    return (
      <button
        type="button"
        className={`btn ${presetTypeId ? "btn-secondary py-1" : "btn-primary"} self-start`}
        data-testid={testId}
        onClick={() => setOpen(true)}
      >
        {presetTypeId ? t("record") : t("add")}
      </button>
    );
  }
  return (
    <form
      data-testid="doc-form"
      className="flex w-full flex-col gap-4 rounded-md border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      {unitId && <input type="hidden" name="unitId" value={unitId} />}
      <Field label={t("type")} name="documentTypeId" required errors={errors} prefix="doc">
        <select
          name="documentTypeId"
          value={typeId}
          onChange={(e) => setTypeId(e.target.value)}
          className={input}
          data-testid="doc-type"
        >
          <option value="" disabled>
            {t("choose")}
          </option>
          {types.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </Field>
      {type && (
        <DocumentFields
          key={type.id}
          prefix="doc"
          errors={errors}
          expires={type.expires}
          authority={type.authority}
        />
      )}
      <Problems errors={errors} failed={failed} prefix="doc" />
      <div className="flex gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy} data-testid="doc-save">
          {t("save")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          {t("close")}
        </button>
      </div>
    </form>
  );
}

/** Renews a current document: a new record and file; the old one stays as history. */
export function RenewForm({
  documentId,
  expires,
  authority,
}: {
  documentId: string;
  expires: boolean;
  authority: string;
}) {
  const t = useTranslations("compliance");
  const [open, setOpen] = useState(false);
  const { busy, errors, failed, submit } = useSubmit(`/api/compliance/${documentId}/renew`, () =>
    setOpen(false),
  );
  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-secondary py-1"
        data-testid="doc-renew"
        onClick={() => setOpen(true)}
      >
        {t("renew")}
      </button>
    );
  }
  return (
    <form
      data-testid="renew-form"
      className="flex w-full flex-col gap-4 rounded-md border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <p className="text-sm text-gray-600">{t("renewHelp")}</p>
      <DocumentFields prefix="renew" errors={errors} expires={expires} authority={authority} />
      <Problems errors={errors} failed={failed} prefix="renew" />
      <div className="flex gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy} data-testid="renew-save">
          {t("saveRenewal")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          {t("close")}
        </button>
      </div>
    </form>
  );
}

/** Marks "renewal applied for" with the date and a note. */
export function AppliedForm({ documentId, today }: { documentId: string; today: string }) {
  const t = useTranslations("compliance");
  const [open, setOpen] = useState(false);
  const { busy, errors, failed, submit } = useSubmit(`/api/compliance/${documentId}/applied`, () =>
    setOpen(false),
  );
  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-secondary py-1"
        data-testid="doc-applied"
        onClick={() => setOpen(true)}
      >
        {t("markApplied")}
      </button>
    );
  }
  return (
    <form
      data-testid="applied-form"
      className="flex w-full flex-col gap-4 rounded-md border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("appliedAt")} name="appliedAt" required errors={errors} prefix="applied">
          <input name="appliedAt" type="date" defaultValue={today} max={today} className={input} />
        </Field>
        <Field label={t("renewalNote")} name="renewalNote" errors={errors} prefix="applied">
          <input name="renewalNote" maxLength={500} className={input} data-testid="applied-note" />
        </Field>
      </div>
      <Problems errors={errors} failed={failed} prefix="applied" />
      <div className="flex gap-3">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy}
          data-testid="applied-save"
        >
          {t("save")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          {t("close")}
        </button>
      </div>
    </form>
  );
}
