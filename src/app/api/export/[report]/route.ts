import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";
import { deny, protectedRoute } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { isReportKey } from "@/lib/export/keys";
import { REPORTS, reportSheets } from "@/lib/export/reports";
import { buildWorkbook } from "@/lib/export/workbook";
import { todayInRiyadh } from "@/lib/leases/dates";
import { shareLens, trendViewer } from "@/lib/shares/lens";

/**
 * GET /api/export/[report]: the report as an Excel file (Phase 9, FR-18).
 * Needs the export permission and the permission of the report's own page,
 * so a role can only download what it can already see. Data comes from the
 * user's scoped database, as on the page.
 */
export const GET = protectedRoute<{ report: string }>(
  "export",
  "reports:export",
  async ({ user, db, request, params }) => {
    if (!isReportKey(params.report)) {
      return NextResponse.json({ error: "notFound" }, { status: 404 });
    }
    if (!can(user.role, REPORTS[params.report].permission)) deny();

    const today = todayInRiyadh();
    const locale = await getLocale();
    const lens = await shareLens(user);
    const sheets = await reportSheets(
      params.report,
      db,
      today,
      locale,
      lens,
      trendViewer(user, lens),
      new URL(request.url).searchParams,
    );
    // The company's name heads every sheet (after-pilot item 4).
    const org = await db.organization.findFirst({ select: { name: true } });
    const named = org?.name
      ? sheets.map((s) => ({ ...s, notes: [org.name, ...(s.notes ?? [])] }))
      : sheets;
    const file = await buildWorkbook(named, locale === "ar");
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${params.report}-${today}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  },
);
