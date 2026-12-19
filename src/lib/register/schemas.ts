import { z } from "zod";
import { CITY_IDS } from "@/lib/cities/list";
import { AGENT_RELATIONSHIPS, ASSET_TYPES, OWNER_TYPES, TECHNICAL_CONDITIONS } from "./constants";

/**
 * Input rules for the register forms (owners, assets, units).
 *
 * Forms send text. These schemas turn it into typed values: empty text
 * becomes null, numbers are checked, money stays a decimal string so it is
 * never turned into a floating point number.
 *
 * Messages are keys under "form.errors" in the message files, prefixed "err.".
 */

const REQUIRED = "err.required";
const TOO_LONG = "err.tooLong";
const NUMBER = "err.number";
const MONEY = "err.money";

/** Empty text becomes null. */
const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

export const optionalText = (max = 200) =>
  z.preprocess(
    blankToNull,
    z.string().trim().max(max, { message: TOO_LONG }).nullable().default(null),
  );

export const requiredText = (max = 200) =>
  z
    .string({ message: REQUIRED })
    .trim()
    .min(1, { message: REQUIRED })
    .max(max, { message: TOO_LONG });

/** Up to 12 digits and 2 decimals, matching numeric(14,2). Kept as a string. */
export const money = z.preprocess(
  blankToNull,
  z
    .string()
    .trim()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, { message: MONEY })
    .nullable()
    .default(null),
);

/** Area in m2, same format as money. */
export const area = money;

export const optionalInt = (min: number, max: number) =>
  z.preprocess(
    blankToNull,
    z.coerce
      .number({ message: NUMBER })
      .int({ message: NUMBER })
      .min(min, { message: NUMBER })
      .max(max, { message: NUMBER })
      .nullable()
      .default(null),
  );

/** Decimal degrees with up to 6 decimals, matching numeric(9,6). */
const coordinate = (limit: number) =>
  z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .regex(/^-?\d{1,3}(\.\d{1,6})?$/, { message: "err.coordinate" })
      .refine((v) => Math.abs(Number(v)) <= limit, { message: "err.coordinate" })
      .nullable()
      .default(null),
  );

/** An optional choice from a fixed list; empty means not recorded. */
const optionalChoice = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(
    (v) => (v === undefined ? null : blankToNull(v)),
    z.enum(values, { message: "err.invalid" }).nullable(),
  );

export const ownerType = optionalChoice(OWNER_TYPES);
export const agentRelationship = optionalChoice(AGENT_RELATIONSHIPS);

export const technicalCondition = z.preprocess(
  (v) => (v === undefined ? null : blankToNull(v)),
  z.enum(TECHNICAL_CONDITIONS, { message: "err.invalid" }).nullable(),
);

/** "yes" / "no" / empty from a select. */
const yesNo = z.preprocess(
  (v) => (v === "yes" ? true : v === "no" ? false : null),
  z.boolean().nullable(),
);

const optionalDate = z.preprocess(
  blankToNull,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "err.date" })
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "err.date" })
    .nullable()
    .default(null),
);

const id = z.string().min(1);
const optionalId = z.preprocess(blankToNull, z.string().nullable().default(null));

// ---------------------------------------------------------------------------
// Owner
// ---------------------------------------------------------------------------

export const ownerSchema = z.object({
  name: requiredText(),
  type: ownerType,
  contactPhone: optionalText(30),
  contactEmail: z.preprocess(
    blankToNull,
    z.email({ message: "err.email" }).nullable().default(null),
  ),
});

// ---------------------------------------------------------------------------
// Asset
// ---------------------------------------------------------------------------

export { ASSET_TYPES };

/** Fields every asset has, whatever its type. */
const assetCommon = {
  code: requiredText(40),
  name: optionalText(120),
  deedNumber: optionalText(60),
  city: z.enum(CITY_IDS, { message: "err.city" }),
  district: optionalText(100),
  latitude: coordinate(90),
  longitude: coordinate(180),
  areaSqm: area,
  purchasePrice: money,
  technicalCondition,
  underDispute: yesNo,
  disputeNote: optionalText(500),
};

export const landFields = {
  use: optionalText(100),
  insideUrbanBoundary: yesNo,
  priorityCategory: optionalInt(0, 99),
  estimatedValue: money,
  pricePerSqm: money,
  fencing: optionalText(200),
  encroachments: optionalText(500),
};

export const warehouseFields = {
  numberOfUnits: optionalInt(0, 10000),
  leasableAreaSqm: area,
  services: optionalText(500),
  marketValue: money,
};

export const buildingFields = {
  floors: optionalInt(0, 200),
  unitsCount: optionalInt(0, 10000),
  yearBuilt: optionalInt(1900, 2100),
  hvacSystem: optionalText(200),
  lifts: optionalText(200),
  fireSystems: optionalText(200),
  marketValue: money,
};

