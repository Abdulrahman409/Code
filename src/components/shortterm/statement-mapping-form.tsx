"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { updateStatementMappingAction } from "@/app/actions/statements";
import { FormError, useReplyKey, type FormState } from "@/components/form";

type Option = { value: string; label: string };

export type StatementMappingProps = {
  batchId: string;
  sheet: string | null;
  sheets: string[];
  headerRow: number;
  headerRows: Option[];
  columns: { index: number; header: string; field: string }[];
  fields: Option[];
  defaultPlatform: string;
  unknownStatuses: string[];
};

const selectClass = "w-full rounded border border-gray-300 bg-white px-2 py-1";

/**
 * Sheet, header row, a field for each column, the platform for a file
 * without a platform column, and a status for each unknown status word.
 * No cell values are shown here: a platform file may hold guest names.
 */
export function StatementMappingForm(props: StatementMappingProps) {
  const t = useTranslations("shortTerm.statement");
  const ti = useTranslations("import");
  const [state, action, pending] = useActionState(updateStatementMappingAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);

  return (
    <form
      key={key}
      action={action}
      data-testid="statement-mapping-form"
      className="card flex flex-col gap-4 p-5"
    >
      <h2 className="text-lg font-semibold">{ti("mappingTitle")}</h2>
      <p className="text-sm text-gray-700">{t("mappingHint")}</p>
      <FormError state={s} />
      <input type="hidden" name="batchId" value={props.batchId} />

      {props.sheets.length > 1 && (
        <label className="flex max-w-md flex-col gap-1">
          <span>{ti("sheet")}</span>
          <select name="sheet" defaultValue={props.sheet ?? ""} className={selectClass}>
            {props.sheets.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="flex max-w-md flex-col gap-1">
        <span>{ti("headerRow")}</span>
        <select
          name="headerRow"
          defaultValue={String(props.headerRow)}
          data-testid="statement-header-row"
          className={selectClass}
        >
          {props.headerRows.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex max-w-md flex-col gap-1">
        <span>{t("defaultPlatform")}</span>
        <input
          name="defaultPlatform"
          defaultValue={props.defaultPlatform}
          maxLength={60}
          data-testid="statement-default-platform"
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        />
        <span className="text-sm text-gray-600">{t("defaultPlatformHint")}</span>
      </label>

      <div className="overflow-x-auto">
        <table className="data-table" data-testid="statement-mapping-table">
          <thead>
            <tr>
              <th className="p-2 text-start">{ti("column")}</th>
              <th className="p-2 text-start">{ti("field")}</th>
            </tr>
          </thead>
          <tbody>
            {props.columns.map((c) => (
              <tr key={c.index} data-testid="statement-mapping-row" data-header={c.header}>
                <td className="p-2">{c.header || ti("columnNumber", { n: c.index + 1 })}</td>
                <td className="p-2">
                  <select
                    name={`col_${c.index}`}
                    defaultValue={c.field}
                    aria-label={c.header}
                    className={selectClass}
                  >
                    <option value="">{t("notRead")}</option>
                    {props.fields.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {props.unknownStatuses.length > 0 && (
        <fieldset data-testid="statement-unknown-statuses" className="flex flex-col gap-2">
          <legend className="font-semibold">{t("unknownStatusesTitle")}</legend>
          {props.unknownStatuses.map((word, n) => (
            <label key={word} className="flex flex-wrap items-center gap-2">
              <span className="min-w-40">«{word}»</span>
              <input type="hidden" name={`word_${n}`} value={word} />
              <select
                name={`wordval_${n}`}
                defaultValue=""
                aria-label={word}
                className="rounded border border-gray-300 bg-white px-2 py-1"
              >
                <option value="">{ti("leaveAsError")}</option>
                <option value="CONFIRMED">{t("statuses.CONFIRMED")}</option>
                <option value="CANCELLED">{t("statuses.CANCELLED")}</option>
              </select>
            </label>
          ))}
        </fieldset>
      )}

      <div>
        <button
          type="submit"
          disabled={pending}
          data-testid="statement-mapping-save"
          className="btn btn-secondary"
        >
          {ti("updatePreview")}
        </button>
      </div>
    </form>
  );
}
