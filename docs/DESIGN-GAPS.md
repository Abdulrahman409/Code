# Design guide: what differs on screens that already exist

The look and feel guide is kept in [DESIGN-GUIDE.md](DESIGN-GUIDE.md). New screens follow it from 18 December 2026 (the trends pages are the first). This list compares it with the screens built before.

Approved in full on 19 December 2026: A, B and C are applied in that order, then each D item is scoped before any code.

| Group | Status                                                                |
| ----- | --------------------------------------------------------------------- |
| A     | Done 19 December 2026                                                 |
| B     | Done 19 December 2026                                                 |
| C     | Done 19 December 2026                                                 |
| D     | 16, 17 and 18 done 19 December 2026; 19 and 20 to scope one at a time |

The app already follows most of the guide's approach: IBM Plex Sans Arabic served from our own server, one teal brand colour, thin borders, logical properties for right-to-left and left-to-right, Western digits for amounts, and muted status pills.

## A. Colours, sizes and shapes (one file, every screen at once)

Done. One deliberate difference from the guide: the quietest grey text is `#6B777B` instead of `#7D8A8E`, because the guide's value fails the 4.5:1 contrast minimum on white. The owner page's compact table uses a slightly tighter line height so the page still fits a 1366 by 768 screen.

These live in `src/app/globals.css`, so one change restyles the whole app.

| #   | Item                      | Now                                               | Guide                                                            |
| --- | ------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| 1   | Brand colour              | `#0F4C5C` teal                                    | `#0D2B32` deep teal-navy, hover `#17434D`, tint `#EBF1F2`        |
| 2   | Page background and greys | cool grey with a trace of teal                    | warm stone `#F7F6F3`, borders `#E2DFD9`, table headers `#EFECE6` |
| 3   | Text colours              | grey scale                                        | `#131D20` main, `#526065` secondary, `#7D8A8E` quiet             |
| 4   | Status colours            | Tailwind green, amber, red                        | `#1F6B4D`, `#945D14`, `#9E2F2B` on their pale fills              |
| 5   | Corners                   | cards 8 px, buttons 6 px, pills fully round       | cards 6 px, buttons and badges 4 px                              |
| 6   | Shadows                   | light shadow on cards, buttons lift on hover      | borders only; shadow only on menus and drawers                   |
| 7   | Text sizes                | page title 20 px, card title 16 px, figures 24 px | 24 px, 18 px, 28 px                                              |
| 8   | Table rows                | about 40 px, compact 32 px                        | 44 px, header text 12 px                                         |

## B. Words and numbers

Done. Amounts keep halalas ("145,000.00 ر.س", "SAR 145,000.00"); the symbol is lighter on screen and plain text in sentences, the Excel files and print. Field labels such as "(ريال)" are unchanged. Codes in tables, lists and the Ejar number use IBM Plex Mono; page titles stay in the main font.

| #   | Item                       | Now                                              | Guide                                                      |
| --- | -------------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| 9   | Digits in Arabic sentences | two messages use Arabic-Indic digits ("١٢ شهرًا") | Western digits everywhere                                  |
| 10  | Currency                   | "15,000.00 ريال", same weight as the number      | "15,000 ر.س", symbol lighter than the number               |
| 11  | Codes and references       | IBM Plex Sans                                    | IBM Plex Mono (one more font file, served from our server) |

## C. Layout

Done. Menu groups (decided 19 December 2026): Overview (overview, owner page, trends); Assets (assets, owners and the census pages: phone intake, import, census progress, review, agents, scorecards); Leases and tenants (leases, arrears cases); Finance (net income, fees, classification, reports); Maintenance and operations (maintenance, compliance); Governance (AI reading accuracy, users, settings). Menu 248 px with faint dividers between groups and the platform name at 45% at the bottom. The company logo, or the building mark when there is none, sits in a white 36 px square. Login: form on a white 55% half with the platform mark and "تسجيل الدخول إلى محفظتك", a deep teal-navy 45% panel with a plot-grid pattern and one value line; on phones a 6 px bar at the top. The drawn skyline is gone, as the guide asks.

