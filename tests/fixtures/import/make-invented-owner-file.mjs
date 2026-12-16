// Builds invented-owner-file-ar.xlsx: a made-up owner spreadsheet laid out the
// way owners tend to keep them, not the way the import was designed. Every
// name, code, deed number and phone number is invented (deeds start with 999,
// phones are 0500000xxx). See invented-owner-file.md for what each row tests.
//
//   node tests/fixtures/import/make-invented-owner-file.mjs
import ExcelJS from "exceljs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const wb = new ExcelJS.Workbook();
wb.creator = "test fixture";

// Sheet 1: a summary page in front of the data, as owners often have.
const summary = wb.addWorksheet("ملخص", { views: [{ rightToLeft: true }] });
summary.addRow(["ملخص أملاك المؤسسة (نموذج للاختبار)"]);
summary.addRow([]);
summary.addRow(["البيان", "العدد"]);
summary.addRow(["أراضٍ", 3]);
summary.addRow(["مستودعات", 1]);
summary.addRow(["عمائر", 2]);

// Sheet 2: the asset list.
const ws = wb.addWorksheet("الأملاك", { views: [{ rightToLeft: true }] });
const OWNER = "مؤسسة النخيل التجريبية";
const OWNER2 = "شركة الواحة للاختبار";

const headers = [
  "م", // A
  "اسم المالك", // B
  "كود الأصل", // C
  "النوع", // D
  "رقم الصك", // E
  "الحي", // F
  "المساحة م2", // G
  "قيمة الأصل (ريال)", // H
  "الاحداثيات", // I  one cell "lat, lng"
  "الحالة", // J
  "رقم الوحدة", // K
  "نوع الوحدة", // L
  "مساحة الوحدة م2", // M
  "الحالة الإيجارية", // N
  "شاغرة منذ", // O
  "اسم المستأجر", // P  personal data: must never be imported
  "جوال المستأجر", // Q  personal data: must never be imported
  "ملاحظات", // R
];

ws.addRow(["كشف أملاك مؤسسة النخيل التجريبية (بيانات مختلقة للاختبار)"]);
ws.mergeCells("A1:R1");
ws.addRow(["آخر تحديث: ١٤٤٨/٠٦/٢٠هـ"]);
ws.mergeCells("A2:R2");
// Row 3: group headings over the real headings.
ws.addRow([
  "بيانات الأصل",
  ...Array(9).fill(null),
  "بيانات الوحدة",
  ...Array(4).fill(null),
  "بيانات المستأجر",
  null,
  null,
]);
ws.mergeCells("A3:J3");
ws.mergeCells("K3:O3");
ws.mergeCells("P3:R3");
ws.addRow(headers); // row 4

