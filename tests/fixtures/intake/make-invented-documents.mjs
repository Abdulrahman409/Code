// Builds 20 invented document images for the Phase 6 check: 10 title deeds and
// 10 lease contracts, plus invented-documents.json, the answer key.
//
// Every name, number and date is made up. Deed numbers start with 999, Ejar
// numbers with 999, tenants are invented firms. Each image carries a "test
// sample" banner and watermark, and no official logo, seal or emblem.
// See invented-documents.md for what each document tests.
//
//   node tests/fixtures/intake/make-invented-documents.mjs
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fonts = path.resolve(here, "../../../src/app/fonts");
const font = (file) => pathToFileURL(path.join(fonts, file)).href;

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabicDigits = (s) => String(s).replace(/[0-9]/g, (d) => AR_DIGITS[d]);
const grouped = (n, decimals = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Hijri (Umm al-Qura) date for a Gregorian yyyy-mm-dd, written d/m/yyyy هـ in Arabic digits. */
function hijri(iso) {
  const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).formatToParts(new Date(`${iso}T00:00:00Z`));
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${arabicDigits(`${get("day")}/${get("month")}/${get("year")}`)} هـ`;
}
const dmy = (iso) => iso.split("-").reverse().join("/");

// ---------------------------------------------------------------------------
// Deeds. `shows` is what is printed; `expect` is the right reading.

const deeds = [
  {
    id: "D01",
    note: "Clean, plain layout.",
    shows: { number: "999100200301", district: "النرجس", area: "1500" },
    expect: { deedNumber: "999100200301", district: "النرجس", areaSqm: "1500" },
  },
  {
    id: "D02",
    note: "Number and area in Arabic-Indic digits.",
    shows: {
      number: arabicDigits("999100200302"),
      district: "الياسمين",
      area: arabicDigits("2750.5"),
    },
    expect: { deedNumber: "999100200302", district: "الياسمين", areaSqm: "2750.5" },
  },
  {
    id: "D03",
    note: "Area with thousands separators.",
    shows: { number: "999100200303", district: "السلي", area: grouped(12450.75, 2) },
    expect: { deedNumber: "999100200303", district: "السلي", areaSqm: "12450.75" },
  },
  {
    id: "D04",
    note: "Area in Arabic-Indic digits with an Arabic thousands mark and the unit.",
    shows: { number: "999100200304", district: "المصانع", area: "٣٬٢٠٠ م²" },
    expect: { deedNumber: "999100200304", district: "المصانع", areaSqm: "3200" },
  },
  {
    id: "D05",
    note: "Photographed at a slight angle.",
    shows: { number: "999100200305", district: "الملقا", area: "900" },
    expect: { deedNumber: "999100200305", district: "الملقا", areaSqm: "900" },
    look: "tilted",
  },
  {
    id: "D06",
    note: "Faded, low-contrast copy.",
    shows: { number: "999100200306", district: "العارض", area: "640.25" },
    expect: { deedNumber: "999100200306", district: "العارض", areaSqm: "640.25" },
    look: "faded",
  },
  {
    id: "D07",
    note: "District written with the word حي in front.",
    shows: { number: "999100200307", district: "حي القيروان", area: "1250" },
    expect: { deedNumber: "999100200307", district: "القيروان", areaSqm: "1250" },
    alsoCorrect: { district: ["حي القيروان"] },
  },
  {
    id: "D08",
    note: "Deed date in Hijri only; the date is not one of the fields read.",
    shows: { number: "999100200308", district: "الرمال", area: "5000", hijriOnly: true },
    expect: { deedNumber: "999100200308", district: "الرمال", areaSqm: "5000" },
  },
  {
    id: "D09",
    note: "Small print on a grey photographed background.",
    shows: { number: "999100200309", district: "بنبان", area: "20000" },
    expect: { deedNumber: "999100200309", district: "بنبان", areaSqm: "20000" },
    look: "photo",
  },
  {
    id: "D10",
    note: "Boundary lengths printed beside the total area, to tempt a wrong number.",
    shows: { number: "999100200310", district: "الدرعية الجديدة", area: "3600", borders: true },
    expect: { deedNumber: "999100200310", district: "الدرعية الجديدة", areaSqm: "3600" },
  },
];

// ---------------------------------------------------------------------------
// Leases.

const leases = [
  {
    id: "L01",
    note: "Annual rent stated, paid once a year.",
    tenant: "شركة رمال الاختبار للتجارة",
    start: "2026-01-01",
    end: "2026-12-31",
    rentLine: `الأجرة السنوية: ${grouped(120000)} ريال`,
    payLine: "طريقة السداد: دفعة واحدة سنوياً",
    ejar: "99920260001",
    expect: { annualRent: "120000", paymentFrequency: "ANNUAL" },
  },
  {
    id: "L02",
    note: "Only the monthly rent is stated; the annual rent follows from it.",
    tenant: "مؤسسة الواحة التجريبية للخدمات",
    start: "2026-03-01",
    end: "2027-02-28",
    rentLine: `قيمة الإيجار الشهري: ${grouped(4500)} ريال`,
    payLine: "تُدفع الأجرة شهرياً في أول كل شهر",
    ejar: "99920260002",
    expect: { annualRent: "54000", paymentFrequency: "MONTHLY" },
  },
  {
    id: "L03",
    note: "Dates in Hijri only; the reading must convert them.",
    tenant: "شركة الندى للتجربة المحدودة",
    start: "2026-06-16",
    end: "2027-06-05",
    hijriOnly: true,
    rentLine: `الأجرة السنوية: ${grouped(80000)} ريال`,
    payLine: "طريقة السداد: دفعتان كل ستة أشهر",
    ejar: "99920260003",
    expect: { annualRent: "80000", paymentFrequency: "SEMI_ANNUAL" },
  },
  {
    id: "L04",
    note: "Two-year contract; only the total value is stated.",
    tenant: "شركة السدرة الوهمية للتخزين",
    start: "2026-02-01",
    end: "2028-01-31",
    rentLine: `إجمالي قيمة العقد لمدة سنتين: ${grouped(300000)} ريال`,
    payLine: "طريقة السداد: نصف سنوي",
    ejar: "99920260004",
    expect: { annualRent: "150000", paymentFrequency: "SEMI_ANNUAL" },
  },
  {
    id: "L05",
    note: "Arabic-Indic digits throughout; quarterly payments.",
    tenant: "مؤسسة الغيم التجريبية",
    start: "2026-04-01",
    end: "2027-03-31",
    arabicDigits: true,
    rentLine: `الأجرة السنوية: ${arabicDigits("60000")} ريال`,
    payLine: "طريقة السداد: ربع سنوي (كل ثلاثة أشهر)",
    ejar: "99920260005",
    expect: { annualRent: "60000", paymentFrequency: "QUARTERLY" },
  },
  {
    id: "L06",
    note: "A paper contract with no Ejar number.",
    tenant: "شركة المرجان للاختبار",
    start: "2026-05-01",
    end: "2027-04-30",
    rentLine: `الأجرة السنوية: ${grouped(45000)} ريال`,
    payLine: "طريقة السداد: شهري",
    ejar: null,
    expect: { annualRent: "45000", paymentFrequency: "MONTHLY" },
  },
  {
    id: "L07",
    note: "Rent with separators and halalas.",
    tenant: "مؤسسة الضياء الوهمية للتجارة",
    start: "2026-07-01",
    end: "2027-06-30",
    rentLine: `الأجرة السنوية: ${grouped(96000, 2)} ريال سعودي`,
    payLine: "طريقة السداد: سنوي",
    ejar: "99920260007",
    expect: { annualRent: "96000", paymentFrequency: "ANNUAL" },
    alsoCorrect: { annualRent: ["96000.00"] },
  },
  {
    id: "L08",
    note: "Photographed at an angle.",
    tenant: "شركة الأفق التجريبية للمقاولات",
    start: "2026-08-15",
    end: "2027-08-14",
    rentLine: `الأجرة السنوية: ${grouped(72000)} ريال`,
    payLine: "طريقة السداد: ربع سنوي",
    ejar: "99920260008",
    expect: { annualRent: "72000", paymentFrequency: "QUARTERLY" },
    look: "tilted",
  },
  {
    id: "L09",
    note: "Gregorian dates written day/month/year.",
    tenant: "مؤسسة النسيم للاختبار",
    start: "2026-09-10",
    end: "2027-09-09",
    rentLine: `الأجرة السنوية: ${grouped(38000)} ريال`,
    payLine: "طريقة السداد: نصف سنوي",
    ejar: "99920260009",
    expect: { annualRent: "38000", paymentFrequency: "SEMI_ANNUAL" },
  },
  {
    id: "L10",
    note: "Both Hijri and Gregorian dates shown; faded copy.",
    tenant: "شركة الربوة الوهمية",
    start: "2026-10-01",
    end: "2027-09-30",
    bothDates: true,
    rentLine: `الأجرة السنوية: ${grouped(210000)} ريال`,
    payLine: "طريقة السداد: شهري",
    ejar: "99920260010",
    expect: { annualRent: "210000", paymentFrequency: "MONTHLY" },
    look: "faded",
  },
];

// ---------------------------------------------------------------------------
// The assets the documents belong to, as an agent would key them on the phone.

const assets = [
  { code: "TEST-DOC-01", type: "LAND", deed: "D01", lease: "L01" },
  { code: "TEST-DOC-02", type: "LAND", deed: "D02", lease: "L02" },
  { code: "TEST-DOC-03", type: "WAREHOUSE", deed: "D03", lease: "L03" },
  { code: "TEST-DOC-04", type: "WAREHOUSE", deed: "D04", lease: "L04" },
  { code: "TEST-DOC-05", type: "BUILDING", deed: "D05", lease: "L05" },
  { code: "TEST-DOC-06", type: "BUILDING", deed: "D06", lease: "L06" },
  { code: "TEST-DOC-07", type: "REST_HOUSE", deed: "D07", lease: "L07" },
  { code: "TEST-DOC-08", type: "LAND", deed: "D08", lease: "L08" },
  { code: "TEST-DOC-09", type: "WAREHOUSE", deed: "D09", lease: "L09" },
  { code: "TEST-DOC-10", type: "REST_HOUSE", deed: "D10", lease: "L10" },
];

// ---------------------------------------------------------------------------
// Layout.

const css = `
@font-face { font-family: Plex; font-weight: 400; src: url("${font("plex-arabic-arabic-400.woff2")}"); }
@font-face { font-family: Plex; font-weight: 700; src: url("${font("plex-arabic-arabic-700.woff2")}"); }
@font-face { font-family: Plex; font-weight: 400; src: url("${font("plex-arabic-latin-400.woff2")}"); unicode-range: U+0000-00FF; }
@font-face { font-family: Plex; font-weight: 700; src: url("${font("plex-arabic-latin-700.woff2")}"); unicode-range: U+0000-00FF; }
* { box-sizing: border-box; margin: 0; }
body { width: 1000px; height: 1300px; font-family: Plex, sans-serif; background: #fff; display: grid; place-items: center; }
body.photo { background: #8a8a86; }
.sheet { position: relative; width: 900px; height: 1220px; background: #fffdf8; border: 2px solid #333; padding: 48px 56px; direction: rtl; color: #1b1b1b; overflow: hidden; }
.tilted .sheet { transform: rotate(-3.5deg); }
.photo .sheet { width: 760px; height: 1030px; padding: 36px 40px; font-size: 13px; box-shadow: 8px 10px 30px rgba(0,0,0,.45); }
.faded .sheet { filter: contrast(.45) brightness(1.18) blur(.6px); }
.banner { background: #b91c1c; color: #fff; font-weight: 700; text-align: center; padding: 10px; font-size: 22px; margin: -48px -56px 28px; }
.photo .banner { margin: -36px -40px 22px; font-size: 17px; }
.mark { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.mark span { transform: rotate(-30deg); font-size: 96px; font-weight: 700; color: rgba(185,28,28,.10); white-space: nowrap; direction: ltr; }
h1 { text-align: center; font-size: 34px; margin-bottom: 6px; }
.photo h1 { font-size: 24px; }
.sub { text-align: center; color: #555; margin-bottom: 30px; }
table { width: 100%; border-collapse: collapse; margin-bottom: 26px; font-size: 20px; }
.photo table { font-size: 14px; }
td { border: 1px solid #777; padding: 12px 14px; vertical-align: top; }
td.k { width: 34%; background: #f1eee6; font-weight: 700; }
p { font-size: 19px; line-height: 1.9; margin-bottom: 14px; }
.photo p { font-size: 13px; }
.foot { position: absolute; bottom: 28px; inset-inline: 56px; text-align: center; color: #b91c1c; font-weight: 700; direction: ltr; font-size: 16px; }
`;

const page = (
  look,
  inner,
) => `<!doctype html><html lang="ar"><head><meta charset="utf-8"><style>${css}</style></head>
<body class="${look ?? ""}"><div class="sheet">
<div class="banner">عينة اختبار ـ بيانات وهمية ـ ليست وثيقة رسمية</div>
<div class="mark"><span>TEST SAMPLE</span></div>
${inner}
<div class="foot">TEST SAMPLE · INVENTED DATA · NOT AN OFFICIAL DOCUMENT</div>
</div></body></html>`;

const row = (k, v) => `<tr><td class="k">${k}</td><td>${v}</td></tr>`;

function deedHtml(d) {
  const s = d.shows;
  const date = s.hijriOnly
    ? hijri("2019-04-14")
    : `${hijri("2021-11-02")} الموافق ${dmy("2021-11-02")} م`;
  const borders = s.borders
    ? `<table>${row("الحد الشمالي", "شارع عرض 20 م بطول 60 م")}${row("الحد الجنوبي", "قطعة رقم 14 بطول 60 م")}${row("الحد الشرقي", "شارع عرض 15 م بطول 60 م")}${row("الحد الغربي", "قطعة رقم 12 بطول 60 م")}</table>`
    : "";
  return page(
    d.look,
    `<h1>صك ملكية عقار</h1><div class="sub">نموذج اختبار مخترع لأغراض تجربة النظام</div>
<table>
${row("رقم الصك", s.number)}
${row("تاريخ الصك", date)}
${row("المدينة", "الرياض")}
${row("الحي", s.district)}
${row("رقم القطعة", "13")}
${row("رقم المخطط", "9990/أ")}
${row("المساحة الإجمالية", s.area.includes("م²") ? s.area : `${s.area} متر مربع`)}
${row("نوع العقار", "أرض")}
</table>
${borders}
<p>هذه الصفحة مخترعة بالكامل لاختبار قراءة المستندات في النظام، ولا تمثل صكاً حقيقياً ولا تصدر عن أي جهة.</p>`,
  );
}

function leaseHtml(l) {
  const digits = (s) => (l.arabicDigits ? arabicDigits(s) : s);
  const date = (iso) =>
    l.hijriOnly
      ? hijri(iso)
      : l.bothDates
        ? `${hijri(iso)} الموافق ${iso} م`
        : l.id === "L09"
          ? `${dmy(iso)} م`
          : digits(`${iso} م`);
  return page(
    l.look,
    `<h1>عقد إيجار</h1><div class="sub">نموذج اختبار مخترع لأغراض تجربة النظام</div>
<table>
${l.ejar ? row("رقم العقد", digits(l.ejar)) : row("نوع العقد", "عقد ورقي")}
${row("المؤجر", "مالك تجريبي")}
${row("المستأجر", l.tenant)}
${row("تاريخ بداية العقد", date(l.start))}
${row("تاريخ نهاية العقد", date(l.end))}
</table>
<p>${l.rentLine}</p>
<p>${l.payLine}</p>
<p>هذه الصفحة مخترعة بالكامل لاختبار قراءة المستندات في النظام، ولا تمثل عقداً حقيقياً.</p>`,
  );
}

// ---------------------------------------------------------------------------

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1000, height: 1300 } });
async function shoot(html, file) {
  await tab.setContent(html, { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: path.join(here, file), type: "jpeg", quality: 78 });
}
for (const d of deeds) await shoot(deedHtml(d), `${d.id.toLowerCase()}-deed.jpg`);
for (const l of leases) await shoot(leaseHtml(l), `${l.id.toLowerCase()}-lease.jpg`);
await browser.close();

const key = {
  note: "Invented documents for the Phase 6 check. Every value is made up.",
  assets,
  documents: [
    ...deeds.map((d) => ({
      id: d.id,
      file: `${d.id.toLowerCase()}-deed.jpg`,
      kind: "DEED",
      tests: d.note,
      expect: d.expect,
      ...(d.alsoCorrect ? { alsoCorrect: d.alsoCorrect } : {}),
    })),
    ...leases.map((l) => ({
      id: l.id,
      file: `${l.id.toLowerCase()}-lease.jpg`,
      kind: "LEASE",
      tests: l.note,
      expect: {
        tenantName: l.tenant,
        startDate: l.start,
        endDate: l.end,
        ...l.expect,
        ejarContractNumber: l.ejar,
      },
      ...(l.alsoCorrect ? { alsoCorrect: l.alsoCorrect } : {}),
    })),
  ],
};
writeFileSync(path.join(here, "invented-documents.json"), `${JSON.stringify(key, null, 2)}\n`);
console.log(`Wrote ${deeds.length + leases.length} images and the answer key.`);
