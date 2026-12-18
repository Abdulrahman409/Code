import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui";

export type Kind = "EXPIRED" | "MISSING" | "DUE_SOON" | "VALID";

const TONE: Record<Kind, "danger" | "warning" | "success"> = {
  EXPIRED: "danger",
  MISSING: "danger",
  DUE_SOON: "warning",
  VALID: "success",
};

/** The status badge, and how many days are left or have passed. */
export async function DocumentState({
  kind,
  daysLeft,
  expires,
}: {
  kind: Kind;
  daysLeft: number | null;
  expires: boolean;
}) {
  const t = await getTranslations("compliance");
  let when: string | null = null;
  if (kind !== "MISSING" && expires) {
    if (daysLeft === null) when = t("noDate");
    else if (daysLeft > 0) when = t("daysLeft", { days: daysLeft });
    else if (daysLeft === 0) when = t("today");
    else when = t("daysAgo", { days: -daysLeft });
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge tone={TONE[kind]} testId="doc-state">
        {t(`kinds.${kind}`)}
      </Badge>
      {when && <span className="text-xs text-gray-600">{when}</span>}
    </span>
  );
}
