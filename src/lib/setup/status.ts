import "server-only";
import type { ScopedDb } from "@/lib/db/scoped";
import type { DateText } from "@/lib/leases/dates";
import { feeParameterHistory, inForce } from "@/lib/fees/parameters";
import { declineThresholdHistory, thresholdsInForce } from "@/lib/compare/thresholds";
import { scenarioSettingHistory, scenarioSettingsInForce } from "@/lib/scenarios/settings";
import { aiThreshold, approvalLimit, caseDays } from "@/lib/settings/service";
import { companyBrand } from "@/lib/branding";
import { listJobTypes } from "@/lib/maintenance/job-types";
import { tileMapping } from "@/lib/maintenance/tile-settings";
import { listDocumentTypes } from "@/lib/compliance/document-types";
import { citiesWithAllFees, readiness, readyForData } from "./readiness";

/**
 * Gathers the counts for the setup readiness page (src/lib/setup/readiness.ts)
 * through the admin's scoped client: users, settings and lists of the
 * company only. It reads no property, lease or tenant.
 */
export async function setupStatus(db: ScopedDb, today: DateText) {
  const [users, fees, rules, brand, days, limit, jobs, tiles, docs, declines, scenarios, ai] =
    await Promise.all([
      db.user.findMany({ select: { role: true, email: true, active: true } }),
      feeParameterHistory(db),
      db.classificationRule.count({ where: { active: true } }),
      companyBrand(db),
      caseDays(db),
      approvalLimit(db),
      listJobTypes(db, true),
      tileMapping(db),
      listDocumentTypes(db, true),
      declineThresholdHistory(db),
      scenarioSettingHistory(db),
      aiThreshold(db),
    ]);
  const activeUsersByRole: Record<string, number> = {};
  for (const u of users) {
    if (u.active) activeUsersByRole[u.role] = (activeUsersByRole[u.role] ?? 0) + 1;
  }
  const tileValues = Object.values(tiles);
  const citiesWithFees = citiesWithAllFees(inForce(fees, today));
  const items = readiness({
    activeUsersByRole,
    demoAccounts: users.filter((u) => u.email.endsWith("@example.test")).length,
    citiesWithFees,
    activeRules: rules,
    hasLogo: brand.logoUrl !== null,
    caseDays: days !== null,
    approvalLimit: limit !== null,
    activeJobTypes: jobs.length,
    tilesMapped: tileValues.filter((v) => v !== null).length,
    tilesTotal: tileValues.length,
    activeDocumentTypes: docs.length,
    declineThresholds: thresholdsInForce(declines, today).length > 0,
    scenarioSettings: scenarioSettingsInForce(scenarios, today).length > 0,
    aiThreshold: ai !== null,
  });
  return { items, ready: readyForData(items), citiesWithFees };
}