export const restHouseFields = {
  marketValue: money,
};

function withCoordinatesTogether<
  T extends z.ZodType<{ latitude: string | null; longitude: string | null }>,
>(schema: T) {
  return schema.superRefine((v, ctx) => {
    if ((v.latitude === null) !== (v.longitude === null)) {
      ctx.addIssue({
        code: "custom",
        path: [v.latitude === null ? "latitude" : "longitude"],
        message: "err.coordinatePair",
      });
    }
  });
}

/** One schema per type, so a land form never carries building fields and the reverse. */
const typed = {
  LAND: z.object({ type: z.literal("LAND"), ...assetCommon, ...landFields }),
  WAREHOUSE: z.object({ type: z.literal("WAREHOUSE"), ...assetCommon, ...warehouseFields }),
  BUILDING: z.object({ type: z.literal("BUILDING"), ...assetCommon, ...buildingFields }),
  REST_HOUSE: z.object({ type: z.literal("REST_HOUSE"), ...assetCommon, ...restHouseFields }),
};

const assetByType = z.discriminatedUnion(
  "type",
  [typed.LAND, typed.WAREHOUSE, typed.BUILDING, typed.REST_HOUSE],
  { error: REQUIRED },
);

/** New asset: also owner and assignment (portfolio manager only). */
export const createAssetSchema = withCoordinatesTogether(
  z.intersection(
    assetByType,
    z.object({
      ownerId: z.string({ message: REQUIRED }).min(1, { message: REQUIRED }),
      agentId: optionalId,
      reviewerId: optionalId,
    }),
  ),
);

/** Edit: the type cannot change; owner and assignment are not edited here. */
export const updateAssetSchema = withCoordinatesTogether(
  z.intersection(assetByType, z.object({ assetId: id })),
);

export type CreateAssetInput = z.infer<typeof createAssetSchema>;
export type UpdateAssetInput = z.infer<typeof updateAssetSchema>;

/** Splits validated input into the Asset row and the type's detail row. */
export function splitAsset(input: z.infer<typeof assetByType>) {
  const common = {
    code: input.code,
    name: input.name,
    deedNumber: input.deedNumber,
    city: input.city,
    district: input.district,
    latitude: input.latitude,
    longitude: input.longitude,
    areaSqm: input.areaSqm,
    purchasePrice: input.purchasePrice,
    technicalCondition: input.technicalCondition,
    underDispute: input.underDispute,
    disputeNote: input.disputeNote,
  };
  const pick = (keys: string[]) =>
    Object.fromEntries(keys.map((k) => [k, (input as Record<string, unknown>)[k]]));
  const fields = {
    LAND: landFields,
    WAREHOUSE: warehouseFields,
    BUILDING: buildingFields,
    REST_HOUSE: restHouseFields,
  }[input.type];
  const details = pick(Object.keys(fields));
  return { common, details };
}

// ---------------------------------------------------------------------------
// Unit
// ---------------------------------------------------------------------------

/** Unit types a user can choose. */
export const UNIT_TYPES = ["APARTMENT", "SHOP", "OFFICE", "SUB_WAREHOUSE", "OTHER"] as const;

/**
 * A rest house is let as one whole property (decided 16 December 2026): it has
 * exactly one unit, created with the asset, so leases, arrears and occupancy
 * work as for any unit. Users cannot add or remove it.
 */
export const WHOLE_PROPERTY_UNIT = { code: "1", type: "WHOLE_PROPERTY" } as const;

/** Every unit type in the register; the server decides where WHOLE_PROPERTY is allowed. */
export const ALL_UNIT_TYPES = [...UNIT_TYPES, WHOLE_PROPERTY_UNIT.type] as const;

export const unitSchema = z.object({
  assetId: id,
  unitId: optionalId,
  code: requiredText(40),
  type: z.enum(ALL_UNIT_TYPES, { message: REQUIRED }),
  areaSqm: area,
  occupancy: z.enum(["OCCUPIED", "VACANT"], { message: REQUIRED }),
  vacancyStartDate: optionalDate,
});

export type UnitInput = z.infer<typeof unitSchema>;

// ---------------------------------------------------------------------------
// Import (Phase 3): the same rules, without owner, assignment or ids
// ---------------------------------------------------------------------------

/** One asset row from a spreadsheet, checked exactly like the asset form. */
export const importAssetSchema = withCoordinatesTogether(assetByType);

/** One unit row from a spreadsheet, checked exactly like the unit form. */
export const importUnitSchema = unitSchema.omit({ assetId: true, unitId: true });

export type ImportAssetInput = z.infer<typeof importAssetSchema>;
export type ImportUnitInput = z.infer<typeof importUnitSchema>;
