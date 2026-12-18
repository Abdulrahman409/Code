"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveDocumentTypeAction } from "@/app/actions/settings";
import { FormError, NumberField, TextField, useReplyKey, type FormState } from "@/components/form";
import { ASSET_TYPES, UNIT_TYPES, type DocumentTypeRow } from "@/lib/compliance/type-lists";

/** Adds a document type, or edits one. The level is chosen once, when adding. */
function DocumentTypeForm({ initial }: { initial?: DocumentTypeRow }) {
  const t = useTranslations("complianceSetup");
  const ta = useTranslations("assets.types");
  const tu = useTranslations("unitForm.types");
  const [state, action, pending] = useActionState(saveDocumentTypeAction, null);
  const s = state as FormState;
  const [level, setLevel] = useState<"PROPERTY" | "UNIT">(initial?.level ?? "PROPERTY");
  const key = useReplyKey(s, (next) => {
    if (next && !next.ok && next.values?.level) setLevel(next.values.level as "PROPERTY" | "UNIT");
  });
  const [open, setOpen] = useState(false);
  const editing = Boolean(initial);
  const failed = s && !s.ok;
  const text = (name: string, stored: string) => (failed ? (s.values?.[name] ?? "") : stored);
  const isChecked = (name: string, stored: boolean) =>
    failed ? s.values?.[name] === "on" : stored;

  if (!open) {
    return (
      <button
        type="button"
        className={`btn ${editing ? "btn-secondary py-1" : "btn-primary"} self-start`}
        data-testid={editing ? "doc-type-edit" : "doc-type-new"}
        onClick={() => setOpen(true)}
      >
        {editing ? t("edit") : t("add")}
      </button>
    );
  }

  const choices =
    level === "PROPERTY"
      ? ASSET_TYPES.map((v) => ({
          name: `asset_${v}`,
          label: ta(v),
          stored: initial?.requiredAssetTypes.includes(v) ?? false,
        }))
      : UNIT_TYPES.map((v) => ({
          name: `unit_${v}`,
          label: tu(v),
          stored: initial?.requiredUnitTypes.includes(v) ?? false,
        }));

  return (
    <form
      key={key}
      action={action}
      data-testid="doc-type-form"
      className="flex w-full flex-col gap-4 rounded-md border border-line p-4"
    >
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <FormError state={s} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="name"
          label={t("name")}
          defaultValue={text("name", initial?.name ?? "")}
          error={s?.fieldErrors?.name}
          required
        />
        {editing ? (
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-gray-700">{t("level")}</span>
            <span data-testid="doc-type-level">{t(`levels.${level}`)}</span>
            <span className="text-xs text-gray-600">{t("levelFixed")}</span>
          </div>
        ) : (
          <fieldset className="flex flex-col gap-1.5 text-sm">
            <legend className="mb-1.5 font-medium text-gray-700">{t("level")}</legend>
            {(["PROPERTY", "UNIT"] as const).map((v) => (
              <label key={v} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="level"
                  value={v}
                  checked={level === v}
                  onChange={() => setLevel(v)}
                  data-testid={`doc-type-level-${v}`}
                />
                {t(`levels.${v}`)}
              </label>
            ))}
          </fieldset>
        )}
        <NumberField
          name="leadDays"
          label={t("leadDays")}
          hint={t("leadDaysHint")}
          defaultValue={text("leadDays", String(initial?.leadDays ?? 30))}
          error={s?.fieldErrors?.leadDays}
          required
        />
        <TextField
          name="defaultAuthority"
          label={t("defaultAuthority")}
          defaultValue={text("defaultAuthority", initial?.defaultAuthority ?? "")}
          error={s?.fieldErrors?.defaultAuthority}
        />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
        <input
          type="checkbox"
          name="expires"
          defaultChecked={isChecked("expires", initial?.expires ?? true)}
          className="size-4"
          data-testid="doc-type-expires"
        />
        {t("expires")}
      </label>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium text-gray-700">
          {level === "PROPERTY" ? t("requiredAssets") : t("requiredUnits")}
        </legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {choices.map((c) => (
            <label key={c.name} className="flex items-center gap-2">
              <input
                type="checkbox"
                name={c.name}
                defaultChecked={isChecked(c.name, c.stored)}
                className="size-4"
                data-testid={`doc-type-${c.name}`}
              />
              {c.label}
            </label>
          ))}
        </div>
        <span className="text-xs text-gray-600">{t("requiredHint")}</span>
      </fieldset>
      {editing && (
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            name="active"
            defaultChecked={isChecked("active", initial!.active)}
            className="size-4"
            data-testid="doc-type-active"
          />
          {t("active")}
        </label>
      )}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary"
          data-testid="doc-type-save"
        >
          {t("save")}
        </button>
        {s?.ok && (
          <span role="status" className="text-sm text-green-800" data-testid="doc-type-saved">
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}

/** The company's document types, each with what it needs and its alert days. */
export function DocumentTypesForm({ rows }: { rows: DocumentTypeRow[] }) {
  const t = useTranslations("complianceSetup");
  const ta = useTranslations("assets.types");
  const tu = useTranslations("unitForm.types");
  return (
    <div data-testid="doc-types" className="flex flex-col gap-3">
      <p className="text-sm text-gray-600">{t("help")}</p>
      {rows.length === 0 && (
        <p data-testid="doc-types-empty" className="text-sm text-amber-800">
          {t("empty")}
        </p>
      )}
      <ul className="flex flex-col">
        {rows.map((row) => {
          const required =
            row.level === "PROPERTY"
              ? row.requiredAssetTypes.map((v) => ta(v))
              : row.requiredUnitTypes.map((v) => tu(v));
          return (
            <li
              key={row.id}
              data-testid="doc-type-row"
              data-name={row.name}
              className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">
                  {row.name}
                  {!row.active && (
                    <span className="ms-2 text-xs text-gray-600">{t("inactive")}</span>
                  )}
                </p>
                <p className="text-sm text-gray-600" data-testid="doc-type-summary">
                  {t(`levels.${row.level}`)} ·{" "}
                  {row.expires ? t("alertDays", { days: row.leadDays }) : t("noExpiry")} ·{" "}
                  {required.length
                    ? t("requiredFor", { list: required.join("، ") })
                    : t("notRequired")}
                </p>
              </div>
              <DocumentTypeForm initial={row} />
            </li>
          );
        })}
      </ul>
      <DocumentTypeForm />
    </div>
  );
}
