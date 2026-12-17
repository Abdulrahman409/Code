"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

/**
 * Forms that move a maintenance request through its steps. Each posts to a
 * route under /api/maintenance; the server checks the role and the scope.
 */

const input = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm";

function useSubmit(url: string, onDone?: (body: Record<string, unknown>) => void) {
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
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        onDone?.(body);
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

function Err({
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

function Problems({
  errors,
  failed,
  prefix,
}: {
  errors: Record<string, string>;
  failed: boolean;
  prefix: string;
}) {
  const t = useTranslations("maintenance");
  return (
    <>
      <Err name="_form" errors={errors} prefix={prefix} />
      {failed && (
        <p role="alert" data-testid={`${prefix}-failed`} className="text-sm text-red-700">
          {t("failed")}
        </p>
      )}
    </>
  );
}

function Field({
  label,
  children,
  required,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-gray-700">
        {label}
        {required && <span className="ms-1 text-red-700">*</span>}
      </span>
      {children}
    </label>
  );
}

export type Target = { id: string; code: string; units: { id: string; code: string }[] };

/** Raises a request on a property (and optionally one of its units). */
export function NewRequestForm({
  targets,
  jobTypes,
}: {
  targets: Target[];
  jobTypes: { id: string; name: string }[];
}) {
  const t = useTranslations("maintenance");
  const router = useRouter();
  const [assetId, setAssetId] = useState("");
  const [open, setOpen] = useState(false);
  const { busy, errors, failed, submit } = useSubmit("/api/maintenance", (body) => {
    if (typeof body.id === "string") router.push(`/maintenance/${body.id}`);
  });
  const units = targets.find((a) => a.id === assetId)?.units ?? [];
  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-primary self-start"
        data-testid="request-new"
        onClick={() => setOpen(true)}
      >
        {t("newRequest")}
      </button>
    );
  }
  return (
    <form
      data-testid="request-form"
      className="card flex flex-col gap-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <h2 className="card-title">{t("newRequest")}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("property")} required>
          <select
            name="assetId"
            className={input}
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
          >
            <option value="">{t("choose")}</option>
            {targets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code}
              </option>
            ))}
          </select>
          <Err name="assetId" errors={errors} prefix="request" />
        </Field>
        <Field label={t("unit")}>
          <select name="unitId" className={input} disabled={units.length === 0}>
            <option value="">{t("wholeProperty")}</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code}
              </option>
            ))}
          </select>
          <Err name="unitId" errors={errors} prefix="request" />
        </Field>
        <Field label={t("jobType")} required>
          <select name="jobTypeId" className={input} defaultValue="">
            <option value="">{t("choose")}</option>
            {jobTypes.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>
          <Err name="jobTypeId" errors={errors} prefix="request" />
        </Field>
      </div>
      <Field label={t("description")} required>
        <textarea name="description" rows={3} maxLength={1000} className={input} />
        <Err name="description" errors={errors} prefix="request" />
      </Field>
      <Field label={t("photos")}>
        <input
          type="file"
          name="photos"
          multiple
          accept="image/jpeg,image/png,image/webp,image/heic"
          className="text-sm"
        />
        <span className="text-xs text-gray-600">{t("photosHint")}</span>
        <Err name="photos" errors={errors} prefix="request" />
      </Field>
      <Problems errors={errors} failed={failed} prefix="request" />
      <div className="flex gap-2">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy}
          data-testid="request-submit"
        >
          {t("raise")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          {t("cancelForm")}
        </button>
      </div>
    </form>
  );
}

/** A single-button step: accept a tenant's request, or approve an order. */
export function StepButton({
  requestId,
  step,
  label,
  testId,
}: {
  requestId: string;
  step: "accept" | "approve";
  label: string;
  testId: string;
}) {
  const { busy, errors, failed, submit } = useSubmit(`/api/maintenance/${requestId}/${step}`);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={busy}
        data-testid={testId}
        onClick={() => submit(new FormData())}
      >
        {label}
      </button>
      <Problems errors={errors} failed={failed} prefix={step} />
    </div>
  );
}

export type ContractorChoice = {
  id: string;
  name: string;
  agreedPrice: string | null;
  responseHours: number | null;
};

