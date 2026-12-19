import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { fieldLabel, fieldValue, type Names } from "@/lib/review/display";
import { stampFormatter } from "@/lib/review/names";
import type { ChangeEntry } from "@/lib/review/service";

/**
 * The collapsible activity log at the bottom of a record's page: a hairline
 * timeline, newest first. Each entry reads
 * "[2026-12-19 14:05] · Name (Role) · what · action", then one line per
 * field: "Annual rent: from 48,000.00 to 52,000.00".
 */
export async function ActivityLog({
  entries,
  truncated,
  names,
  what,
  moreHref,
  testId = "activity-log",
  inline = false,
  open = false,
}: {
  entries: ChangeEntry[];
  truncated: boolean;
  names: Names;
  /** Names the record an entry is about, e.g. "Unit 101". */
  what: (entity: string, entityId: string) => string;
  /** The full history page, when there is one. */
  moreHref?: string;
  testId?: string;
  /** Inside another panel (a compliance row): no card of its own. */
  inline?: boolean;
  /** Start open (in the drawer). */
  open?: boolean;
}) {
  const t = await getTranslations();
  const stamp = stampFormatter();
  const who = (userId: string | null) => {
    if (!userId) return t("activity.noUser");
    const name = names.users.get(userId) ?? "—";
    const role = names.roles?.get(userId);
    return role ? `${name} (${t(`roles.${role}`)})` : name;
  };

  return (
    <details
      className={inline ? "group text-sm" : "card panel group"}
      data-testid={testId}
      data-count={entries.length}
      open={open}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <span className={inline ? "text-gray-600" : "panel-title mb-0"}>{t("activity.title")}</span>
        <span className="text-sm text-gray-600">
          {t("activity.count", { count: entries.length })}
          <span
            aria-hidden
            className="ms-2 inline-block transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </span>
      </summary>
      <div className={inline ? "mt-2" : "mt-4"}>
        {entries.length === 0 ? (
          <p className="text-sm text-gray-600" data-testid="activity-empty">
            {t("activity.empty")}
          </p>
        ) : (
          <ol className="flex flex-col gap-4 border-s border-gray-200 ps-4">
            {entries.map((c) => (
              <li
                key={c.id}
                className="relative"
                data-testid="activity-entry"
                data-entity={c.entity}
                data-action={c.action}
              >
                <span
                  aria-hidden
                  className="absolute -start-[1.3rem] top-1.5 size-2 rounded-full border border-gray-300 bg-white"
                />
                <p className="text-sm text-gray-600">
                  <span className="code text-gray-900" dir="ltr" data-testid="activity-stamp">
                    [{stamp(c.at)}]
                  </span>{" "}
                  · <span data-testid="activity-user">{who(c.userId)}</span> ·{" "}
                  {what(c.entity, c.entityId)} ·{" "}
                  <span className="font-semibold text-gray-900">
                    {t(`review.action.${c.action}`)}
                  </span>
                </p>
                {c.fields.length > 0 && (
                  <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                    {c.fields.map((f) => {
                      const label = fieldLabel(t, c.entity, f.field);
                      const value = (v: unknown, id: string) => {
                        const text = fieldValue(t, names, c.entity, f.field, v);
                        return function Value() {
                          return (
                            <bdi className="font-medium" data-testid={id}>
                              {text}
                            </bdi>
                          );
                        };
                      };
                      return (
                        <li key={f.field} data-testid="activity-field" data-field={f.field}>
                          {c.action === "CREATE"
                            ? t.rich("activity.set", {
                                field: label,
                                after: value(f.after, "after"),
                              })
                            : t.rich("activity.change", {
                                field: label,
                                before: value(f.before, "before"),
                                after: value(f.after, "after"),
                              })}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-4 text-xs text-gray-600">
          {truncated ? t("activity.latest", { count: entries.length }) + " " : ""}
          {t("activity.note")}
          {moreHref && (
            <>
              {" "}
              <Link href={moreHref} className="link" data-testid="activity-more">
                {t("activity.more")}
              </Link>
            </>
          )}
        </p>
      </div>
    </details>
  );
}
