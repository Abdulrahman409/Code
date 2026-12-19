"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { citiesByRegion } from "@/lib/cities/list";

/**
 * Small form building blocks shared by the register forms.
 * Labels and errors come from the message files; layout uses logical
 * properties so it works right-to-left and left-to-right.
 */

const inputClass =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-xs placeholder:text-gray-500";

export type FormState = {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
} | null;

/** The value to show: what the user just submitted, else the stored value. */
export function valueOf(state: FormState, initial: Record<string, string>, name: string) {
  return state?.values?.[name] ?? initial[name] ?? "";
}

/**
 * React resets a form after its action runs, and select boxes do not come back
 * from their default value. Using this number as the form's `key` rebuilds the
 * form after each reply, so every field starts from the submitted values.
 * `onReply` lets a form re-read state it keeps itself (such as the chosen type).
 */
export function useReplyKey(state: FormState, onReply?: (state: FormState) => void) {
  const [seen, setSeen] = useState(state);
  const [key, setKey] = useState(0);
  if (state !== seen) {
    setSeen(state);
    setKey(key + 1);
    onReply?.(state);
  }
  return key;
}

function FieldError({ error }: { error?: string }) {
  const t = useTranslations("form.errors");
  if (!error) return null;
  return (
    <span role="alert" className="text-sm text-red-700">
      {t(error)}
    </span>
  );
}

export function TextField(props: {
  name: string;
  label: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  type?: "text" | "email" | "tel" | "date";
  inputMode?: "decimal" | "numeric" | "text";
  dir?: "ltr" | "rtl";
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-700">
        {props.label}
        {props.required && <span className="ms-1 text-red-700">*</span>}
      </span>
      <input
        name={props.name}
        type={props.type ?? "text"}
        inputMode={props.inputMode}
        dir={props.dir}
        defaultValue={props.defaultValue}
        aria-invalid={props.error ? true : undefined}
        className={inputClass}
      />
      {props.hint && <span className="text-xs text-gray-600">{props.hint}</span>}
      <FieldError error={props.error} />
    </label>
  );
}

/** Numbers and money: typed left to right, checked on the server. */
export function NumberField(
  props: Omit<Parameters<typeof TextField>[0], "inputMode" | "dir"> & { decimal?: boolean },
) {
  return <TextField {...props} inputMode={props.decimal ? "decimal" : "numeric"} dir="ltr" />;
}

export function SelectField(props: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  error?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-700">
        {props.label}
        {props.required && <span className="ms-1 text-red-700">*</span>}
      </span>
      <select
        name={props.name}
        defaultValue={props.onChange ? undefined : props.defaultValue}
        value={props.onChange ? props.value : undefined}
        onChange={props.onChange ? (e) => props.onChange!(e.target.value) : undefined}
        aria-invalid={props.error ? true : undefined}
        className={inputClass}
      >
        {props.placeholder !== undefined && <option value="">{props.placeholder}</option>}
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldError error={props.error} />
    </label>
  );
}

export function Fieldset({
  legend,
  children,
  testId,
}: {
  legend: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <fieldset data-testid={testId} className="card">
      {/* The legend is read by screen readers; the visible title bar matches the panels. */}
      <legend className="sr-only">{legend}</legend>
      <div aria-hidden="true" className="border-b border-line px-5 py-3 text-base font-semibold">
        {legend}
      </div>
      <div className="grid gap-4 p-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function FormError({ state }: { state: FormState }) {
  const t = useTranslations();
  if (!state || state.ok) return null;
  const message =
    state.fieldErrors?._form !== undefined
      ? t(`form.errors.${state.fieldErrors._form}`)
      : state.error === "invalid"
        ? t("common.invalid")
        : t("common.forbidden");
  return (
    <p
      role="alert"
      data-testid="form-error"
      className="rounded border border-red-200 bg-red-50 p-3 text-red-800"
    >
      {message}
    </p>
  );
}

/**
 * City select, cities grouped by region (item 13). The list is in our code
 * (src/lib/cities/list.ts), so the browser loads nothing extra.
 */
export function CityField(props: {
  name?: string;
  label: string;
  placeholder: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  error?: string;
  required?: boolean;
}) {
  const locale = useLocale();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-700">
        {props.label}
        {props.required && <span className="ms-1 text-red-700">*</span>}
      </span>
      <select
        name={props.name ?? "city"}
        data-testid="city-select"
        defaultValue={props.onChange ? undefined : props.defaultValue}
        value={props.onChange ? props.value : undefined}
        onChange={props.onChange ? (e) => props.onChange!(e.target.value) : undefined}
        aria-invalid={props.error ? true : undefined}
        className={inputClass}
      >
        <option value="">{props.placeholder}</option>
        {citiesByRegion(locale).map((g) => (
          <optgroup key={g.region} label={g.region}>
            {g.cities.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <FieldError error={props.error} />
    </label>
  );
}