/** Chooses the contractor and the estimate; above the limit it waits for approval. */
export function OrderForm({
  requestId,
  contractors,
  limitText,
}: {
  requestId: string;
  contractors: ContractorChoice[];
  limitText: string;
}) {
  const t = useTranslations("maintenance");
  const [chosen, setChosen] = useState("");
  const { busy, errors, failed, submit } = useSubmit(`/api/maintenance/${requestId}/order`);
  const rate = contractors.find((c) => c.id === chosen);
  return (
    <form
      data-testid="order-form"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <p className="text-sm text-gray-600">{limitText}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("contractor")} required>
          <select
            name="contractorId"
            className={input}
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
          >
            <option value="">{t("choose")}</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {rate && (
            <span className="text-xs text-gray-600" data-testid="order-rate">
              {rate.agreedPrice === null
                ? t("noRate")
                : t("rateText", { price: rate.agreedPrice, hours: rate.responseHours ?? 0 })}
            </span>
          )}
          <Err name="contractorId" errors={errors} prefix="order" />
        </Field>
        <Field label={t("estimatedCost")} required>
          <input name="estimatedCost" inputMode="decimal" dir="ltr" className={input} />
          <Err name="estimatedCost" errors={errors} prefix="order" />
        </Field>
      </div>
      <Problems errors={errors} failed={failed} prefix="order" />
      <button
        type="submit"
        className="btn btn-primary self-start"
        disabled={busy}
        data-testid="order-submit"
      >
        {t("send")}
      </button>
    </form>
  );
}

/** Records the contractor's visit (date and time in Riyadh). */
export function VisitForm({ requestId, now }: { requestId: string; now: string }) {
  const t = useTranslations("maintenance");
  const { busy, errors, failed, submit } = useSubmit(`/api/maintenance/${requestId}/visit`);
  return (
    <form
      data-testid="visit-form"
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <Field label={t("visitedAt")} required>
        <input
          type="datetime-local"
          name="visitedAt"
          defaultValue={now}
          max={now}
          className={input}
        />
        <Err name="visitedAt" errors={errors} prefix="visit" />
      </Field>
      <button type="submit" className="btn btn-primary" disabled={busy} data-testid="visit-submit">
        {t("recordVisit")}
      </button>
      <div className="w-full">
        <Problems errors={errors} failed={failed} prefix="visit" />
      </div>
    </form>
  );
}

/** Finishes the order with the final cost and the invoice; adds the expense. */
export function DoneForm({ requestId }: { requestId: string }) {
  const t = useTranslations("maintenance");
  const { busy, errors, failed, submit } = useSubmit(`/api/maintenance/${requestId}/done`);
  return (
    <form
      data-testid="done-form"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <p className="text-sm text-gray-600">{t("doneHelp")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("finalCost")} required>
          <input name="finalCost" inputMode="decimal" dir="ltr" className={input} />
          <Err name="finalCost" errors={errors} prefix="done" />
        </Field>
        <Field label={t("invoice")} required>
          <input
            type="file"
            name="invoice"
            accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
            className="text-sm"
          />
          <Err name="invoice" errors={errors} prefix="done" />
        </Field>
      </div>
      <Problems errors={errors} failed={failed} prefix="done" />
      <button
        type="submit"
        className="btn btn-primary self-start"
        disabled={busy}
        data-testid="done-submit"
      >
        {t("finish")}
      </button>
    </form>
  );
}

/** Cancels the request with a reason. The request is kept. */
export function CancelForm({ requestId }: { requestId: string }) {
  const t = useTranslations("maintenance");
  const [open, setOpen] = useState(false);
  const { busy, errors, failed, submit } = useSubmit(`/api/maintenance/${requestId}/cancel`, () =>
    setOpen(false),
  );
  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-danger self-start"
        data-testid="cancel-start"
        onClick={() => setOpen(true)}
      >
        {t("cancelRequest")}
      </button>
    );
  }
  return (
    <form
      data-testid="cancel-form"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <Field label={t("cancelReason")} required>
        <textarea name="reason" rows={2} maxLength={500} className={input} />
        <Err name="reason" errors={errors} prefix="cancel" />
      </Field>
      <Problems errors={errors} failed={failed} prefix="cancel" />
      <div className="flex gap-2">
        <button
          type="submit"
          className="btn btn-danger"
          disabled={busy}
          data-testid="cancel-submit"
        >
          {t("confirmCancel")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          {t("keep")}
        </button>
      </div>
    </form>
  );
}
