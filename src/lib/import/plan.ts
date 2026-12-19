import {
  WHOLE_PROPERTY_UNIT,
  importAssetSchema,
  importUnitSchema,
  requiredText,
} from "@/lib/register/schemas";
import type { ImportAssetInput, ImportUnitInput } from "@/lib/register/schemas";
import {
  FIELDS_BY_KEY,
  IMPORT_FIELDS,
  choiceValue,
  matchKey,
  type ColumnMapping,
  type FieldKey,
  type ValueMapping,
} from "./fields";
import type { Grid } from "./read";
import { cellText, dateValue, numberText, type Cell } from "./normalize";

/**
 * Turns the rows of a spreadsheet into a plan: which assets and units would be
 * created, which rows are rejected and why, which go to the duplicates list,
 * and which owners are new. Nothing is saved here; the confirm step saves the
 * plan as it was shown.
 *
 * How rows become assets:
 * - A row with an asset code starts an asset, with an optional unit.
 * - A following row with the same code and the same asset values adds a unit
 *   to that asset (asset columns repeated on every unit row).
 * - A following row with all asset columns blank adds a unit to the asset
 *   above (merged-cell style).
 * - A code already in the register, or earlier in the file with different
 *   values, goes to the duplicates list instead of being imported.
 *
 * Every asset and unit goes through the same checks as the register forms.
 */

/** A problem on one row. `message` is a key under "import.errors" or "form.errors". */
export type RowIssue = { field: FieldKey | null; message: string; value?: string };

export type RowStatus = "accepted" | "rejected" | "duplicate";

export type RowResult = {
  /** Row number as Excel shows it (1-based). */
  row: number;
  status: RowStatus;
  issues: RowIssue[];
  /** Hijri dates on this row and the Gregorian dates they became. */
  converted: { field: FieldKey; hijri: string; gregorian: string }[];
  /** Things left out of an accepted row, reported so nothing disappears unseen. */
  notes: RowIssue[];
};

export type PlannedUnit = { row: number } & ImportUnitInput;

export type PlannedAsset = {
  rows: number[];
  ownerName: string;
  /** Existing owner, or null when the import creates it. */
  ownerId: string | null;
  asset: ImportAssetInput;
  units: PlannedUnit[];
};

export type DuplicateReason = "existing" | "inFile";

export type PlannedDuplicate = PlannedAsset & { reason: DuplicateReason };

export type ImportPlan = {
  rows: RowResult[];
  assets: PlannedAsset[];
  duplicates: PlannedDuplicate[];
  newOwners: string[];
  counts: {
    rows: number;
    accepted: number;
    rejected: number;
    duplicate: number;
    assets: number;
    units: number;
  };
};

export type PlanContext = {
  headerRow: number;
  columns: ColumnMapping;
  values?: ValueMapping;
  /** Codes already in the organization's register. */
  existingCodes: Set<string>;
  /** Owners already in the organization. */
  owners: { id: string; name: string }[];
  /** City for every row when no column is mapped to the city (item 13). */
  defaultCity?: string | null;
};

// ---------------------------------------------------------------------------
// Reading one row
// ---------------------------------------------------------------------------

type RawRow = Partial<Record<FieldKey, Cell>>;

const ASSET_LEVEL = IMPORT_FIELDS.filter((f) => f.level !== "unit").map((f) => f.key);
const UNIT_LEVEL = IMPORT_FIELDS.filter((f) => f.level === "unit").map((f) => f.key);

function rawRow(cells: Cell[], columns: ColumnMapping): RawRow {
  const raw: RawRow = {};
  for (const [index, field] of Object.entries(columns)) {
    if (field) raw[field] = cells[Number(index)] ?? null;
  }
  return raw;
}

const text = (raw: RawRow, key: FieldKey) => cellText(raw[key] ?? null);
const unitOf = (key: FieldKey) => (FIELDS_BY_KEY[key] as { unit?: "sqm" | "sar" }).unit;

/**
 * "24.8012, 46.6158" (or with a space, Arabic comma or semicolon between) as
 * latitude and longitude. Null when the cell is not two numbers.
 */
