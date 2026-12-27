"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { PlotMark } from "@/components/ui";

/**
 * Shown when a page fails to load. It names no technical detail (and so no
 * personal data); the server log keeps the cause. "Try again" reads the page
 * afresh.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("common");
  useEffect(() => {
    console.error(error instanceof Error ? error.name : "page error");
  }, [error]);
  return (
    <section role="alert" data-testid="page-error" className="card flex flex-col gap-3 p-6">
      <PlotMark />
      <h1 className="page-title">{t("errorTitle")}</h1>
      <p className="text-sm text-gray-600">{t("errorBody")}</p>
      <button type="button" className="btn btn-primary self-start" onClick={() => retry()}>
        {t("retry")}
      </button>
    </section>
  );
}
