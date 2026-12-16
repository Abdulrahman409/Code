# Invented owner spreadsheet

`invented-owner-file-ar.xlsx` is a made-up owner file laid out the way owners
tend to keep their lists, not the way the import was designed. It was written
to find gaps before a real file arrives. Every name, code, deed number and
phone number is invented: deeds start with 999, phones are 0500000xxx, tenants
are "مستأجر تجريبي أ" and so on.

Rebuild it with:

```
node tests/fixtures/import/make-invented-owner-file.mjs
```

Tests: tests/unit/import-invented.test.ts and the "invented owner file" test in
tests/e2e/import.spec.ts.

## Layout

- Sheet 1 "ملخص": a summary page with counts. Not the register.
- Sheet 2 "الأملاك", right to left:
  - Row 1: a merged title. Row 2: a merged Hijri update date.
  - Row 3: merged group headings (asset, unit, tenant).
  - Row 4: the column headers.
  - Rows 5 to 21: assets and units, with a blank row, a subtotal row and a
    grand total row.

Headers that differ from the register's names: "المساحة م2", "قيمة الأصل
(ريال)", "الاحداثيات" (latitude and longitude in one cell), "الحالة الإيجارية",
"شاغرة منذ". The file also has "اسم المستأجر" and "جوال المستأجر", which the
import must never map.

## Expected result per row

With the automatic suggestions and no words translated:

| Row      | Content                                                                   | Expected                | Why                                                                                      |
| -------- | ------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------- |
| 5        | Land, Arabic digits, value with commas, coordinates in one cell           | Accepted                | Digits and separators cleaned; coordinates split                                         |
| 6        | Land "أرض فضاء", code in lower case with a trailing space, area "8000 م²" | Accepted                | The area's unit is removed; the code is trimmed                                          |
| 7        | Land with the value "٥ مليون"                                             | Rejected (value)        | Words are not a number; the owner fixes the cell                                         |
| 8, 9     | Warehouse units 1 and 2, asset columns repeated                           | Accepted                | Repeated asset columns mean the same asset                                               |
| 10       | Warehouse unit 3, occupancy "فاضي", Hijri date 1446/9/1                   | Rejected (unknown word) | Colloquial word; translated once on the mapping screen it becomes vacant from 2025-03-01 |
| 11       | Blank                                                                     | Skipped                 |                                                                                          |
| 12 to 15 | Building with merged asset cells, units 101 to 104                        | Accepted                | Merged cells continue the asset above                                                    |
| 16       | Subtotal "مجموع المؤسسة"                                                  | Skipped                 | Totals rows are skipped                                                                  |
| 17       | Second owner's building, owner name with extra spaces                     | Accepted                | Spaces do not split the owner                                                            |
| 18       | Unit A2 with the date "مارس 2025"                                         | Rejected (date)         | Month and year only is not a date                                                        |
| 19       | Type "استراحة" (rest house)                                               | Accepted                | Rest house is a register type since 16 Dec 2026; it gets its one whole-property unit     |
| 20       | Same code as row 17, different deed                                       | Duplicate               | Goes to the duplicates list                                                              |
| 21       | Grand total "الإجمالي"                                                    | Skipped                 | Totals rows are skipped                                                                  |

Counts: 14 rows, 10 accepted, 3 rejected, 1 duplicate, 6 assets, 7 units listed
(the rest house's built-in unit is added when the import is confirmed), 2 new
owners. After translating "فاضي" to vacant: 11 accepted, 2 rejected.

## Gaps this file found, and the fixes

- Only the first sheet was read, so the summary sheet gave no rows. Now the
  sheet whose headers best match the register is read, and the mapping screen
  lets the user pick another sheet.
- Headers with units ("م2", "(ريال)") and the other names above were not
  recognised. Units are now ignored when matching headers, and the names were
  added.
- "8000 م²" and "750,000 ريال" were refused. The unit a column expects is now
  removed before the number is checked; any other word still fails.
- Coordinates in one cell were not supported. A coordinates column is now
  split into latitude and longitude.
- A warehouse's value was left out. Warehouses have had a market value since
  Phase 8, and the import now fills it.
- Land's price per square metre (used by the white land fee) can be imported.