| #   | Item                  | Now                                           | Guide                                                                                 |
| --- | --------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------- |
| 12  | Menu groups           | Portfolio, Census, Analysis, Admin            | Overview, Assets, Leases and tenants, Finance, Maintenance and operations, Governance |
| 13  | Menu width and footer | about 256 px, user and language at the bottom | 248 px, plus a faint platform mark and name                                           |
| 14  | Company logo          | in the menu header                            | inside a white 36 px square                                                           |
| 15  | Login                 | branded two-part page                         | 55/45 split, deep teal panel with a faint plot-grid pattern, one value line           |

## D. New behaviour, not only looks

These add features. Each would go through the usual scoping before any code.

| #   | Item                                                                                            |
| --- | ----------------------------------------------------------------------------------------------- |
| 16  | Clicking a property, lease, expense or request opens a 520 px side drawer instead of a new page |
| 17  | An activity log tab on every record (who changed what, old value to new value)                  |
| 18  | Tenant request page: category tiles, a ticket number on the confirmation screen                 |
| 19  | Printed unit QR sheet on A5 with the layout in section 3.4                                      |
| 20  | PDF reports with a letterhead, a four-figure summary strip and a footer on every page           |

### 16. Side drawers (done 19 December 2026)

Scoped answers: a read-only summary with an "open the full page" button; every list that links to an asset, lease, expense or maintenance request, reports included; the summary contents as listed below.

- Asset: code, type, city, owner, agent, review status, units leased of total, rent due this year, arrears, open maintenance requests and compliance alerts (each only for roles that see them today).
- Lease: property and unit, tenant name (only for roles that see it on the lease page today; never the phone), term, annual rent, payment frequency, collected, arrears, expiry alert, open case.
- Expense: type, property, date, amount, note, who recorded it, receipt links.
- Maintenance request: job type, step, late flag, property and unit, date raised, source, contractor, cost. No description or phone.
- Every drawer shows the latest 5 changes from the activity log.
- The drawer slides in from the inline end (the left in Arabic), 520 px wide. Esc, the close button, the backdrop and the browser back button close it; the list behind keeps its filters. A drawer address opened directly shows the same summary as a page. Access is checked on the server like the full page, and refusals are logged.
- Breadcrumbs and single "open the lease" style links still go to the full page.

### 18. Tenant report tiles and ticket number (done 19 December 2026)

Scoped answers: six fixed tiles as in the guide (electrical, plumbing, AC, doors and structure, cleaning, other); the manager maps each tile once to one of the company's job types; a ticket number "MT-2026-0001" on every request, counting up per company and restarting each January; an optional reporter name and a header naming the property.

- Tiles: the 2 x 3 grid in the guide, selected tile in brand border and tint. A tile the manager leaves empty is not shown, and is refused if sent anyway. The mapping sits with the job types on the maintenance page and in Settings.
- Header: company logo and name, then "type in district · unit" with a lock icon. The property's name when it has one (added the same day, optional), otherwise type and district.
- Form: description, a photo button with up to three thumbnails, optional name, phone, full-width 48 px send button. The name is personal data: hidden in the audit log, shown only to staff who see the phone.
- Confirmation: check icon, the ticket number in the code font, the Riyadh time, and a button that shares the number (or copies it where sharing is not offered).
- Ticket numbers are set by the database on insert, so staff requests, tenant reports and imports all get one, and they cannot be changed afterwards. Existing requests were numbered oldest first. The number shows on the maintenance list, the request page and the drawer.
- Footer: "مدار عبر منصة ضبط المحفظة العقارية".

### 17. Activity log (done 19 December 2026)

