import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { formatSar } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { riyadhDateTime, STATUS_TONE } from "@/lib/maintenance/format";
import { contractorList, contractorOrders } from "@/lib/maintenance/queries";
import { Money } from "@/components/money";

/** One contractor's work orders, with late visits and costs above the agreed price flagged. */
export default async function ContractorPage({
  params,
}: PageProps<"/maintenance/contractors/[id]">) {
  const { allowed, db, user } = await pageAccess("maintenance:read", "contractors");
  if (!allowed) return <AccessDenied />;
  const { id } = await params;
  const contractor = (await contractorList(db)).find((c) => c.id === id);
  if (!contractor) {
    await logPageDenied(user, "contractor");
    return <AccessDenied />;
  }
  const orders = await contractorOrders(db, id);
  const t = await getTranslations("contractors");
  const tm = await getTranslations("maintenance");
  const locale = await getLocale();
  const sar = (v: string | null) =>
    v === null ? "—" : <Money halalas={toHalalas(v)} locale={locale} />;
  const th = "p-1 text-start font-normal text-gray-600";

  return (
    <section data-testid="page-contractor" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/maintenance/contractors" className="text-xs text-gray-500 hover:text-brand">
          {t("title")}
        </Link>
        <PageHeader
          title={contractor.name}
          lead={t("summary", {
            done: contractor.done,
            late: contractor.late,
            over: contractor.overPrice,
          })}
        />
      </div>
      <Panel title={t("orders")} flush testId="contractor-orders">
        {orders.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("noOrders")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className={th}>{tm("property")}</th>
                <th className={th}>{tm("jobType")}</th>
                <th className={th}>{tm("status")}</th>
                <th className={th}>{tm("sentOn")}</th>
                <th className={th}>{tm("visitedAt")}</th>
                <th className={th}>{tm("agreedPrice")}</th>
                <th className={th}>{tm("finalCost")}</th>
                <th className={th}>{tm("flags")}</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} data-testid="contractor-order" data-id={o.id}>
                  <td className="p-1" dir="ltr">
                    <PeekLink
                      kind="request"
                      id={o.id}
                      href={`/maintenance/${o.id}`}
                      className="link"
                    >
                      {o.assetCode}
                    </PeekLink>
                  </td>
                  <td className="p-1">{o.jobType}</td>
                  <td className="p-1">
                    <Badge tone={STATUS_TONE[o.status]}>{tm(`statuses.${o.status}`)}</Badge>
                  </td>
                  <td className="p-1 whitespace-nowrap">{riyadhDateTime(o.sentAt)}</td>
                  <td className="p-1 whitespace-nowrap">{riyadhDateTime(o.visitedAt)}</td>
                  <td className="p-1 whitespace-nowrap">{sar(o.agreedPrice)}</td>
                  <td className="p-1 whitespace-nowrap">{sar(o.finalCost)}</td>
                  <td className="p-1">
                    <span className="flex flex-wrap gap-1">
                      {o.late && (
                        <Badge tone="danger" testId="flag-late">
                          {tm("late")}
                        </Badge>
                      )}
                      {o.overPrice && (
                        <Badge tone="danger" testId="flag-over">
                          {tm("overPrice")}
                        </Badge>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </section>
  );
}
