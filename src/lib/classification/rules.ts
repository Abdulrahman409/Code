import { z } from "zod";
import type { ClassificationStatus } from "@/generated/prisma/enums";
import { requiredDate } from "@/lib/leases/schemas";

/**
 * Classification (Phase 7 step 4, FR-14). Pure functions, checked by hand in
 * tests/unit/classification.test.ts.
 *
 * Rules agreed on 16 December 2026:
 * - Rules live in the ClassificationRule table, one row per rule, edited by
 *   the system administrator. Each rule is one check from a fixed list, with
 *   its number where it has one, a status and a proposed action.
 * - Active rules in force are tried in order (lowest number first); the
 *   first rule whose check matches gives the asset its status and action.
 * - Only approved assets are classified (brief, census flow rule 6).
 * - The starting rule set ends with a catch-all, so every approved asset
 *   gets a status. If the administrator removes it, an asset that matches
 *   nothing shows as unclassified.
 */

export const CLASSIFICATION_STATUSES = [
  "INCOME_PRODUCING",
  "COLLECTION_DISTRESSED",
  "VACANT",
  "UNDEVELOPED_LAND",
  "DISPUTED",
] as const satisfies readonly ClassificationStatus[];

export const CHECKS = [
  "UNDER_DISPUTE",
  "ARREARS_OLDER_THAN",
  "ALL_UNITS_VACANT",
  "ASSET_TYPE",
  "ANY",
] as const;
export type Check = (typeof CHECKS)[number];

const ASSET_TYPES = ["LAND", "WAREHOUSE", "BUILDING"] as const;

/** The condition stored as JSON in ClassificationRule.condition. */
export const conditionSchema = z.discriminatedUnion("check", [
  z.object({ check: z.literal("UNDER_DISPUTE") }),
  z.object({ check: z.literal("ARREARS_OLDER_THAN"), days: z.number().int().min(0).max(3650) }),
  z.object({ check: z.literal("ALL_UNITS_VACANT") }),
  z.object({ check: z.literal("ASSET_TYPE"), type: z.enum(ASSET_TYPES) }),
  z.object({ check: z.literal("ANY") }),
]);
export type Condition = z.infer<typeof conditionSchema>;

/** What a rule can look at for one asset, worked out from the register and leases. */
export type AssetFacts = {
  assetId: string;
  type: (typeof ASSET_TYPES)[number];
  underDispute: boolean;
  /** Days overdue of the oldest payment with rent still owed; 0 when nothing is owed. */
  oldestArrearsDays: number;
  unitCount: number;
  vacantUnitCount: number;
};

export type Rule = {
  id: string;
  priority: number;
  name: string;
  condition: Condition;
  status: ClassificationStatus;
  proposedAction: string;
};

export function matches(condition: Condition, facts: AssetFacts): boolean {
  switch (condition.check) {
    case "UNDER_DISPUTE":
      return facts.underDispute;
    case "ARREARS_OLDER_THAN":
      return facts.oldestArrearsDays > condition.days;
    case "ALL_UNITS_VACANT":
      return facts.unitCount > 0 && facts.vacantUnitCount === facts.unitCount;
    case "ASSET_TYPE":
      return facts.type === condition.type;
    case "ANY":
      return true;
  }
}

/** The first matching rule, in order. `rules` must already be the ones in force. */
export function classify(facts: AssetFacts, rules: Rule[]): Rule | null {
  const ordered = [...rules].sort(
    (a, b) => a.priority - b.priority || a.name.localeCompare(b.name),
  );
  return ordered.find((r) => matches(r.condition, facts)) ?? null;
}

/**
 * Value at risk for ranking (FR-15): unpaid rent plus the estimated yearly
 * fees, in halalas. Kept in one function so a better model can replace it
 * after the pilot (brief).
 */
export function valueAtRisk(parts: {
  arrearsHalalas: number;
  whiteLandFeeHalalas: number;
  vacantFeeHalalas: number;
}): number {
  return parts.arrearsHalalas + parts.whiteLandFeeHalalas + parts.vacantFeeHalalas;
}