Scoped answers: logs on the asset, lease, maintenance request, compliance document and arrears case; anyone who can open the record sees its log; a closed section at the bottom of each page, and the full asset history page stays.

- Asset page: the asset, its type details, units, leases, payments, expenses and files. Links to the full history page.
- Lease page: the lease, its payments and files.
- Maintenance request page: the request, its work order steps, photos and invoice.
- Each compliance row on the asset and unit pages: that document type's current and earlier records and their scans.
- Case page: every saved case on the lease, its contacts and notice files.
- Each entry: `[2026-12-19 14:05]` in the code font, name (role), what changed, the action, then one line per field: "from 48,000.00 ر.س to 52,000.00 ر.س". The latest 20 show; personal fields stay hidden as they are in the audit log.

### 19. Unit QR sheet (done 19 December 2026)

Scoped answers: the maintenance phone is one company setting the admin enters next to the name and logo, printed on every sheet when set and left off when empty; the fallback under the code is the full tenant link in small monospace (no new short code); sheets print on A5 or A4, one unit at a time or every unit of a property in one go.

- Layout as in the guide, black only: 148 x 210 mm with 14 mm margins and a 1 pt border inset 10 mm. A4 is the same layout scaled by √2.
- Header: company logo (up to 14 mm high) and name on the start side, the platform emblem in a 10 mm square on the end side, a 0.75 pt rule below.
- Middle: the property type at 10 pt, then the property's name (or its district or city) and the unit at 22 pt bold. Never the property's code. The QR code at 50 x 50 mm, error correction H, inside a 4 mm white quiet zone with corner crop marks. The instruction in the page's language and, smaller, in the other one.
- Footer: the full link in the code font on the start side, "هاتف الصيانة" and the number on the end side, the unit code in small type under the link (the unit code serves as the serial; no new numbering).
- Paper size: an A5 / A4 switch on the page; printing uses that paper size with no browser margins, and the report letterhead stays off.
- Whole property: "print QR sheets for all units" on the property's units list (roles with maintenance work). One page per unit with a link; units without a link are counted on screen and left out.

### 20. Printed report letterhead, summary strip and footer (done 19 December 2026)

Scoped answers: each report shows its own four summary figures (listed below, agreed before building); the reference is the report code and the time the page was opened, e.g. `RPT-LEASES-20261219-1405`, not stored or counted.

- Letterhead, print only: a 2.5 pt brand rule across the top, the company's logo and name on the start side, the report title, the period ("as of [date]", or the 12-month range for net income, plus the city when filtered) and the reference in the code font on the end side.
- Summary strip: four equal bordered cells.
  - Dashboard: total at risk, approved properties, market value, units let.
  - Leases: total arrears, arrears over a year, leases ending soon, units with no collection.
  - Fees: owners over the threshold, white land fees, vacant property fees, total.
  - Net income: collected, expenses, net income, yield on value.
  - Classification: classified, value at risk, unclassified, awaiting approval.
  - Scorecards: agents, then collection, vacancy and data completeness for all agents taken together (weighted by size).
  - Census: all properties, approved, under review, returned.
- Footer on every page, drawn in the page margin so the browser numbers the pages: "أُصدر بواسطة: [name] · [Riyadh date and time]" on the start side, "صفحة X من Y" in the middle, the platform mark (6 mm) on the end side.
- A4 portrait with 16 mm margins. Tables in print: stone header row, 0.5 pt row lines only, 1.5 pt line above the totals row.
- The old "exported on" line and the plain company line give way to the letterhead on these seven pages; other pages print as before.
- Not done: A4 landscape for wide rent rolls (no such report yet).

## Points to confirm

- Demo data spread over Riyadh, Jeddah and Dammam: yes (decided 18 December 2026). Full multi-city chosen: scoped as after-pilot item 13 in AFTER-PILOT-PLAN.md.
- Amounts keep halalas ("145,000.00") (decided 18 December 2026). Item 10 changes only the currency name and its weight, if approved.
