"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { updateMappingAction } from "@/app/actions/import";
import { CityField, FormError, useReplyKey, type FormState } from "@/components/form";

type Option = { value: string; label: string };

export type MappingFormProps = {
  batchId: string;
  /** Sheets of a workbook; the select shows only when there are two or more. */
  sheet: string | null;
  sheets: string[];
  headerRow: number;
  headerRows: Option[];
  columns: { index: number; header: string; sample: string; field: string }[];
  fields: Option[];
  unknownWords: { field: string; label: string; words: string[]; options: Option[] }[];
  /** City for every row of a file without a city column. */
  defaultCity: string;
};

const selectClass = "w-full rounded border border-gray-300 bg-white px-2 py-1";

/** Header row, a field for each column, and a register value for each unknown word. */
export function MappingForm(props: MappingFormProps) {
  const t = useTranslations("import");
  const [state, action, pending] = useActionState(updateMappingAction, null);
  const s = state as FormState;
  const formKey = useReplyKey(s);

  return (
    <form
      key={formKey}
      action={action}
      data-testid="mapping-form"
      className="flex flex-col gap-4 card p-5"
    >
      <h2 className="text-lg font-semibold">{t("mappingTitle")}</h2>
      <p className="text-sm text-gray-700">{t("mappingHint")}</p>
      <FormError state={s} />
      <input type="hidden" name="batchId" value={props.batchId} />

      {props.sheets.length > 1 && (
        <label className="flex max-w-md flex-col gap-1">
          <span>{t("sheet")}</span>
          <select
            name="sheet"
            defaultValue={props.sheet ?? ""}
            data-testid="sheet-select"
            className={selectClass}
          >
            {props.sheets.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <span className="text-sm text-gray-600">{t("sheetHint")}</span>
        </label>
      )}

      <label className="flex max-w-md flex-col gap-1">
        <span>{t("headerRow")}</span>
        <select
          name="headerRow"
          defaultValue={String(props.headerRow)}
          data-testid="header-row"
          className={selectClass}
        >
          {props.headerRows.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <div className="flex max-w-md flex-col gap-1" data-testid="default-city">
        <CityField
          name="defaultCity"
          label={t("defaultCity")}
          placeholder="—"
          defaultValue={props.defaultCity}
        />
        <span className="text-sm text-gray-600">{t("defaultCityHint")}</span>
      </div>

      <div className="overflow-x-auto">
        <table data-testid="mapping-table" className="data-table">
          <thead>
            <tr>
              <th className="p-2 text-start">{t("column")}</th>
              <th className="p-2 text-start">{t("sample")}</th>
              <th className="p-2 text-start">{t("field")}</th>
            </tr>
          </thead>
          <tbody>
            {props.columns.map((c) => (
              <tr
                key={c.index}

                data-testid="mapping-row"
                data-header={c.header}
              >
                <td className="p-2">{c.header || t("columnNumber", { n: c.index + 1 })}</td>
                <td className="p-2 text-gray-600">{c.sample}</td>
                <td className="p-2">
                  <select
                    name={`col_${c.index}`}
                    defaultValue={c.field}
                    aria-label={c.header}
                    className={selectClass}
                  >
                    <option value="">{t("notImported")}</option>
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

      {props.unknownWords.length > 0 && (
        <fieldset data-testid="unknown-words" className="flex flex-col gap-2">
          <legend className="font-semibold">{t("unknownWordsTitle")}</legend>
          <p className="text-sm text-gray-700">{t("unknownWordsHint")}</p>
          {props.unknownWords.flatMap((u) =>
            u.words.map((word, n) => (
              <label key={`${u.field}-${n}`} className="flex flex-wrap items-center gap-2">
                <span className="min-w-40">
                  {u.label}: «{word}»
                </span>
                <input type="hidden" name={`word_${u.field}_${n}`} value={word} />
                <select
                  name={`wordval_${u.field}_${n}`}
                  defaultValue=""
                  aria-label={`${u.label}: ${word}`}
                  className="rounded border border-gray-300 bg-white px-2 py-1"
                >
                  <option value="">{t("leaveAsError")}</option>
                  {u.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            )),
          )}
        </fieldset>
      )}

      <div>
        <button
          type="submit"
          disabled={pending}
          data-testid="mapping-save"
          className="btn btn-secondary"
        >
          {t("updatePreview")}
        </button>
      </div>
    </form>
  );
}
