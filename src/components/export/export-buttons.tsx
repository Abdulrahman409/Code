"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import type { ReportKey } from "@/lib/export/keys";

/**
 * Export buttons for a report page (FR-18). PDF uses the browser's print
 * dialog ("Save as PDF") with the print layout in globals.css, so Arabic
 * renders exactly as on screen and nothing is added to the server.
 * Excel downloads the same tables from /api/export/[report].
 * The buttons themselves never print.
 */
export function ExportButtons({ printedOn, excel }: { printedOn: string; excel: ReportKey }) {
  const t = useTranslations("export");
  return (
    <>
      <div className="flex items-center gap-2 print:hidden" data-testid="export-buttons">
        <button
          type="button"
          className="btn btn-secondary py-1"
          data-testid="export-pdf"
          onClick={() => window.print()}
        >
          <Icon name="printer" className="size-4 text-gray-500" />
          {t("pdf")}
        </button>
        <a
          href={`/api/export/${excel}`}
          download
          className="btn btn-secondary py-1"
          data-testid="export-excel"
        >
          <Icon name="download" className="size-4 text-gray-500" />
          {t("excel")}
        </a>
      </div>
      <p className="hidden text-xs text-gray-500 print:block" data-testid="printed-on">
        {t("printedOn", { date: printedOn })}
      </p>
    </>
  );
}
