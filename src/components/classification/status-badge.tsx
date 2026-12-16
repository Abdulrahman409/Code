import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui";
import type { ClassificationStatus } from "@/generated/prisma/enums";

const TONE: Record<ClassificationStatus, "success" | "warning" | "danger" | "info"> = {
  INCOME_PRODUCING: "success",
  COLLECTION_DISTRESSED: "danger",
  VACANT: "warning",
  UNDEVELOPED_LAND: "info",
  DISPUTED: "danger",
};

/** One classification status, or "unclassified" when no rule matched. */
export async function StatusBadge({ status }: { status: ClassificationStatus | null }) {
  const t = await getTranslations("classification");
  return status === null ? (
    <Badge testId="classification-status">{t("unclassified")}</Badge>
  ) : (
    <Badge tone={TONE[status]} testId="classification-status">
      {t(`statuses.${status}`)}
    </Badge>
  );
}
