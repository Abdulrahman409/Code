import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui";
import type { BuildingFee } from "@/lib/fees/vacant";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { Money } from "@/components/money";

/** One building's fee or the reason it has none. Also used on the asset page. */
export async function VacantStatus({ fee, locale }: { fee: BuildingFee; locale: string }) {
  const t = await getTranslations("vacantFee");
  const join = (items: string[]) => items.join(locale === "ar" ? "، " : ", ");
  switch (fee.status) {
    case "due":
      return (
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="warning">{t("status.legallyVacant")}</Badge>
          <span dir="ltr">{<Money halalas={fee.feeHalalas} locale={locale} />}</span>
        </span>
      );
    case "awaitingApproval":
      return <Badge tone="info">{t("status.awaitingApproval")}</Badge>;
    case "partlyLet":
      return <Badge>{t("status.partlyLet", { let: fee.letUnits, units: fee.units })}</Badge>;
    case "notYet":
      return <Badge>{t("status.notYet", { date: isolateDate(fee.dueFrom) })}</Badge>;
    case "noSettings":
      return <Badge tone="danger">{t("status.noSettings")}</Badge>;
    case "noCityRates":
      return <Badge>{t("status.noCityRates")}</Badge>;
    case "missingData":
      return (
        <Badge tone="danger">
          {t("status.missingData", {
            fields: join(
              fee.missing.map((m) =>
                m.field === "vacancyStartDate"
                  ? t("missing.vacancyStartDate", { codes: join(m.unitCodes) })
                  : t(`missing.${m.field}`),
              ),
            ),
          })}
        </Badge>
      );
  }
}
