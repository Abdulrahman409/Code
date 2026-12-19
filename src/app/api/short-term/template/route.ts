import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { protectedRoute } from "@/lib/authz/guard";

/** The columns of our template, in order. */
const TEMPLATE_FIELDS = [
  "assetCode",
  "unitCode",
  "platform",
  "reference",
  "checkIn",
  "checkOut",
  "nights",
  "gross",
  "commission",
  "status",
] as const;

/**
 * GET /api/short-term/template: an empty booking statement with our column
 * names and a sheet of notes. It holds no example rows, so nothing in it can
 * be mistaken for a real booking.
 */
export const GET = protectedRoute("statements.template", "shortterm:write", async () => {
  const locale = await getLocale();
  const t = await getTranslations("shortTerm.statement");
  const rtl = locale === "ar";
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(t("templateSheet"), { views: [{ rightToLeft: rtl }] });
  sheet.addRow(TEMPLATE_FIELDS.map((f) => t(`fields.${f}`))).font = { bold: true };
  sheet.columns.forEach((c) => (c.width = 20));
  const notes = workbook.addWorksheet(t("notesSheet"), { views: [{ rightToLeft: rtl }] });
  for (const key of ["note1", "note2", "note3", "note4", "note5", "note6"] as const) {
    notes.addRow([t(`templateNotes.${key}`)]);
  }
  notes.getColumn(1).width = 110;
  const file = await workbook.xlsx.writeBuffer();
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="booking-statement-template.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
