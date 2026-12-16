"use client";

import { useTranslations } from "next-intl";

/**
 * Export buttons for a report page (FR-18). PDF uses the browser's print
 * dialog ("Save as PDF") with the print layout in globals.css, so Arabic
 * renders exactly as on screen and nothing is added to the server.
 * The buttons themselves never print.
 */
export function ExportButtons({ printedOn }: { printedOn: string }) {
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
          {t("pdf")}
        </button>
      </div>
      <p className="hidden text-xs text-gray-500 print:block" data-testid="printed-on">
        {t("printedOn", { date: printedOn })}
      </p>
    </>
  );
}
