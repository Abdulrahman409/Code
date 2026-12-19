"use server";

import { documentTypeSchema, saveDocumentType } from "@/lib/compliance/document-types";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { maintenancePhoneSchema, setMaintenancePhone } from "@/lib/branding";
import { InputError } from "@/lib/authz/types";
import { ruleFormSchema } from "@/lib/classification/rules";
import { loadStartingRules, saveRule } from "@/lib/classification/service";
import { todayInRiyadh } from "@/lib/leases/dates";
import { feeParameterSchema, saveFeeParameter } from "@/lib/fees/parameters";
import { declineThresholdSchema, saveDeclineThreshold } from "@/lib/compare/thresholds";
import { saveScenarioSetting, scenarioSettingSchema } from "@/lib/scenarios/settings";
import { jobTypeSchema, saveJobType } from "@/lib/maintenance/job-types";
import { saveTileMapping, tileMappingSchema } from "@/lib/maintenance/tile-settings";
import {
  approvalLimitSchema,
  caseDaysSchema,
  setAiThreshold,
  setApprovalLimit,
  setCaseDays,
  thresholdSchema,
} from "@/lib/settings/service";

/** The administrator changes the AI reading threshold (a whole percentage). */
export const updateAiThresholdAction = protectedAction(
  "updateAiThreshold",
  "settings:manage",
  thresholdSchema,
  async ({ db, user, input }) => {
    await setAiThreshold(db, user.organizationId, input.percent);
    revalidatePath("/settings");
    return { percent: input.percent };
  },
);

/** The administrator sets how many days late opens an arrears case by itself. */
export const updateCaseDaysAction = protectedAction(
  "updateCaseDays",
  "case:threshold",
  caseDaysSchema,
  async ({ db, user, input }) => {
    await setCaseDays(db, user.organizationId, input.days);
    revalidatePath("/settings");
    revalidatePath("/cases");
    return { days: input.days };
  },
);

/**
 * Maintenance: the estimated cost above which a work order waits for the
 * portfolio manager. Set by the manager, or the admin in Settings.
 */
export const updateApprovalLimitAction = protectedAction(
  "updateApprovalLimit",
  "maintenance:setup",
  approvalLimitSchema,
  async ({ db, user, input }) => {
    await setApprovalLimit(db, user.organizationId, input.limit);
    revalidatePath("/settings");
    revalidatePath("/maintenance");
    return { limit: input.limit };
  },
);

/** Maintenance: add a job type, or rename one or switch it off. */
export const saveJobTypeAction = protectedAction(
  "saveJobType",
  "maintenance:setup",
  jobTypeSchema,
  async ({ db, user, input }) => {
    const id = await saveJobType(db, user.organizationId, input);
    revalidatePath("/settings");
    revalidatePath("/maintenance");
    return { id };
  },
);

/** Maintenance: which job type each tenant tile becomes (design gaps D18). */
export const saveTileMappingAction = protectedAction(
  "saveTileMapping",
  "maintenance:setup",
  tileMappingSchema,
  async ({ db, user, input }) => {
    await saveTileMapping(db, user.organizationId, input);
    revalidatePath("/settings");
    revalidatePath("/maintenance");
    return {};
  },
);

/** The administrator adds or corrects a fee parameter with its effective date. */
export const saveFeeParameterAction = protectedAction(
  "saveFeeParameter",
  "settings:manage",
  feeParameterSchema,
  async ({ db, user, input }) => {
    await saveFeeParameter(db, user.organizationId, input);
    revalidatePath("/settings");
    return { key: input.key };
  },
);

/** The administrator adds or corrects a decline alert threshold from a date (item 6). */
export const saveDeclineThresholdAction = protectedAction(
  "saveDeclineThreshold",
  "settings:manage",
  declineThresholdSchema,
  async ({ db, user, input }) => {
    await saveDeclineThreshold(db, user.organizationId, input);
    revalidatePath("/settings");
    return { key: input.key };
  },
);

/** The administrator adds or corrects a scenario setting from a date (item 7). */
export const saveScenarioSettingAction = protectedAction(
  "saveScenarioSetting",
  "settings:manage",
  scenarioSettingSchema,
  async ({ db, user, input }) => {
    await saveScenarioSetting(db, user.organizationId, input);
    revalidatePath("/settings");
    return { key: input.key };
  },
);

/** The administrator adds or edits a classification rule. */
export const saveClassificationRuleAction = protectedAction(
  "saveClassificationRule",
  "settings:manage",
  ruleFormSchema,
  async ({ db, user, input }) => {
    const id = await saveRule(db, user.organizationId, input);
    if (!id) throw new InputError({ _form: "notFound" });
    revalidatePath("/settings");
    revalidatePath("/classification");
    return { id };
  },
);

/** The administrator loads the starting rule set into an organization that has none. */
export const loadStartingRulesAction = protectedAction(
  "loadStartingRules",
  "settings:manage",
  z.object({}),
  async ({ db, user }) => {
    const locale = (await getLocale()) === "en" ? "en" : "ar";
    const added = await loadStartingRules(db, user.organizationId, locale, todayInRiyadh());
    revalidatePath("/settings");
    revalidatePath("/classification");
    return { added };
  },
);

/** Compliance: add a document type, or edit one (its level stays as created). */
export const saveDocumentTypeAction = protectedAction(
  "saveDocumentType",
  "compliance:setup",
  documentTypeSchema,
  async ({ db, user, input }) => {
    const id = await saveDocumentType(db, user.organizationId, input);
    revalidatePath("/settings");
    revalidatePath("/compliance");
    return { id };
  },
);

/** The administrator sets the phone printed on every unit QR sheet (D19). */
export const updateMaintenancePhoneAction = protectedAction(
  "updateMaintenancePhone",
  "settings:manage",
  maintenancePhoneSchema,
  async ({ db, input }) => {
    await setMaintenancePhone(db, input.phone);
    revalidatePath("/settings");
    return { phone: input.phone };
  },
);
