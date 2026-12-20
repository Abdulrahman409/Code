/**
 * Setup readiness (pilot preparation): what a company still has to set before
 * real data goes in. Pure, so each rule is checked in
 * tests/unit/setup-readiness.test.ts; the server side gathers the counts in
 * src/lib/setup/status.ts.
 *
 * Two kinds of item:
 * - required: the pilot cannot run properly without it (a missing one shows red);
 * - recommended: a feature stays off until it is set (shows grey), as the
 *   settings themselves already behave (for example, no arrears case opens by
 *   itself until the days late are set).
 * Demo accounts (@example.test) in the company are a required item: real data
 * must never sit next to accounts whose password is public.
 */

export type ReadinessKey =
  | "manager"
  | "reviewer"
  | "agent"
  | "finance"
  | "demoAccounts"
  | "fees"
  | "rules"
  | "logo"
  | "caseDays"
  | "approvalLimit"
  | "jobTypes"
  | "tenantTiles"
  | "documentTypes"
  | "declineThresholds"
  | "scenarioSettings"
  | "aiThreshold";

export type ReadinessItem = {
  key: ReadinessKey;
  required: boolean;
  done: boolean;
  /** Where it is set: a path, with an anchor on the settings page. */
  href: string;
  /** Values for the message (counts, city ids). */
  detail?: Record<string, string | number>;
};

export type ReadinessInput = {
  activeUsersByRole: Partial<Record<string, number>>;
  demoAccounts: number;
  /** Cities whose fee values are all in force today. */
  citiesWithFees: string[];
  activeRules: number;
  hasLogo: boolean;
  caseDays: boolean;
  approvalLimit: boolean;
  activeJobTypes: number;
  tilesMapped: number;
  tilesTotal: number;
  activeDocumentTypes: number;
  declineThresholds: boolean;
  scenarioSettings: boolean;
  aiThreshold: boolean;
};

/** The five priority categories of the white land fee. */
export const WHITE_LAND_CATEGORIES = [1, 2, 3, 4, 5] as const;

/**
 * Cities with every fee value in force: a white land rate for each of the
 * five categories, the area threshold, the vacant fee rate and the months of
 * non-use. `rows` are the values in force today.
 */
export function citiesWithAllFees(
  rows: { city: string; key: string; priorityCategory: number | null }[],
): string[] {
  const byCity = new Map<string, Set<string>>();
  for (const r of rows) {
    const id = r.key === "WHITE_LAND_RATE" ? `${r.key}:${r.priorityCategory}` : r.key;
    byCity.set(r.city, (byCity.get(r.city) ?? new Set()).add(id));
  }
  const needed = [
    ...WHITE_LAND_CATEGORIES.map((c) => `WHITE_LAND_RATE:${c}`),
    "WHITE_LAND_THRESHOLD_SQM",
    "VACANT_FEE_RATE",
    "LEGAL_VACANCY_MONTHS",
  ];
  return [...byCity.entries()]
    .filter(([, have]) => needed.every((k) => have.has(k)))
    .map(([city]) => city)
    .sort();
}

const USERS = "/admin/users";
const SETTINGS = "/settings";

export function readiness(i: ReadinessInput): ReadinessItem[] {
  const users = (role: string) => i.activeUsersByRole[role] ?? 0;
  const people = (key: ReadinessKey, role: string, required: boolean): ReadinessItem => ({
    key,
    required,
    done: users(role) > 0,
    href: USERS,
    detail: { count: users(role) },
  });
  return [
    people("manager", "PORTFOLIO_MANAGER", true),
    people("reviewer", "REVIEWER", true),
    {
      key: "demoAccounts",
      required: true,
      done: i.demoAccounts === 0,
      href: USERS,
      detail: { count: i.demoAccounts },
    },
    {
      key: "fees",
      required: true,
      done: i.citiesWithFees.length > 0,
      href: `${SETTINGS}#fees`,
      detail: { count: i.citiesWithFees.length },
    },
    {
      key: "rules",
      required: true,
      done: i.activeRules > 0,
      href: `${SETTINGS}#rules`,
      detail: { count: i.activeRules },
    },
    people("agent", "AGENT", false),
    people("finance", "FINANCE", false),
    { key: "logo", required: false, done: i.hasLogo, href: `${SETTINGS}#logo` },
    { key: "caseDays", required: false, done: i.caseDays, href: `${SETTINGS}#case-days` },
    {
      key: "approvalLimit",
      required: false,
      done: i.approvalLimit,
      href: `${SETTINGS}#maintenance`,
    },
    {
      key: "jobTypes",
      required: false,
      done: i.activeJobTypes > 0,
      href: `${SETTINGS}#maintenance`,
      detail: { count: i.activeJobTypes },
    },
    {
      key: "tenantTiles",
      required: false,
      done: i.tilesTotal > 0 && i.tilesMapped === i.tilesTotal,
      href: `${SETTINGS}#maintenance`,
      detail: { count: i.tilesMapped, total: i.tilesTotal },
    },
    {
      key: "documentTypes",
      required: false,
      done: i.activeDocumentTypes > 0,
      href: `${SETTINGS}#compliance`,
      detail: { count: i.activeDocumentTypes },
    },
    {
      key: "declineThresholds",
      required: false,
      done: i.declineThresholds,
      href: `${SETTINGS}#decline`,
    },
    {
      key: "scenarioSettings",
      required: false,
      done: i.scenarioSettings,
      href: `${SETTINGS}#scenarios`,
    },
    { key: "aiThreshold", required: false, done: i.aiThreshold, href: `${SETTINGS}#ai` },
  ];
}

/** Ready for real data when every required item is done. */
export function readyForData(items: ReadinessItem[]): boolean {
  return items.every((i) => !i.required || i.done);
}
