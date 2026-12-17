"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import { ruleFormSchema } from "@/lib/classification/rules";
import { loadStartingRules, saveRule } from "@/lib/classification/service";
import { todayInRiyadh } from "@/lib/leases/dates";
import { feeParameterSchema, saveFeeParameter } from "@/lib/fees/parameters";
import {
  caseDaysSchema,
  setAiThreshold,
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
  "settings:manage",
  caseDaysSchema,
  async ({ db, user, input }) => {
    await setCaseDays(db, user.organizationId, input.days);
    revalidatePath("/settings");
    revalidatePath("/cases");
    return { days: input.days };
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
