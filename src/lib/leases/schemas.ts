import { z } from "zod";
import { money, optionalText, requiredText } from "@/lib/register/schemas";
import { PERIOD_MONTHS } from "./schedule";

/**
 * Input rules for the lease and collection forms. Messages are keys under
 * "form.errors", prefixed "err.", like the register forms.
 */

const REQUIRED = "err.required";

/** A real calendar date, "yyyy-mm-dd", between 1900 and 2100. */
export const requiredDate = z
  .string({ message: REQUIRED })
  .trim()
  .min(1, { message: REQUIRED })
  .regex(/^(19|20)\d{2}-\d{2}-\d{2}$/, { message: "err.date" })
  .refine(
    (v) => {
      const [y, m, d] = v.split("-").map(Number);
      const date = new Date(Date.UTC(y, m - 1, d));
      return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
    },
    { message: "err.date" },
  );

/** A money amount that must be given and be more than zero. */
export const positiveMoney = money
  .refine((v) => v !== null, { message: REQUIRED })
  .refine((v) => v === null || /[1-9]/.test(v), { message: "err.positive" });

export const FREQUENCIES = Object.keys(PERIOD_MONTHS) as [keyof typeof PERIOD_MONTHS];

export const leaseSchema = z
  .object({
    assetId: z.string().min(1),
    unitId: z.string().min(1),
    leaseId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable().default(null)),
    /** Personal data: never logged. */
    tenantName: requiredText(200),
    startDate: requiredDate,
    endDate: requiredDate,
    annualRent: positiveMoney,
    paymentFrequency: z.enum(FREQUENCIES, { message: REQUIRED }),
    ejarContractNumber: optionalText(40),
  })
  .refine((v) => v.endDate >= v.startDate, { path: ["endDate"], message: "err.endBeforeStart" });

export type LeaseInput = z.infer<typeof leaseSchema>;

export const collectionSchema = z.object({
  paymentId: z.string().min(1),
  amount: positiveMoney,
  collectionDate: requiredDate,
});

export type CollectionInput = z.infer<typeof collectionSchema>;