const rows = [
  // 5: land, Arabic digits, value in words-free text with separators, coordinates in one cell
  [
    1,
    OWNER,
    "NK-LND-01",
    "ارض",
    "999100200301",
    "الملقا",
    "١٥٬٠٠٠",
    "22,500,000",
    "24.8012, 46.6158",
    "جيد",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "أرض فضاء على شارعين",
  ],
  // 6: land written "أرض فضاء", area with unit text, Hijri-free
  [
    2,
    OWNER,
    "nk-lnd-02 ",
    "أرض فضاء",
    "999100200302",
    "القيروان",
    "8000 م²",
    9600000,
    null,
    "متوسط",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  // 7: land with value in "millions" words (cannot be read as a number)
  [
    3,
    OWNER,
    "NK-LND-03",
    "أرض",
    "999100200303",
    "النرجس",
    4200,
    "٥ مليون",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "القيمة تقريبية",
  ],
  // 8-10: warehouse, unit rows repeat the asset columns
  [
    4,
    OWNER,
    "NK-WHS-01",
    "مستودعات",
    "999100200304",
    "السلي",
    6000,
    12000000,
    null,
    "جيد",
    "1",
    "مستودع",
    2000,
    "مؤجر",
    null,
    "مستأجر تجريبي أ",
    "0500000101",
    null,
  ],
  [
    5,
    OWNER,
    "NK-WHS-01",
    "مستودعات",
    "999100200304",
    "السلي",
    6000,
    12000000,
    null,
    "جيد",
    "2",
    "مستودع",
    2000,
    "مؤجر",
    null,
    "مستأجر تجريبي ب",
    "0500000102",
    null,
  ],
  [
    6,
    OWNER,
    "NK-WHS-01",
    "مستودعات",
    "999100200304",
    "السلي",
    6000,
    12000000,
    null,
    "جيد",
    "3",
    "مستودع",
    2000,
    "فاضي",
    "1446/9/1",
    null,
    null,
    "شاغر منذ رمضان",
  ],
  // 11: blank row in the middle
  [],
  // 12-15: building with merged asset cells (real Excel merges), units numbered 101..
  [
    7,
    OWNER,
    "NK-BLD-01",
    "عمارة",
    "999100200305",
    "العليا",
    1800,
    30000000,
    "24.6950, 46.6850",
    "جيد",
    101,
    "شقة",
    140,
    "مؤجر",
    null,
    "مستأجر تجريبي ج",
    "0500000103",
    null,
  ],
  [
    8,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    102,
    "شقة",
    140,
    "شاغر",
    new Date(Date.UTC(2026, 2, 1)),
    null,
    null,
    null,
  ],
  [
    9,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    103,
    "محل تجاري",
    90,
    "مؤجر",
    null,
    "مستأجر تجريبي د",
    "0500000104",
    null,
  ],
  [
    10,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    104,
    "مكتب",
    120,
    "شاغر",
    "01-03-2025",
    null,
    null,
    null,
  ],
  // 16: subtotal row for the first owner
  [
    null,
    "مجموع المؤسسة",
    null,
    null,
    null,
    null,
    30800,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  // 17: second owner, owner name with extra spaces
  [
    11,
    " شركة الواحة  للاختبار ",
    "WH-BLD-01",
    "مبنى",
    "999100200306",
    "الياسمين",
    2400,
    "18,750,000.00",
    null,
    "سيئ",
    "A1",
    "شقة",
    160,
    "مؤجرة",
    null,
    "مستأجر تجريبي هـ",
    "0500000105",
    null,
  ],
  // 18: same owner, unit row with the vacancy date as month and year only
  [
    12,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "A2",
    "شقة",
    160,
    "شاغرة",
    "مارس 2025",
    null,
    null,
    null,
  ],
  // 19: type the register does not have
  [
    13,
    OWNER2,
    "WH-FRM-01",
    "استراحة",
    "999100200307",
    "العمارية",
    5000,
    3500000,
    null,
    "جيد",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  // 20: same code as row 17 with a different deed (a real duplicate)
  [
    14,
    OWNER2,
    "WH-BLD-01",
    "مبنى",
    "999100200399",
    "الياسمين",
    2400,
    18750000,
    null,
    "سيئ",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "مكرر؟",
  ],
  // 21: grand total
  [
    null,
    "الإجمالي",
    null,
    null,
    null,
    null,
    39600,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
];
for (const r of rows) ws.addRow(r);
// Real merged cells for the building's asset columns (rows 12 to 15).
for (const col of ["B", "C", "D", "E", "F", "G", "H", "I", "J"]) ws.mergeCells(`${col}12:${col}15`);
// The same for the second owner's building (rows 17 and 18).
for (const col of ["B", "C", "D", "E", "F", "G", "H", "I", "J"]) ws.mergeCells(`${col}17:${col}18`);

ws.getRow(4).font = { bold: true };
ws.getRow(3).font = { bold: true };

await wb.xlsx.writeFile(path.join(here, "invented-owner-file-ar.xlsx"));
console.log("written invented-owner-file-ar.xlsx");
