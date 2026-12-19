"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveScenarioAction } from "@/app/actions/scenarios";
import { FormError, NumberField, TextField, useReplyKey, type FormState } from "@/components/form";

type Unit = { unitId: string; code: string; today: string | null };

/**
 * One scenario for a property (after-pilot item 7 step 2): a new option, an
 * edit, or the starting point (KEEP). The fields follow the kind; the server
 * checks every value again.
 */
export function ScenarioForm(props: {
  assetId: string;
  scenarioId: string | null;
  kind: "KEEP" | "LEASE" | "RENOVATE" | "SELL";
  units: Unit[];
  defaults: Record<string, string>;
  expensesHint: string;
  cancelHref: string;
}) {
  const t = useTranslations("scenarios");
  const tErr = useTranslations("form.errors");
  const [state, action, pending] = useActionState(saveScenarioAction, null);
  const s = state as FormState;
  const formKey = useReplyKey(s);
  const v = (name: string) => s?.values?.[name] ?? props.defaults[name] ?? "";
  const e = (name: string) => s?.fieldErrors?.[name];
  const { kind } = props;
  const running = kind !== "SELL";

  return (
    <form
      key={formKey}
      action={action}
      data-testid="scenario-form"
      data-kind={kind}
      className="flex flex-col gap-5"
    >
      <FormError state={s} />
      <input type="hidden" name="assetId" value={props.assetId} />
      <input type="hidden" name="kind" value={kind} />
      {props.scenarioId && <input type="hidden" name="scenarioId" value={props.scenarioId} />}

      <div className="grid gap-4 sm:grid-cols-2">
        {kind !== "KEEP" && (
          <TextField
            name="name"
            label={t("name")}
            defaultValue={v("name")}
            error={e("name")}
            required
          />
        )}
        {running && (
          <>
            <NumberField
              name="rentGrowthPercent"
              label={t("growth")}
              hint={t("growthHint")}
              defaultValue={v("rentGrowthPercent")}
              error={e("rentGrowthPercent")}
              decimal
            />
            <NumberField
              name="annualExpenses"
              label={t("annualExpenses")}
              hint={props.expensesHint}
              defaultValue={v("annualExpenses")}
              error={e("annualExpenses")}
              decimal
            />
          </>
        )}
        {kind === "RENOVATE" && (
          <>
            <NumberField
              name="worksCost"
              label={t("worksCost")}
              hint={t("worksCostHint")}
              defaultValue={v("worksCost")}
              error={e("worksCost")}
              decimal
              required
            />
            <NumberField
              name="worksMonths"
              label={t("worksMonths")}
              hint={t("worksMonthsHint")}
              defaultValue={v("worksMonths")}
              error={e("worksMonths")}
              required
            />
          </>
        )}
        {kind === "SELL" && (
          <>
            <NumberField
              name="salePrice"
              label={t("salePrice")}
              hint={t("salePriceHint")}
              defaultValue={v("salePrice")}
              error={e("salePrice")}
              decimal
              required
            />
            <NumberField
              name="sellingCosts"
              label={t("sellingCosts")}
              defaultValue={v("sellingCosts")}
              error={e("sellingCosts")}
              decimal
            />
          </>
        )}
      </div>

      {running && (
        <section className="flex flex-col gap-2">
          <h2 className="panel-title">{t("unitsTitle")}</h2>
          {props.units.length === 0 ? (
            <p className="text-sm text-gray-600">{t("noUnits")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t("unit")}</th>
                    <th scope="col">{t("today")}</th>
                    <th scope="col">{t("unitRent")}</th>
                    <th scope="col">{t("fromMonth")}</th>
                  </tr>
                </thead>
                <tbody>
                  {props.units.map((u, i) => (
                    <tr key={u.unitId} data-testid="scenario-unit-row" data-unit={u.code}>
                      <th scope="row" className="font-mono">
                        {u.code}
                        <input type="hidden" name={`unit_${i}`} value={u.unitId} />
                      </th>
                      <td className="num">{u.today ?? t("vacant")}</td>
                      {(["rent", "from"] as const).map((f) => (
                        <td key={f} className="w-44">
                          <input
                            name={`${f}_${i}`}
                            inputMode={f === "rent" ? "decimal" : "numeric"}
                            dir="ltr"
                            aria-label={`${t(f === "rent" ? "unitRent" : "fromMonth")} ${u.code}`}
                            defaultValue={v(`${f}_${i}`)}
                            aria-invalid={e(`${f}_${i}`) ? true : undefined}
                            className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
                          />
                          {e(`${f}_${i}`) && (
                            <span role="alert" className="block text-sm text-red-700">
                              {tErr(e(`${f}_${i}`)!)}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <TextField name="note" label={t("note")} defaultValue={v("note")} error={e("note")} />

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={pending}
          data-testid="scenario-save"
          className="btn btn-primary"
        >
          {t("save")}
        </button>
        <Link href={props.cancelHref} className="btn btn-secondary">
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