export function splitCoordinates(cell: string): { latitude: string; longitude: string } | null {
  const m = /^(-?\d{1,3}(?:\.\d+)?)\s*[,،;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(cell.trim());
  return m ? { latitude: m[1], longitude: m[2] } : null;
}
const filled = (raw: RawRow, keys: FieldKey[]) => keys.some((k) => text(raw, k) !== "");

/** The asset columns of a row as one comparable string. */
function assetSignature(raw: RawRow): string {
  return ASSET_LEVEL.map((k) => {
    const def = FIELDS_BY_KEY[k];
    const value = def.kind === "number" ? numberText(raw[k] ?? null, unitOf(k)) : text(raw, k);
    return matchKey(value);
  }).join("\u0001");
}

type Converted = RowResult["converted"];

/** Field value as the schema expects it: words translated, numbers and dates cleaned. */
function formValue(
  raw: RawRow,
  key: FieldKey,
  values: ValueMapping | undefined,
  issues: RowIssue[],
  converted: Converted,
): string {
  const def = FIELDS_BY_KEY[key];
  const cell = raw[key] ?? null;
  if (def.kind === "number") return numberText(cell, unitOf(key));
  if (def.kind === "date") {
    const d = dateValue(cell);
    if (d.ok && d.hijri) converted.push({ field: key, hijri: d.hijri, gregorian: d.value });
    return d.value;
  }
  const t = cellText(cell);
  if (def.kind === "choice" && t !== "") {
    const value = choiceValue(key, t, values);
    if (value === null) issues.push({ field: key, message: "unknownWord", value: t });
    return value ?? "";
  }
  return t;
}

/** Schema path -> import field. */
const PATH_TO_FIELD: Record<string, FieldKey> = {
  estimatedValue: "value",
  marketValue: "value",
  pricePerSqm: "pricePerSqm",
  purchasePrice: "purchasePrice",
  code: "code",
  type: "type",
  areaSqm: "areaSqm",
};
const UNIT_PATH_TO_FIELD: Record<string, FieldKey> = {
  code: "unitCode",
  type: "unitType",
  areaSqm: "unitAreaSqm",
  occupancy: "occupancy",
  vacancyStartDate: "vacancyStartDate",
};

function zodIssues(
  error: { issues: { path: PropertyKey[]; message: string }[] },
  paths: Record<string, FieldKey>,
): RowIssue[] {
  return error.issues.map((i) => {
    const p = String(i.path[0] ?? "");
    const field = (paths[p] ?? (p in FIELDS_BY_KEY ? p : null)) as FieldKey | null;
    return { field, message: i.message };
  });
}

/** Checks the asset columns of a row. Returns the form input, or null with issues. */
function checkAsset(
  raw: RawRow,
  values: ValueMapping | undefined,
  issues: RowIssue[],
  converted: Converted,
  notes: RowIssue[],
  cityFallback: string | null,
): { owner: string; asset: ImportAssetInput } | null {
  const before = issues.length;
  const owner = requiredText().safeParse(text(raw, "ownerName"));
  if (!owner.success) issues.push({ field: "ownerName", message: "err.required" });

  const v = (k: FieldKey) => formValue(raw, k, values, issues, converted);
  const type = v("type");
  if (type === "" && !issues.some((i) => i.field === "type")) {
    issues.push({ field: "type", message: "err.required" });
  }
  const city = v("city") || (cityFallback ?? "");
  if (city === "" && !issues.some((i) => i.field === "city")) {
    issues.push({ field: "city", message: "err.city" });
  }

  // A cell in a column that does not belong to this asset type (for example the
  // urban boundary on a warehouse, or a value on a warehouse) is left out; the
  // rest of the row is imported and the report lists what was left out
  // (decided 15 Dec 2026). Unit columns on land are different: land has no
  // units, so that row is rejected (see landNoUnits).
  if (type !== "") {
    for (const def of IMPORT_FIELDS) {
      if (def.level !== "asset" || !("types" in def)) continue;
      const types = def.types as readonly string[];
      const cell = text(raw, def.key);
      if (types.includes(type) || cell === "") continue;
      notes.push({ field: def.key, message: "notStoredForType", value: cell });
    }
  }
  if (issues.length > before) return null;

  // Coordinates in one cell are used when the separate columns are empty.
  let latitude = v("latitude");
  let longitude = v("longitude");
  const together = text(raw, "coordinates");
  if (together !== "" && latitude === "" && longitude === "") {
    const pair = splitCoordinates(together);
    if (pair) ({ latitude, longitude } = pair);
    else issues.push({ field: "coordinates", message: "coordinatesCell", value: together });
  }
  if (issues.length > before) return null;

  const input: Record<string, unknown> = {
    type,
    code: v("code"),
    name: v("name"),
    deedNumber: v("deedNumber"),
    city,
    district: v("district"),
    areaSqm: v("areaSqm"),
    purchasePrice: v("purchasePrice"),
    latitude,
    longitude,
    technicalCondition: v("technicalCondition"),
  };
  if (type === "LAND") {
    Object.assign(input, {
      insideUrbanBoundary: v("insideUrbanBoundary"),
      use: v("use"),
      estimatedValue: v("value"),
      pricePerSqm: v("pricePerSqm"),
    });
  }
  if (type === "WAREHOUSE" || type === "REST_HOUSE") {
    Object.assign(input, { marketValue: v("value") });
  }
  if (type === "BUILDING") {
    Object.assign(input, {
      marketValue: v("value"),
      floors: v("floors"),
      yearBuilt: v("yearBuilt"),
    });
  }
  if (issues.length > before) return null;

  const parsed = importAssetSchema.safeParse(input);
  if (!parsed.success) {
    issues.push(...zodIssues(parsed.error, PATH_TO_FIELD));
    return null;
  }
  return { owner: owner.data as string, asset: parsed.data };
}

/** Checks the unit columns of a row. */
function checkUnit(
  raw: RawRow,
  values: ValueMapping | undefined,
  issues: RowIssue[],
  converted: Converted,
  wholeProperty = false,
): ImportUnitInput | null {
  const before = issues.length;
  const v = (k: FieldKey) => formValue(raw, k, values, issues, converted);
  // A rest house's row fills its one built-in unit: only occupancy and the
  // vacancy date are read; code and type are fixed.
  const input = {
    code: wholeProperty ? WHOLE_PROPERTY_UNIT.code : v("unitCode"),
    type: wholeProperty ? WHOLE_PROPERTY_UNIT.type : v("unitType"),
    areaSqm: wholeProperty ? "" : v("unitAreaSqm"),
    occupancy: v("occupancy"),
    vacancyStartDate: v("vacancyStartDate"),
  };
  if (issues.length > before) return null;
  const parsed = importUnitSchema.safeParse(input);
  if (!parsed.success) {
    issues.push(...zodIssues(parsed.error, UNIT_PATH_TO_FIELD));
    return null;
  }
  return parsed.data;
}

/** Words that start a totals row: "الإجمالي", "المجموع", "Total" and the like. */
const TOTALS_WORDS = ["الاجمالي", "اجمالي", "المجموع", "مجموع", "total", "grand total", "sum"].map(
  matchKey,
);

/**
 * True when a cell is a totals label: the whole cell is one of the words, or
 * starts with one followed by a space ("الإجمالي العام"). "مجموعة النخيل"
 * is a name, not a totals row.
 */
export function isTotalsRow(cells: Cell[]): boolean {
  return cells.some((c) => {
    const key = matchKey(cellText(c));
    return TOTALS_WORDS.some((w) => key === w || key.startsWith(`${w} `));
  });
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

type Group = {
  code: string;
  signature: string;
  status: RowStatus;
  firstRow: number;
  planned: PlannedAsset | null;
  reason: DuplicateReason | null;
};

export function buildPlan(grid: Grid, ctx: PlanContext): ImportPlan {
  const rows: RowResult[] = [];
  const groups: Group[] = [];
  const ownersByKey = new Map(ctx.owners.map((o) => [matchKey(o.name), o.id]));
  const existing = new Set([...ctx.existingCodes].map((c) => c.trim().toUpperCase()));
  let current: Group | null = null;
  const cityMapped = Object.values(ctx.columns).includes("city");
  const cityFallback = cityMapped ? null : (ctx.defaultCity ?? null);

  for (let r = ctx.headerRow + 1; r < grid.length; r++) {
    const raw = rawRow(grid[r] ?? [], ctx.columns);
    const hasAsset = filled(raw, ASSET_LEVEL);
    const hasUnit = filled(raw, UNIT_LEVEL);
    if (!hasAsset && !hasUnit) continue;
    // A totals row at the foot of an owner file is skipped quietly (decided 15 Dec 2026).
    if (text(raw, "code") === "" && isTotalsRow(grid[r] ?? [])) continue;

    const result: RowResult = {
      row: r + 1,
      status: "accepted",
      issues: [],
      converted: [],
      notes: [],
    };
    rows.push(result);

    // Which asset does this row belong to?
    const code = text(raw, "code").toUpperCase();
    const signature = assetSignature(raw);
    let group: Group | null = null;
    if (!hasAsset) {
      group = current;
      if (!group) {
        result.status = "rejected";
        result.issues.push({ field: null, message: "noAssetAbove" });
        continue;
      }
    } else if (code !== "") {
      group = groups.find((g) => g.code === code && g.signature === signature) ?? null;
    }

    if (group) {
      // A unit row of an asset already started.
      current = group;
      if (group.status === "rejected") {
        result.status = "rejected";
        result.issues.push({
          field: null,
          message: "assetRowRejected",
          value: String(group.firstRow),
        });
        continue;
      }
      const planned = group.planned!;
      if (planned.asset.type === "LAND") {
        result.status = "rejected";
        result.issues.push({ field: "unitCode", message: "landNoUnits" });
        continue;
      }
      if (planned.asset.type === "REST_HOUSE" && hasUnit) {
        // Its one unit came with the first row; a second unit row is refused.
        result.status = "rejected";
        result.issues.push({ field: "unitCode", message: "restHouseNoUnits" });
        continue;
      }
      if (!hasUnit) {
        // Same asset repeated with no unit: nothing new on this row.
        result.status = group.status;
        planned.rows.push(result.row);
        continue;
      }
      const unit = checkUnit(raw, ctx.values, result.issues, result.converted);
      if (unit && planned.units.some((u) => u.code.toUpperCase() === unit.code.toUpperCase())) {
        result.issues.push({ field: "unitCode", message: "unitRepeated", value: unit.code });
      }
      if (!unit || result.issues.length > 0) {
        result.status = "rejected";
        continue;
      }
      result.status = group.status;
      planned.rows.push(result.row);
      planned.units.push({ row: result.row, ...unit });
      continue;
    }

    // A new asset.
    const checked = checkAsset(
      raw,
      ctx.values,
      result.issues,
      result.converted,
      result.notes,
      cityFallback,
    );
    let unit: ImportUnitInput | null = null;
    if (checked && hasUnit) {
      if (checked.asset.type === "LAND") {
        result.issues.push({ field: "unitCode", message: "landNoUnits" });
      } else if (checked.asset.type === "REST_HOUSE") {
        const ownUnitCells = (["unitCode", "unitType", "unitAreaSqm"] as const).filter(
          (k) => text(raw, k) !== "",
        );
        if (ownUnitCells.length > 0) {
          result.issues.push({ field: ownUnitCells[0], message: "restHouseNoUnits" });
        } else {
          unit = checkUnit(raw, ctx.values, result.issues, result.converted, true);
        }
      } else {
        unit = checkUnit(raw, ctx.values, result.issues, result.converted);
      }
    }
    const ok = checked !== null && result.issues.length === 0;
    const reason: DuplicateReason | null = !ok
      ? null
      : existing.has(code)
        ? "existing"
        : groups.some((g) => g.code === code && g.status !== "rejected")
          ? "inFile"
          : null;
    const g: Group = {
      code,
      signature,
      status: !ok ? "rejected" : reason ? "duplicate" : "accepted",
      firstRow: result.row,
      reason,
      planned: ok
        ? {
            rows: [result.row],
            ownerName: checked.owner,
            ownerId: ownersByKey.get(matchKey(checked.owner)) ?? null,
            asset: checked.asset,
            units: unit ? [{ row: result.row, ...unit }] : [],
          }
        : null,
    };
    result.status = g.status;
    groups.push(g);
    current = g;
  }

  const assets = groups.filter((g) => g.status === "accepted").map((g) => g.planned!);
  const duplicates = groups
    .filter((g) => g.status === "duplicate")
    .map((g) => ({ ...g.planned!, reason: g.reason! }));

  const newOwners: string[] = [];
  const seen = new Set<string>();
  for (const a of assets) {
    const key = matchKey(a.ownerName);
    if (a.ownerId === null && !seen.has(key)) {
      seen.add(key);
      newOwners.push(a.ownerName);
    }
  }

  const count = (s: RowStatus) => rows.filter((r) => r.status === s).length;
  return {
    rows,
    assets,
    duplicates,
    newOwners,
    counts: {
      rows: rows.length,
      accepted: count("accepted"),
      rejected: count("rejected"),
      duplicate: count("duplicate"),
      assets: assets.length,
      units: assets.reduce((n, a) => n + a.units.length, 0),
    },
  };
}
