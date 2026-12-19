import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { reviewQueue } from "@/lib/review/service";

/** Assets waiting for review in the user's scope, oldest first (FR-06). */
export default async function ReviewPage() {
  const { allowed, db } = await pageAccess("review:read", "review");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const locale = await getLocale();
  const queue = await reviewQueue(db);

  const [owners, agents, users] = await Promise.all([
    db.owner.findMany({
      where: { id: { in: [...new Set(queue.map((a) => a.ownerId))] } },
      select: { id: true, name: true },
    }),
    db.agent.findMany({
      where: { id: { in: [...new Set(queue.flatMap((a) => (a.agentId ? [a.agentId] : [])))] } },
      select: { id: true, name: true },
    }),
    db.user.findMany({
      where: {
        id: { in: [...new Set(queue.flatMap((a) => (a.submittedById ? [a.submittedById] : [])))] },
      },
      select: { id: true, name: true },
    }),
  ]);
  const name = (list: { id: string; name: string }[], id: string | null) =>
    list.find((x) => x.id === id)?.name ?? "—";
  const date = (d: Date | null) =>
    d === null
      ? "—"
      : new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Riyadh",
        }).format(d);

  return (
    <section data-testid="page-review" className="flex flex-col gap-6">
      <PageHeader
        title={t("review.title")}
        lead={
          <span data-testid="review-count">{t("review.pending", { count: queue.length })}</span>
        }
      />
      {queue.length === 0 && (
        <div className="card p-8 text-center text-sm text-gray-600">{t("review.empty")}</div>
      )}
      {queue.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="data-table" data-testid="review-queue">
            <thead>
              <tr>
                <th className="p-1 text-start">{t("assets.code")}</th>
                <th className="p-1 text-start">{t("assets.type")}</th>
                <th className="p-1 text-start">{t("assets.district")}</th>
                <th className="p-1 text-start">{t("assets.owner")}</th>
                <th className="p-1 text-start">{t("assets.agent")}</th>
                <th className="p-1 text-start">{t("review.sentBy")}</th>
                <th className="p-1 text-start">{t("review.sentAt")}</th>
                <th className="p-1 text-start">{t("review.lastApproved")}</th>
              </tr>
            </thead>
            <tbody>
              {queue.map((a) => (
                <tr key={a.id} data-testid="review-row" data-code={a.code}>
                  <td className="p-1" dir="ltr">
                    <Link href={`/review/${a.id}`} data-testid="review-link" className="link">
                      <span className="code">{a.code}</span>
                    </Link>
                  </td>
                  <td className="p-1">{t(`assets.types.${a.type}`)}</td>
                  <td className="p-1">{a.district ?? "—"}</td>
                  <td className="p-1">{name(owners, a.ownerId)}</td>
                  <td className="p-1">
                    {a.agentId ? name(agents, a.agentId) : t("assets.unassigned")}
                  </td>
                  <td className="p-1">{name(users, a.submittedById)}</td>
                  <td className="p-1">{date(a.submittedAt)}</td>
                  <td className="p-1">
                    {a.approvedAt ? date(a.approvedAt) : t("review.firstReview")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
