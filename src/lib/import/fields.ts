import type { ASSET_TYPES } from "@/lib/register/schemas";
import { CITIES } from "@/lib/cities/list";
import { cellText } from "./normalize";

/** City id -> its Arabic and English names, as found in files. */
const CITY_WORDS: Record<string, string[]> = Object.fromEntries(
  CITIES.map((c) => [c.id, [c.ar, c.en]]),
);

/**
 * The register fields a spreadsheet column can be mapped to.
 *
 * Each field has the header names it is usually found under (used to suggest
 * a mapping) and, for choice fields, the words owners use for each value.
 * The person running the import confirms or corrects both; their choices are
 * saved for the organization and win over these defaults.
 */

export type FieldKind = "text" | "number" | "date" | "choice";

/** "asset": describes the asset, repeated or left blank on its unit rows. "unit": one per row. */
export type FieldLevel = "owner" | "asset" | "unit";

export type ImportField = {
  key: string;
  level: FieldLevel;
  kind: FieldKind;
  /** Asset types the field belongs to; absent means every type. */
  types?: readonly (typeof ASSET_TYPES)[number][];
  headers: string[];
  /** Register value -> words found in files. */
  values?: Record<string, string[]>;
  /** Unit word a number cell may carry ("8000 م²", "9,600,000 ريال"), removed before the check. */
  unit?: "sqm" | "sar";
};

export const IMPORT_FIELDS = [
  {
    key: "ownerName",
    level: "owner",
    kind: "text",
    headers: ["المالك", "اسم المالك", "الجهة المالكة", "owner", "owner name"],
  },
  {
    key: "code",
    level: "asset",
    kind: "text",
    headers: ["رمز الأصل", "الرمز", "رقم الأصل", "كود الأصل", "asset code", "code"],
  },
  {
    key: "type",
    level: "asset",
    kind: "choice",
    headers: ["نوع الأصل", "النوع", "asset type", "type"],
    values: {
      LAND: ["أرض", "ارض", "أرض فضاء", "land"],
      WAREHOUSE: ["مستودع", "مستودعات", "warehouse"],
      BUILDING: ["مبنى", "مبني", "عمارة", "building"],
      REST_HOUSE: ["استراحة", "استراحه", "rest house"],
    },
  },
  {
    key: "name",
    level: "asset",
    kind: "text",
    headers: ["اسم العقار", "اسم الأصل", "property name", "asset name"],
  },
  {
    key: "deedNumber",
    level: "asset",
    kind: "text",
    headers: ["رقم الصك", "الصك", "deed number", "deed"],
  },
  {
    // Optional column (item 13). A file without it takes the city chosen on
    // the mapping screen; an empty cell in it is an error, never a silent Riyadh.
    key: "city",
    level: "asset",
    kind: "choice",
    headers: ["المدينة", "المحافظة", "city"],
    values: CITY_WORDS,
  },
  { key: "district", level: "asset", kind: "text", headers: ["الحي", "district"] },
  {
    key: "areaSqm",
    level: "asset",
    kind: "number",
    headers: ["المساحة", "مساحة الأصل", "المساحة الإجمالية", "مساحة الأرض", "area", "area sqm"],
    unit: "sqm",
  },
  {
    key: "latitude",
    level: "asset",
    kind: "number",
    headers: ["خط العرض", "دائرة العرض", "latitude", "lat"],
  },
  {
    key: "longitude",
    level: "asset",
    kind: "number",
    headers: ["خط الطول", "longitude", "long", "lng"],
  },
  {
    // Latitude and longitude written together in one cell, "24.8012, 46.6158".
    key: "coordinates",
    level: "asset",
    kind: "text",
    headers: ["الإحداثيات", "الاحداثيات", "coordinates"],
  },
  {
    key: "technicalCondition",
    level: "asset",
    kind: "choice",
    headers: ["الحالة الفنية", "الحالة", "technical condition", "condition"],
    values: {
      GOOD: ["جيدة", "جيد", "good"],
      FAIR: ["متوسطة", "متوسط", "fair"],
      POOR: ["سيئة", "سيئ", "رديئة", "poor"],
    },
  },
  {
    key: "insideUrbanBoundary",
    level: "asset",
    kind: "choice",
    types: ["LAND"],
    headers: ["داخل النطاق العمراني", "النطاق العمراني", "inside urban boundary"],
    values: { yes: ["نعم", "داخل", "yes"], no: ["لا", "خارج", "no"] },
  },
  {
    key: "use",
    level: "asset",
    kind: "text",
    types: ["LAND"],
    headers: ["الاستخدام", "استخدام الأرض", "use"],
  },
  {
    // Stored as the land's estimated value, or the market value of the other types.
    key: "value",
    level: "asset",
    kind: "number",
    types: ["LAND", "WAREHOUSE", "BUILDING", "REST_HOUSE"],
    headers: [
      "القيمة التقديرية",
      "القيمة السوقية",
      "القيمة",
      "قيمة الأصل",
      "قيمة العقار",
      "estimated value",
      "market value",
      "value",
    ],
    unit: "sar",
  },
  {
    // What the owner paid; every type (after-pilot item 2).
    key: "purchasePrice",
    level: "asset",
    kind: "number",
    headers: ["سعر الشراء", "قيمة الشراء", "تكلفة الشراء", "تكلفة الاستحواذ", "purchase price"],
    unit: "sar",
  },
  {
    // The land price per m2 used for the white land fee and the land's value.
    key: "pricePerSqm",
    level: "asset",
    kind: "number",
    types: ["LAND"],
    headers: ["سعر المتر", "سعر المتر المربع", "قيمة المتر", "price per sqm"],
    unit: "sar",
  },
  {
    key: "floors",
    level: "asset",
    kind: "number",
    types: ["BUILDING"],
    headers: ["عدد الأدوار", "الأدوار", "floors"],
  },
  {
    key: "yearBuilt",
    level: "asset",
    kind: "number",
    types: ["BUILDING"],
    headers: ["سنة البناء", "year built"],
  },
  {
    key: "unitCode",
    level: "unit",
    kind: "text",
    types: ["WAREHOUSE", "BUILDING"],
    headers: ["رقم الوحدة", "رمز الوحدة", "الوحدة", "unit", "unit code", "unit number"],
  },
  {
    key: "unitType",
    level: "unit",
    kind: "choice",
    types: ["WAREHOUSE", "BUILDING"],
    headers: ["نوع الوحدة", "unit type"],
    values: {
      APARTMENT: ["شقة", "apartment"],
      SHOP: ["محل", "محل تجاري", "معرض", "shop"],
      OFFICE: ["مكتب", "office"],
      SUB_WAREHOUSE: ["مستودع فرعي", "مستودع", "sub warehouse"],
      OTHER: ["أخرى", "اخرى", "other"],
    },
  },
  {
    key: "unitAreaSqm",
    level: "unit",
    kind: "number",
    types: ["WAREHOUSE", "BUILDING"],
    headers: ["مساحة الوحدة", "unit area"],
    unit: "sqm",
  },
  {
    key: "occupancy",
    level: "unit",
    kind: "choice",
    types: ["WAREHOUSE", "BUILDING", "REST_HOUSE"],
    headers: [
      "حالة الإشغال",
      "الإشغال",
      "الحالة الإيجارية",
      "حالة التأجير",
      "حالة الوحدة",
      "occupancy",
    ],
    values: {
      OCCUPIED: ["مؤجرة", "مؤجر", "مشغولة", "occupied", "leased"],
      VACANT: ["شاغرة", "شاغر", "فارغة", "فارغ", "vacant"],
    },
  },
  {
    key: "vacancyStartDate",
    level: "unit",
    kind: "date",
    types: ["WAREHOUSE", "BUILDING", "REST_HOUSE"],
    headers: [
      "تاريخ بداية الشغور",
      "تاريخ الشغور",
      "شاغرة منذ",
      "شاغر منذ",
      "vacancy start date",
      "vacant since",
    ],
  },
] as const satisfies readonly ImportField[];

