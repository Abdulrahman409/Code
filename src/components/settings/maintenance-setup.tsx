"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import {
  saveJobTypeAction,
  saveTileMappingAction,
  updateApprovalLimitAction,
} from "@/app/actions/settings";
import { Icon } from "@/components/icons";
import { FormError, NumberField, TextField, useReplyKey, type FormState } from "@/components/form";
import type { JobTypeRow } from "@/lib/maintenance/job-types";
import type { TileMapping } from "@/lib/maintenance/tile-settings";
import { TENANT_CATEGORIES, TILE_ICONS } from "@/lib/maintenance/tiles";

/** The cost above which a work order waits for the portfolio manager. */
export function ApprovalLimitForm({ limit }: { limit: string | null }) {
  const t = useTranslations("maintenanceSetup");
  const [state, action, pending] = useActionState(updateApprovalLimitAction, null);
  const s = state as FormState;
  return (
    <form action={action} data-testid="approval-limit-form" className="flex flex-col gap-3">
      <h3 className="font-semibold">{t("limitTitle")}</h3>
      <p className="text-sm text-gray-600">{t("limitHelp")}</p>
      {limit === null && (
        <p data-testid="approval-limit-missing" className="text-sm text-amber-800">
          {t("limitMissing")}
        </p>
      )}
      <FormError state={s} />
      <div className="max-w-xs">
        <NumberField
          name="limit"
          label={t("limit")}
          decimal
          defaultValue={s?.values?.limit ?? limit ?? ""}
          error={s?.fieldErrors?.limit}
          required
        />
      </div>
      {s?.ok && (
        <p role="status" data-testid="approval-limit-saved" className="text-sm text-green-800">
          {t("limitSaved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="approval-limit-save"
        className="self-start btn btn-primary"
      >
        {t("save")}
      </button>
    </form>
  );
}

/** One job type: rename it or switch it off. */
function JobTypeEdit({ row }: { row: JobTypeRow }) {
  const t = useTranslations("maintenanceSetup");
  const [state, action, pending] = useActionState(saveJobTypeAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  return (
    <form
      key={key}
      action={action}
      data-testid="job-type-row"
      data-name={row.name}
      className="flex flex-wrap items-end gap-3 border-b border-line py-3 last:border-b-0"
    >
      <input type="hidden" name="id" value={row.id} />
      <div className="min-w-48 flex-1">
        <TextField
          name="name"
          label={t("jobTypeName")}
          defaultValue={s?.values?.name ?? row.name}
          error={s?.fieldErrors?.name}
          required
        />
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm font-medium text-gray-700">
        <input
          type="checkbox"
          name="active"
          defaultChecked={s && !s.ok ? s.values?.active === "on" : row.active}
          className="size-4"
          data-testid="job-type-active"
        />
        {t("jobTypeActive")}
      </label>
      <button
        type="submit"
        disabled={pending}
        data-testid="job-type-save"
        className="btn btn-secondary"
      >
        {t("save")}
      </button>
      {s?.ok && (
        <span role="status" className="pb-2 text-sm text-green-800">
          {t("jobTypeSaved")}
        </span>
      )}
    </form>
  );
}

/** Adds a job type to the company list. */
function JobTypeAdd() {
  const t = useTranslations("maintenanceSetup");
  const [state, action, pending] = useActionState(saveJobTypeAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  return (
    <form
      key={key}
      action={action}
      data-testid="job-type-add"
      className="flex flex-wrap items-end gap-3 pt-3"
    >
      <input type="hidden" name="active" value="true" />
      <div className="min-w-48 flex-1">
        <TextField
          name="name"
          label={t("jobTypeNew")}
          defaultValue={s && !s.ok ? s.values?.name : ""}
          error={s?.fieldErrors?.name}
          required
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        data-testid="job-type-add-save"
        className="btn btn-primary"
      >
        {t("add")}
      </button>
    </form>
  );
}

export function JobTypesForm({ rows }: { rows: JobTypeRow[] }) {
  const t = useTranslations("maintenanceSetup");
  return (
    <div data-testid="job-types" className="flex flex-col">
      <h3 className="font-semibold">{t("jobTypesTitle")}</h3>
      <p className="text-sm text-gray-600">{t("jobTypesHelp")}</p>
      {rows.length === 0 && (
        <p data-testid="job-types-empty" className="pt-2 text-sm text-amber-800">
          {t("jobTypesEmpty")}
        </p>
      )}
      {rows.map((row) => (
        <JobTypeEdit key={row.id} row={row} />
      ))}
      <JobTypeAdd />
    </div>
  );
}

/**
 * The six tiles on the tenant's report page and the job type each becomes
 * (design gaps D18). A tile left empty is not shown to tenants.
 */
export function TenantTilesForm({
  mapping,
  jobTypes,
}: {
  mapping: TileMapping;
  jobTypes: JobTypeRow[];
}) {
  const t = useTranslations("maintenanceSetup");
  const tc = useTranslations("tenantLink.categories");
  const [state, action, pending] = useActionState(saveTileMappingAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  const active = jobTypes.filter((j) => j.active);
  return (
    <form key={key} action={action} data-testid="tenant-tiles-form" className="flex flex-col gap-3">
      <h3 className="font-semibold">{t("tilesTitle")}</h3>
      <p className="text-sm text-gray-600">{t("tilesHelp")}</p>
      <FormError state={s} />
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {TENANT_CATEGORIES.map((c) => (
          <label
            key={c}
            className="flex items-center gap-3 text-sm"
            data-testid="tile-row"
            data-category={c}
          >
            <span className="flex w-40 shrink-0 items-center gap-2 font-medium text-gray-700">
              <Icon name={TILE_ICONS[c]} className="size-4 text-gray-500" />
              {tc(c)}
            </span>
            <select
              name={c}
              defaultValue={s && !s.ok ? (s.values?.[c] ?? "") : (mapping[c] ?? "")}
              className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1.5"
              data-testid="tile-job-type"
            >
              <option value="">{t("tileHidden")}</option>
              {active.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
            {s?.fieldErrors?.[c] && (
              <span role="alert" className="text-xs text-red-700">
                {t("tileInvalid")}
              </span>
            )}
          </label>
        ))}
      </div>
      {s?.ok && (
        <p role="status" data-testid="tiles-saved" className="text-sm text-green-800">
          {t("tilesSaved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="tiles-save"
        className="self-start btn btn-primary"
      >
        {t("save")}
      </button>
    </form>
  );
}
