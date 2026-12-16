# Import test spreadsheet

`sample-register-ar.xlsx` is a made-up owner asset list for building and
testing the Phase 3 Excel import. Every name, code and deed number is invented
(deed numbers start with 999, codes with DM-). It contains no tenant names,
phone numbers or ID numbers.

Its layout is a guess at a typical owner spreadsheet, not the client's real
format. A second, messier invented file is described in
[invented-owner-file.md](invented-owner-file.md). Phase 3 was closed on these
invented files (decided 16 December 2026); loading a real owner spreadsheet
moved to the pilot (Phase 10).

## Layout

- Sheet "سجل الأصول", right to left.
- Rows 1 and 2: a title and an update date (Hijri). Row 3 empty.
- Row 4: column headers in Arabic.
- Rows 5 to 22: one row per asset, or per unit for warehouses and buildings.
- Row 23: a totals row with a formula.

Columns: م، المالك، رمز الأصل، نوع الأصل، رقم الصك، الحي، المساحة (م²)،
داخل النطاق العمراني، القيمة التقديرية (ريال)، خط العرض، خط الطول، الحالة
الفنية، رقم الوحدة، نوع الوحدة، مساحة الوحدة (م²)، حالة الإشغال، تاريخ بداية
الشغور، ملاحظات.

## Expected result per row

"Rule" means the rule already exists in the register and the import must apply
it. "Proposed" and "Decision needed" are not decided yet; see the open
questions in docs/PROGRESS.md.

| Row   | Content                                                                      | Expected                         | Why                                                                                                                                  |
| ----- | ---------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 5     | Land DM-LND-001                                                              | Accepted                         | Valid                                                                                                                                |
| 6     | Land DM-LND-002, area `١٢٠٠٠`, value `4,750,000.50`                          | Accepted                         | Proposed: read Arabic digits and thousands separators                                                                                |
| 7-9   | Warehouse DM-WHS-001 with units W1 to W3, asset columns repeated on each row | Accepted: one asset, three units | Proposed: repeated asset columns mean the same asset. Row 9 has a real Excel date cell                                               |
| 10-13 | Building DM-BLD-001; asset columns only on row 10, blank on 11 to 13         | Accepted: one asset, four units  | Proposed: blank asset columns continue the asset above (merged-cell style). Row 13 is vacant with no date, which the register allows |
| 14    | Land with no code                                                            | Rejected                         | Rule: code is required                                                                                                               |
| 15    | Land DM-LND-001 again, different deed                                        | Duplicates list                  | Decided 15 December 2026: row 5 is imported; this row goes to the portfolio manager's duplicates list to apply or dismiss            |
| 16    | Type "فيلا"                                                                  | Rejected                         | Rule: type must be land, warehouse or building                                                                                       |
| 17    | Area "كبيرة"                                                                 | Rejected                         | Rule: area must be a number                                                                                                          |
| 18    | Latitude without longitude                                                   | Rejected                         | Rule: coordinates come as a pair                                                                                                     |
| 19    | Unit U1 on a land plot                                                       | Rejected                         | Rule: land has no units                                                                                                              |
| 20    | Technical condition "ممتازة"                                                 | Rejected                         | Rule: good, fair or poor only (decided 15 December 2026)                                                                             |
| 21    | Vacancy date `1447/03/12` (Hijri)                                            | Accepted, date converted         | Decided 15 December 2026: Hijri dates are converted to Gregorian (Umm al-Qura) and the report shows the converted date               |
| 22    | Value `1250000.125`                                                          | Rejected                         | Rule: money has at most two decimals                                                                                                 |
| 23    | Totals row "الإجمالي"                                                        | Skipped quietly                  | Decided 15 December 2026: a totals row is not imported and not listed as rejected                                                    |

A code that already exists in the system, or appears earlier in the same file,
does not change anything by itself: the row goes to the portfolio manager's
duplicates list, where it is applied or dismissed (decided 15 December 2026).

Both owners in this file are new to the system. Decided 15 December 2026: the
import creates owners it does not know yet.

## Value words the column mapping must translate

| Column               | Words in the file                 | Register value                                |
| -------------------- | --------------------------------- | --------------------------------------------- |
| نوع الأصل            | أرض، مستودع، مبنى                 | LAND, WAREHOUSE, BUILDING                     |
| داخل النطاق العمراني | نعم، لا                           | yes, no                                       |
| الحالة الفنية        | جيدة، متوسطة، سيئة                | GOOD, FAIR, POOR                              |
| نوع الوحدة           | شقة، محل، مكتب، مستودع فرعي، أخرى | APARTMENT, SHOP, OFFICE, SUB_WAREHOUSE, OTHER |
| حالة الإشغال         | مؤجرة، شاغرة                      | OCCUPIED, VACANT                              |

"مؤجرة" differs on purpose from the app's own label "مشغولة": owners use
their own words, so the mapping step has to translate values as well as
column names.