export type FieldKey = (typeof IMPORT_FIELDS)[number]["key"];

export const FIELD_KEYS = IMPORT_FIELDS.map((f) => f.key) as FieldKey[];

export const FIELDS_BY_KEY = Object.fromEntries(
  IMPORT_FIELDS.map((f) => [f.key, f]),
) as unknown as Record<FieldKey, ImportField>;

/** Fields every import needs a column for. */
export const REQUIRED_FIELDS: FieldKey[] = ["ownerName", "code", "type"];

// ---------------------------------------------------------------------------
// Matching header names and value words
// ---------------------------------------------------------------------------

/**
 * Text reduced for comparison: no diacritics or tatweel, one form of alef,
 * no bracketed units like "(م²)", lower case, single spaces.
 */
export function matchKey(text: string): string {
  return cellText(text)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[_\-:]/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Column index -> field, or null when the column is not imported. */
export type ColumnMapping = Record<number, FieldKey | null>;

/** Field -> (file word -> register value), chosen by the user for choice fields. */
export type ValueMapping = Partial<Record<FieldKey, Record<string, string>>>;

/** What the organization saved last time: header text -> field, and value words. */
export type SavedMapping = { columns: Record<string, FieldKey | null>; values: ValueMapping };

/** Unit words in a header ("المساحة م2", "القيمة بالريال") do not change which field it is. */
const HEADER_UNITS =
  /(^|\s)(م2|م²|م ٢|متر مربع|بالمتر المربع|ريال|بالريال|ر\.?س|sar|sqm|m2)(?=\s|$)/gu;

/** A header reduced for matching: matchKey without unit words. */
export function headerKey(text: string): string {
  return matchKey(text).replace(HEADER_UNITS, " ").replace(/\s+/g, " ").trim();
}

/**
 * Suggests a field for each header. A header saved earlier by the
 * organization wins; then an exact known name; each field is used once.
 */
export function suggestColumns(headers: string[], saved?: SavedMapping): ColumnMapping {
  const result: ColumnMapping = {};
  const used = new Set<FieldKey>();
  const savedByKey = new Map(
    Object.entries(saved?.columns ?? {}).map(([h, f]) => [headerKey(h), f] as const),
  );

  headers.forEach((header, index) => {
    const key = headerKey(header);
    if (key === "") return;
    if (savedByKey.has(key)) {
      const field = savedByKey.get(key) ?? null;
      if (field === null || !used.has(field)) {
        result[index] = field;
        if (field) used.add(field);
        return;
      }
    }
  });
  headers.forEach((header, index) => {
    if (index in result) return;
    const key = headerKey(header);
    if (key === "") return;
    const field = IMPORT_FIELDS.find(
      (f) => !used.has(f.key) && f.headers.some((h) => headerKey(h) === key),
    );
    result[index] = field?.key ?? null;
    if (field) used.add(field.key);
  });
  return result;
}

/** The register value for a word in a choice column, or null if unknown. */
export function choiceValue(field: FieldKey, word: string, custom?: ValueMapping): string | null {
  const key = matchKey(word);
  if (key === "") return null;
  const def = FIELDS_BY_KEY[field];
  const own = custom?.[field];
  if (own) {
    for (const [w, v] of Object.entries(own)) if (matchKey(w) === key) return v;
  }
  for (const [value, words] of Object.entries(def.values ?? {})) {
    if (matchKey(value) === key || words.some((w) => matchKey(w) === key)) return value;
  }
  return null;
}
