# Import test spreadsheet

`sample-register-ar.xlsx` is a made-up owner asset list for building and
testing the Phase 3 Excel import. Every name, code and deed number is invented
(deed numbers start with 999, codes with DM-). It contains no tenant names,
phone numbers or ID numbers.

Its layout is a guess at a typical owner spreadsheet, not the client's real
format. Phase 3 is only done when a real owner spreadsheet loads.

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
| 15    | Land DM-LND-001 again, different deed                                        | Rejected                         | Rule: codes are unique in the organization                                                                                           |
| 16    | Type "فيلا"                                                                  | Rejected                         | Rule: type must be land, warehouse or building                                                                                       |
| 17    | Area "كبيرة"                                                                 | Rejected                         | Rule: area must be a number                                                                                                          |
| 18    | Latitude without longitude                                                   | Rejected                         | Rule: coordinates come as a pair                                                                                                     |
| 19    | Unit U1 on a land plot                                                       | Rejected                         | Rule: land has no units                                                                                                              |
| 20    | Technical condition "ممتازة"                                                 | Rejected                         | Rule: good, fair or poor only (decided 15 December 2026)                                                                             |
| 21    | Vacancy date `1447/03/12` (Hijri)                                            | Decision needed                  | Dates are stored Gregorian. Convert Hijri, or reject?                                                                                |
| 22    | Value `1250000.125`                                                          | Rejected                         | Rule: money has at most two decimals                                                                                                 |
| 23    | Totals row "الإجمالي"                                                        | Rejected, or skipped             | Has no asset code. Proposed: report it like any other row                                                                            |

Also needs a decision before Phase 3: both owners in this file are new to the
system. Should the import create owners that do not exist yet, or reject their
rows until the portfolio manager adds them?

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
