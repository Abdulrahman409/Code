import type { ScopedDb } from "@/lib/db/scoped";
import { referencedIds, type Names } from "./display";
import type { ChangeEntry } from "./service";

/** Riyadh date and time in the page's language, Gregorian calendar. */
export function dateTimeFormatter(locale: string) {
  const f = new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Riyadh",
  });
  return (d: Date) => f.format(d);
}

/**
 * Reads, in the user's scope, the names behind every id the entries refer
 * to, plus any extra user ids the page shows. `holders` adds the names of a
 * property's current lead owner and co-owners (from holderNames), which an
 * owner account may see but not read from the owner records.
 */
export async function namesFor(
  db: ScopedDb,
  locale: string,
  entries: ChangeEntry[],
  extraUsers: (string | null)[] = [],
  holders: Map<string, string> = new Map(),
): Promise<Names> {
  const ids = referencedIds(entries);
  for (const c of entries) if (c.userId) ids.users.add(c.userId);
  for (const id of extraUsers) if (id) ids.users.add(id);
  const refIds = { id: { in: [...ids.refs] } };
  const none = Promise.resolve([] as { id: string; name: string }[]);
  const [owners, agents, users, contractors, jobTypes, documentTypes] = await Promise.all([
    db.owner.findMany({ where: { id: { in: [...ids.owners] } }, select: { id: true, name: true } }),
    db.agent.findMany({ where: { id: { in: [...ids.agents] } }, select: { id: true, name: true } }),
    db.user.findMany({
      where: { id: { in: [...ids.users] } },
      select: { id: true, name: true, role: true },
    }),
    ids.refs.size
      ? db.contractor.findMany({ where: refIds, select: { id: true, name: true } })
      : none,
    ids.refs.size ? db.jobType.findMany({ where: refIds, select: { id: true, name: true } }) : none,
    ids.refs.size
      ? db.documentType.findMany({ where: refIds, select: { id: true, name: true } })
      : none,
  ]);
  return {
    owners: new Map([...holders, ...owners.map((o) => [o.id, o.name] as const)]),
    agents: new Map(agents.map((a) => [a.id, a.name])),
    users: new Map(users.map((u) => [u.id, u.name])),
    roles: new Map(users.map((u) => [u.id, u.role])),
    refs: new Map([...contractors, ...jobTypes, ...documentTypes].map((r) => [r.id, r.name])),
    dateTime: dateTimeFormatter(locale),
    locale,
  };
}

/** "2026-12-19 14:05" in Riyadh time: the stamp on each activity entry. */
export function stampFormatter() {
  const f = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Riyadh",
  });
  return (d: Date) => {
    const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  };
}

/** Labels for the record an entry is about: the asset, a unit, a lease, a payment, a file. */
export async function entityLabeller(
  db: ScopedDb,
  assetId: string,
  t: (key: string, values?: Record<string, string>) => string,
) {
  const units = await db.unit.findMany({ where: { assetId }, select: { id: true, code: true } });
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    select: { id: true, leaseId: true },
  });
  const unitCode = new Map(units.map((u) => [u.id, u.code]));
  const leaseUnit = new Map(leases.map((l) => [l.id, unitCode.get(l.unitId) ?? ""]));
  const paymentUnit = new Map(payments.map((p) => [p.id, leaseUnit.get(p.leaseId) ?? ""]));
  return (entity: string, entityId: string) => {
    if (entity === "Unit") return t("review.entity.Unit", { code: unitCode.get(entityId) ?? "" });
    if (entity === "Lease")
      return t("review.entity.Lease", { code: leaseUnit.get(entityId) ?? "" });
    if (entity === "Payment") {
      return t("review.entity.Payment", { code: paymentUnit.get(entityId) ?? "" });
    }
    if (entity === "Attachment") return t("review.entity.Attachment");
    if (entity === "Expense") return t("review.entity.Expense");
    if (entity === "Asset") return t("review.entity.Asset");
    if (entity === "AssetShare") return t("review.entity.AssetShare");
    return t("review.entity.details");
  };
}
