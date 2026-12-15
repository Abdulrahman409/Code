import { getTranslations } from "next-intl/server";

type T = (key: string, values?: Record<string, string>) => string;
import { deny, protectedRoute } from "@/lib/authz/guard";
import { describeRow } from "@/lib/import/describe";
import type { RowResult } from "@/lib/import/plan";
import { loadGrid, planBatch, rejectedWorkbook, type ImportResult } from "@/lib/import/service";

/**
 * GET /api/imports/:id/rejected: the rejected rows as an Excel file with a
 * reason column. Before confirming it reflects the current preview.
 */
export const GET = protectedRoute<{ id: string }>(
  "imports.rejected",
  "import:run",
  async ({ db, user, params }) => {
    const batch = await db.importBatch.findFirst({ where: { id: params.id } });
    if (!batch || batch.status === "CANCELLED") deny();

    let grid;
    let rows: RowResult[];
    if (batch.status === "CONFIRMED" && batch.result) {
      grid = await loadGrid(batch);
      rows = (batch.result as unknown as ImportResult).rows;
    } else {
      const planned = await planBatch(db, user, batch);
      grid = planned.grid;
      rows = planned.plan.rows;
    }

    const t = await getTranslations();
    const translate = (key: string, values?: Record<string, string>) =>
      (t as unknown as T)(key, values);
    const bytes = await rejectedWorkbook(
      grid,
      batch.headerRow,
      rows,
      t("import.reasonColumn"),
      (r) => describeRow(translate, r),
    );
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="rejected-rows.xlsx"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);
