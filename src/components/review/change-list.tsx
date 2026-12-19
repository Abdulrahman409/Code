import { fieldLabel, fieldValue, type Names } from "@/lib/review/display";
import type { ChangeEntry } from "@/lib/review/service";

type Translate = Parameters<typeof fieldLabel>[0];

/**
 * A list of audit entries, each with its fields before and after. Used by
 * the review screen (changes since approval) and the asset history page.
 */
export function ChangeList({
  entries,
  t,
  names,
  what,
}: {
  entries: ChangeEntry[];
  t: Translate & ((key: string, values?: Record<string, string>) => string);
  names: Names;
  /** Names the record an entry is about, e.g. "Unit 101". */
  what: (entity: string, entityId: string) => string;
}) {
  return (
    <ol className="flex flex-col gap-4">
      {entries.map((c) => (
        <li key={c.id} data-testid="change" data-entity={c.entity} className="border-t pt-2">
          <p className="text-sm text-gray-600">
            {names.dateTime(c.at)} · {c.userId ? (names.users.get(c.userId) ?? "—") : "—"} ·{" "}
            {what(c.entity, c.entityId)} · {t(`review.action.${c.action}`)}
          </p>
          {c.fields.length > 0 && (
            <table className="data-table mt-1">
              <thead>
                <tr>
                  <th className="p-1 text-start">{t("review.field")}</th>
                  {c.action !== "CREATE" && (
                    <th className="p-1 text-start">{t("review.before")}</th>
                  )}
                  <th className="p-1 text-start">{t("review.after")}</th>
                </tr>
              </thead>
              <tbody>
                {c.fields.map((f) => (
                  <tr
                    key={f.field}

                    data-testid="change-field"
                    data-field={f.field}
                  >
                    <td className="p-1">{fieldLabel(t, c.entity, f.field)}</td>
                    {c.action !== "CREATE" && (
                      <td className="p-1" dir="auto" data-testid="before">
                        {fieldValue(t, names, c.entity, f.field, f.before)}
                      </td>
                    )}
                    <td className="p-1" dir="auto" data-testid="after">
                      {fieldValue(t, names, c.entity, f.field, f.after)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </li>
      ))}
    </ol>
  );
}