/** The rule set a new organization starts with (decided 16 December 2026). */
export const STARTING_RULES: {
  priority: number;
  condition: Condition;
  status: ClassificationStatus;
  name: { ar: string; en: string };
  proposedAction: { ar: string; en: string };
}[] = [
  {
    priority: 10,
    condition: { check: "UNDER_DISPUTE" },
    status: "DISPUTED",
    name: { ar: "محل نزاع", en: "Under dispute" },
    proposedAction: {
      ar: "الإحالة إلى الشؤون القانونية ومتابعة القضية",
      en: "Refer to legal and follow up the case",
    },
  },
  {
    priority: 20,
    condition: { check: "ARREARS_OLDER_THAN", days: 90 },
    status: "COLLECTION_DISTRESSED",
    name: { ar: "متأخرات أقدم من 90 يومًا", en: "Unpaid rent older than 90 days" },
    proposedAction: {
      ar: "بدء التحصيل وإشعار المستأجر",
      en: "Start collection and notify the tenant",
    },
  },
  {
    priority: 30,
    condition: { check: "ALL_UNITS_VACANT" },
    status: "VACANT",
    name: { ar: "جميع الوحدات شاغرة", en: "All units vacant" },
    proposedAction: { ar: "تسويق الوحدات للتأجير", en: "Market the units for lease" },
  },
  {
    priority: 40,
    condition: { check: "ASSET_TYPE", type: "LAND" },
    status: "UNDEVELOPED_LAND",
    name: { ar: "أرض", en: "Land plot" },
    proposedAction: {
      ar: "دراسة التطوير أو التأجير أو البيع",
      en: "Study development, lease or sale",
    },
  },
  {
    priority: 50,
    condition: { check: "ANY" },
    status: "INCOME_PRODUCING",
    name: { ar: "أي أصل آخر", en: "Any other asset" },
    proposedAction: { ar: "الإبقاء ومتابعة التحصيل", en: "Keep and monitor collection" },
  },
];

const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

/** The administrator's rule form. The check's number and asset type are read per check. */
export const ruleFormSchema = z
  .object({
    ruleId: z.preprocess(blankToUndefined, z.string().min(1).optional()),
    priority: z.coerce
      .number({ message: "err.number" })
      .int({ message: "err.number" })
      .min(0, { message: "err.number" })
      .max(9999, { message: "err.number" }),
    name: z
      .string()
      .trim()
      .min(1, { message: "err.required" })
      .max(100, { message: "err.tooLong" }),
    check: z.enum(CHECKS, { message: "err.required" }),
    days: z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(3650).optional()),
    assetType: z.preprocess(blankToUndefined, z.enum(ASSET_TYPES).optional()),
    status: z.enum(CLASSIFICATION_STATUSES, { message: "err.required" }),
    proposedAction: z
      .string()
      .trim()
      .min(1, { message: "err.required" })
      .max(300, { message: "err.tooLong" }),
    active: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
    effectiveFrom: requiredDate,
  })
  .superRefine((v, ctx) => {
    if (v.check === "ARREARS_OLDER_THAN" && v.days === undefined) {
      ctx.addIssue({ code: "custom", path: ["days"], message: "err.number" });
    }
    if (v.check === "ASSET_TYPE" && v.assetType === undefined) {
      ctx.addIssue({ code: "custom", path: ["assetType"], message: "err.required" });
    }
  });
export type RuleFormInput = z.infer<typeof ruleFormSchema>;

/** The stored condition for a form entry. */
export function conditionFrom(input: RuleFormInput): Condition {
  switch (input.check) {
    case "ARREARS_OLDER_THAN":
      return { check: input.check, days: input.days! };
    case "ASSET_TYPE":
      return { check: input.check, type: input.assetType! };
    default:
      return { check: input.check };
  }
}
