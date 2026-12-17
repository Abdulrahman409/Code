"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

const CONTACT_TYPES = ["CALL", "VISIT", "MESSAGE", "NOTICE"] as const;
const WORK_STAGES = ["OPEN", "CONTACTED", "PROMISE", "NOTICE"] as const;
const CLOSE_REASONS = ["PAID", "INSTALMENTS", "TENANT_LEFT", "LEGAL"] as const;

const input = "rounded border border-gray-300 bg-white px-3 py-2";

/** Posts a form to a case route; shows field errors under "form.errors". */
function useCaseSubmit(url: string, onDone?: () => void) {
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
        onDone?.();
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
  return { busy, errors, setErrors, failed, submit };
}

function FieldError({
  name,
  errors,
  prefix,
}: {
  name: string;
  errors: Record<string, string>;
  prefix: string;
}) {
  const te = useTranslations("form.errors");
  if (!errors[name]) return null;
  return (
    <span role="alert" data-testid={`${prefix}-error-${name}`} className="text-xs text-red-700">
      {te(errors[name])}
    </span>
  );
}

function Failed({ show, testId }: { show: boolean; testId: string }) {
  const t = useTranslations("cases");
  if (!show) return null;
  return (
    <p role="alert" data-testid={testId} className="w-full text-sm text-red-700">
      {t("failed")}
    </p>
  );
}

/** Opens a case by hand on a lease with rent overdue. */
export function OpenCaseButton({ leaseId }: { leaseId: string }) {
  const t = useTranslations("cases");
  const { busy, errors, failed, submit } = useCaseSubmit(`/api/leases/${leaseId}/case`);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy}
        data-testid="case-open"
        onClick={() => submit(new FormData())}
      >
        {t("openByHand")}
      </button>
      <FieldError name="_form" errors={errors} prefix="case-open" />
      <Failed show={failed} testId="case-open-failed" />
    </div>
  );
}

/** Records a contact and moves the case to the chosen step. */
export function ContactForm({
  leaseId,
  stage,
  today,
  maxMb,
}: {
  leaseId: string;
  stage: (typeof WORK_STAGES)[number];
  today: string;
  maxMb: number;
}) {
  const t = useTranslations("cases");
  const form = useRef<HTMLFormElement>(null);
  const [type, setType] = useState<(typeof CONTACT_TYPES)[number]>("CALL");
  const { busy, errors, setErrors, failed, submit } = useCaseSubmit(
    `/api/leases/${leaseId}/case/contacts`,
    () => {
      form.current?.reset();
      setType("CALL");
    },
  );
  const prefix = "contact";

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("notice");
    if (file instanceof File && file.size > maxMb * 1024 * 1024) {
      return setErrors({ notice: "noticeTooLarge" });
    }
    void submit(data);
  }

  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      data-testid="contact-form"
      className="flex flex-wrap items-end gap-3"
    >
      <label className="flex flex-col gap-1">
        <span>{t("contactType")}</span>
        <select
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value as (typeof CONTACT_TYPES)[number])}
          className={input}
        >
          {CONTACT_TYPES.map((k) => (
            <option key={k} value={k}>
              {t(`contactTypes.${k}`)}
            </option>
          ))}
        </select>
        <FieldError name="type" errors={errors} prefix={prefix} />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("contactDate")}</span>
        <input type="date" name="date" max={today} defaultValue={today} className={input} />
        <FieldError name="date" errors={errors} prefix={prefix} />
      </label>
      <label className="flex w-full flex-col gap-1">
        <span>{t("note")}</span>
        <textarea name="note" rows={2} maxLength={1000} className={input} />
        <span className="text-xs text-gray-600">{t("noteHint")}</span>
        <FieldError name="note" errors={errors} prefix={prefix} />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("nextStep")}</span>
        <input type="text" name="nextStep" maxLength={300} className={`${input} w-64`} />
        <FieldError name="nextStep" errors={errors} prefix={prefix} />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("nextStepDue")}</span>
        <input type="date" name="nextStepDue" min={today} className={input} />
        <FieldError name="nextStepDue" errors={errors} prefix={prefix} />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("moveTo")}</span>
        <select name="stage" defaultValue={stage} className={input} key={stage}>
          {WORK_STAGES.map((k) => (
            <option key={k} value={k}>
              {t(`stages.${k}`)}
            </option>
          ))}
        </select>
        <FieldError name="stage" errors={errors} prefix={prefix} />
      </label>
      {type === "NOTICE" && (
        <label className="flex flex-col gap-1">
          <span>{t("noticeFile")}</span>
          <input
            type="file"
            name="notice"
            accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,.heic"
            className="max-w-full"
          />
          <span className="text-xs text-gray-600">{t("noticeHint", { maxMb })}</span>
          <FieldError name="notice" errors={errors} prefix={prefix} />
        </label>
      )}
      <button
        type="submit"
        disabled={busy}
        data-testid="contact-submit"
        className="btn btn-primary"
      >
        {busy ? t("saving") : t("saveContact")}
      </button>
      <FieldError name="_form" errors={errors} prefix={prefix} />
      <Failed show={failed} testId="contact-failed" />
    </form>
  );
}

/** The portfolio manager's close form: a reason and an optional note. */
export function CloseCaseForm({ leaseId }: { leaseId: string }) {
  const t = useTranslations("cases");
  const [open, setOpen] = useState(false);
  const { busy, errors, failed, submit } = useCaseSubmit(`/api/leases/${leaseId}/case/close`, () =>
    setOpen(false),
  );
  const prefix = "close";

  if (!open) {
    return (
      <button
        type="button"
        className="btn"
        data-testid="case-close-start"
        onClick={() => setOpen(true)}
      >
        {t("close")}
      </button>
    );
  }
  return (
    <form
      data-testid="close-form"
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      <label className="flex flex-col gap-1">
        <span>{t("closeReason")}</span>
        <select name="reason" defaultValue="" className={input}>
          <option value="" disabled>
            {t("chooseReason")}
          </option>
          {CLOSE_REASONS.map((k) => (
            <option key={k} value={k}>
              {t(`reasons.${k}`)}
            </option>
          ))}
        </select>
        <FieldError name="reason" errors={errors} prefix={prefix} />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("closeNote")}</span>
        <input type="text" name="note" maxLength={500} className={`${input} w-72`} />
        <FieldError name="note" errors={errors} prefix={prefix} />
      </label>
      <button type="submit" disabled={busy} data-testid="close-submit" className="btn btn-primary">
        {busy ? t("saving") : t("confirmClose")}
      </button>
      <button type="button" className="btn" onClick={() => setOpen(false)}>
        {t("cancel")}
      </button>
      <FieldError name="_form" errors={errors} prefix={prefix} />
      <Failed show={failed} testId="close-failed" />
    </form>
  );
}
