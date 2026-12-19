"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveSharesAction } from "@/app/actions/register";
import { FormError, useReplyKey, type FormState } from "@/components/form";

type Row = { key: number; ownerId: string; parts: string };

const WHOLE = /^\d{1,7}$/;
const toNumber = (v: string) => (WHOLE.test(v.trim()) ? Number(v.trim()) : null);

/** Rows from the last reply (owner_<i>, parts_<i>), else from the saved shares. */
function startRows(
  values: Record<string, string> | undefined,
  initial: { ownerId: string; parts: number }[],
  leadOwnerId: string,
): Row[] {
  if (values) {
    const indexes = Object.keys(values)
      .map((k) => /^owner_(\d+)$/.exec(k)?.[1])
      .filter((v): v is string => v !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
    const rows = indexes.map((i) => ({
      key: i,
      ownerId: values[`owner_${i}`] ?? "",
      parts: values[`parts_${i}`] ?? "",
    }));
    if (rows.length > 0) return rows;
  }
  const lead = initial.find((r) => r.ownerId === leadOwnerId);
  const others = initial.filter((r) => r.ownerId !== leadOwnerId);
  return [
    { key: 0, ownerId: leadOwnerId, parts: lead ? String(lead.parts) : "" },
    ...others.map((r, i) => ({ key: i + 1, ownerId: r.ownerId, parts: String(r.parts) })),
  ];
}

/**
 * Co-owners of a property, as parts of a total on the deed (decided
 * 19 December 2026). The lead owner is always the first row. An empty total
 * means the lead owner holds the whole property. The server checks every
 * rule again (src/lib/shares/rules.ts).
 */
export function SharesForm(props: {
  assetId: string;
  leadOwnerId: string;
  owners: { id: string; name: string }[];
  initialTotal: number | null;
  initialRows: { ownerId: string; parts: number }[];
  cancelHref: string;
  locale: string;
}) {
  const t = useTranslations("shares");
  const tForm = useTranslations("assetForm");
  const tErr = useTranslations("form.errors");
  const [state, action, pending] = useActionState(saveSharesAction, null);
  const s = state as FormState;
  const [total, setTotal] = useState(s?.values?.total ?? props.initialTotal?.toString() ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    startRows(s?.values, props.initialRows, props.leadOwnerId),
  );
  const formKey = useReplyKey(s, (next) => {
    if (next?.values) {
      setTotal(next.values.total ?? "");
      setRows(startRows(next.values, props.initialRows, props.leadOwnerId));
    }
  });
  const e = (name: string) => s?.fieldErrors?.[name];
  const name = new Map(props.owners.map((o) => [o.id, o.name]));
  const totalNumber = toNumber(total);
  const sum = rows.reduce((acc, r) => acc + (toNumber(r.parts) ?? 0), 0);
  const nextKey = Math.max(...rows.map((r) => r.key)) + 1;
  const percent = (parts: string) => {
    const p = toNumber(parts);
    if (p === null || !totalNumber) return "";
    return new Intl.NumberFormat(props.locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA", {
      style: "percent",
      maximumFractionDigits: 2,
    }).format(p / totalNumber);
  };
  const update = (key: number, change: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const shared = total.trim() !== "";

  return (
    <form key={formKey} action={action} data-testid="shares-form" className="flex flex-col gap-4">
      <FormError state={s} />
      <input type="hidden" name="assetId" value={props.assetId} />
      <div className="card panel flex flex-col gap-4">
        <div className="max-w-xs">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700">{t("total")}</span>
            <input
              name="total"
              inputMode="numeric"
              dir="ltr"
              value={total}
              onChange={(ev) => setTotal(ev.target.value)}
              aria-invalid={e("total") ? true : undefined}
              data-testid="shares-total"
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-xs"
            />
            <span className="text-xs text-gray-600">{t("totalHint")}</span>
            {e("total") && (
              <span role="alert" className="text-sm text-red-700">
                {tErr(e("total")!)}
              </span>
            )}
          </label>
        </div>

        {shared && (
          <>
            <table className="data-table" data-testid="shares-rows">
              <thead>
                <tr>
                  <th scope="col">{t("owner")}</th>
                  <th scope="col">{t("parts")}</th>
                  <th scope="col">{t("percent")}</th>
                  <th scope="col">
                    <span className="sr-only">{t("remove")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const lead = r.ownerId === props.leadOwnerId && r.key === 0;
                  const taken = new Set(rows.filter((o) => o.key !== r.key).map((o) => o.ownerId));
                  return (
                    <tr key={r.key} data-testid="share-row">
                      <td>
                        {lead ? (
                          <>
                            <input type="hidden" name={`owner_${r.key}`} value={r.ownerId} />
                            <span className="font-medium">{name.get(r.ownerId)}</span>{" "}
                            <span className="text-xs text-gray-600">{t("lead")}</span>
                          </>
                        ) : (
                          <select
                            name={`owner_${r.key}`}
                            aria-label={t("owner")}
                            value={r.ownerId}
                            onChange={(ev) => update(r.key, { ownerId: ev.target.value })}
                            aria-invalid={e(`owner_${r.key}`) ? true : undefined}
                            className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="">{t("chooseOwner")}</option>
                            {props.owners
                              .filter((o) => o.id !== props.leadOwnerId && !taken.has(o.id))
                              .concat(
                                props.owners.filter((o) => o.id === r.ownerId && taken.has(o.id)),
                              )
                              .map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name}
                                </option>
                              ))}
                          </select>
                        )}
                        {e(`owner_${r.key}`) && (
                          <span role="alert" className="block text-sm text-red-700">
                            {tErr(e(`owner_${r.key}`)!)}
                          </span>
                        )}
                      </td>
                      <td className="w-32">
                        <input
                          name={`parts_${r.key}`}
                          inputMode="numeric"
                          dir="ltr"
                          aria-label={t("parts")}
                          value={r.parts}
                          onChange={(ev) => update(r.key, { parts: ev.target.value })}
                          aria-invalid={e(`parts_${r.key}`) ? true : undefined}
                          className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
                        />
                        {e(`parts_${r.key}`) && (
                          <span role="alert" className="block text-sm text-red-700">
                            {tErr(e(`parts_${r.key}`)!)}
                          </span>
                        )}
                      </td>
                      <td className="num w-24" data-testid="share-percent">
                        {percent(r.parts)}
                      </td>
                      <td className="w-20">
                        {!lead && (
                          <button
                            type="button"
                            className="link text-sm"
                            onClick={() => setRows((list) => list.filter((o) => o.key !== r.key))}
                          >
                            {t("remove")}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                data-testid="add-share-row"
                className="btn btn-secondary"
                onClick={() =>
                  setRows((list) => [...list, { key: nextKey, ownerId: "", parts: "" }])
                }
              >
                {t("add")}
              </button>
              <p
                data-testid="shares-sum"
                data-match={totalNumber !== null && sum === totalNumber ? "yes" : "no"}
                className={
                  totalNumber !== null && sum === totalNumber
                    ? "text-sm text-green-800"
                    : "text-sm text-amber-800"
                }
              >
                {t("sum", { sum, total: totalNumber ?? "—" })}
              </p>
            </div>
          </>
        )}
      </div>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          data-testid="shares-save"
          disabled={pending}
          className="btn btn-primary"
        >
          {tForm("save")}
        </button>
        <Link href={props.cancelHref} className="link">
          {tForm("cancel")}
        </Link>
      </div>
    </form>
  );
}
