import { getTranslations } from "next-intl/server";
import { can } from "@/lib/authz/permissions";
import type { UserContext } from "@/lib/authz/types";
import { listDocumentTypes } from "@/lib/compliance/document-types";
import { complianceFor, type FileRow } from "@/lib/compliance/queries";
import type { ScopedDb } from "@/lib/db/scoped";
import type { DateText } from "@/lib/leases/dates";
import { RecordActivity } from "@/components/review/activity-sections";
import { complianceActivity } from "@/lib/review/activity";
import { AddDocumentForm, AppliedForm, RenewForm } from "./document-forms";
import { DocumentState } from "./state";

function Files({ files, label }: { files: FileRow[]; label: string }) {
  return (
    <>
      {files.map((f, i) => (
        <a
          key={f.id}
          href={`/api/attachments/${f.id}`}
          target="_blank"
          rel="noopener"
          className="link me-2 text-sm"
          data-testid="doc-file"
        >
          {label}
          {files.length > 1 ? ` ${i + 1}` : ""}
        </a>
      ))}
    </>
  );
}

/**
 * Licences and certificates of a property (property-level types) or of one
 * unit (unit-level types): the current record of each type with its state,
 * the renewal actions, and the earlier records kept as history.
 */
export async function ComplianceSection({
  db,
  user,
  assetId,
  unitId,
  today,
}: {
  db: ScopedDb;
  user: UserContext;
  assetId: string;
  unitId: string | null;
  today: DateText;
}) {
  if (!can(user.role, "compliance:read")) return null;
  const level = unitId ? "UNIT" : "PROPERTY";
  const canWork = can(user.role, "compliance:work");
  const [rows, active] = await Promise.all([
    complianceFor(db, { assetId, unitId }, today),
    canWork ? listDocumentTypes(db, true) : Promise.resolve([]),
  ]);
  if (!rows) return null;
  const t = await getTranslations("compliance");
  const choices = active
    .filter((x) => x.level === level)
    .map((x) => ({
      id: x.id,
      name: x.name,
      expires: x.expires,
      authority: x.defaultAuthority ?? "",
    }));

  return (
    <div className="card panel" data-testid="compliance-section" data-level={level}>
      <h2 className="panel-title">{unitId ? t("sectionUnit") : t("section")}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-600" data-testid="compliance-empty">
          {t("none")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-gray-100">
          {rows.map(({ type, current, history }) => (
            <li
              key={type.id}
              className="flex flex-col gap-2 py-3"
              data-testid="compliance-row"
              data-type={type.name}
              data-state={current ? current.state : "MISSING"}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{type.name}</p>
                <DocumentState
                  kind={current ? current.state : "MISSING"}
                  daysLeft={current ? current.daysLeft : null}
                  expires={type.expires}
                />
              </div>
              {current && (
                <div className="flex flex-col gap-1 text-sm text-gray-700">
                  <p className="flex flex-wrap gap-x-3 gap-y-1">
                    {current.expiryDate && (
                      <span>
                        {t("expiry")}: <span dir="ltr">{current.expiryDate}</span>
                      </span>
                    )}
                    {current.number && (
                      <span dir="auto">{t("numberShort", { number: current.number })}</span>
                    )}
                    {current.issueDate && (
                      <span>
                        {t("issueDate")}: <span dir="ltr">{current.issueDate}</span>
                      </span>
                    )}
                    {current.authority && (
                      <span dir="auto">{t("by", { name: current.authority })}</span>
                    )}
                  </p>
                  {current.note && (
                    <p className="text-gray-600" dir="auto">
                      {current.note}
                    </p>
                  )}
                  {current.renewalAppliedAt && (
                    <p className="text-gray-600" data-testid="doc-applied-note">
                      {t("applied", { date: current.renewalAppliedAt })}
                      {current.renewalNote && <span dir="auto"> · {current.renewalNote}</span>}
                    </p>
                  )}
                  <p>
                    <Files files={current.files} label={t("open")} />
                  </p>
                </div>
              )}
              {canWork && (
                <div className="flex flex-wrap items-start gap-2">
                  {current ? (
                    <>
                      <RenewForm
                        documentId={current.id}
                        expires={type.expires}
                        authority={type.defaultAuthority ?? ""}
                      />
                      {type.expires && current.state !== "VALID" && (
                        <AppliedForm documentId={current.id} today={today} />
                      )}
                    </>
                  ) : (
                    type.active && (
                      <AddDocumentForm
                        assetId={assetId}
                        unitId={unitId}
                        types={choices}
                        presetTypeId={type.id}
                        testId="doc-record"
                      />
                    )
                  )}
                </div>
              )}
              {history.length > 0 && (
                <details className="text-sm" data-testid="doc-history">
                  <summary className="cursor-pointer text-gray-600">
                    {t("history", { count: history.length })}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1 ps-4">
                    {history.map((h) => (
                      <li key={h.id} data-testid="doc-history-row" className="text-gray-700">
                        {h.expiryDate && (
                          <span className="me-3">
                            {t("expiry")}: <span dir="ltr">{h.expiryDate}</span>
                          </span>
                        )}
                        {h.number && (
                          <span className="me-3" dir="auto">
                            {t("numberShort", { number: h.number })}
                          </span>
                        )}
                        <Files files={h.files} label={t("open")} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {(current || history.length > 0) && (
                <RecordActivity
                  db={db}
                  activity={complianceActivity(db, [
                    ...(current ? [current.id] : []),
                    ...history.map((h) => h.id),
                  ])}
                  testId="doc-activity"
                  inline
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {canWork &&
        (choices.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">{t("noTypes")}</p>
        ) : (
          <div className="mt-3">
            <AddDocumentForm assetId={assetId} unitId={unitId} types={choices} />
          </div>
        ))}
    </div>
  );
}
