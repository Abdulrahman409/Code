# After-pilot plan (draft, no code)

Your decision (17 December 2026): plan the after-pilot work now and build nothing until the pilot (Phase 10) ends. At the end of the pilot this plan is reviewed with its results, items are chosen, and the chosen ones become phases in docs/PROGRESS.md with a "done when" each.

The items are the backlog in docs/DIRECTION.md. Hours are rough first estimates for planning, at 8 hours a week. Each is re-estimated when picked up. No business rule is decided here; the questions under each item are the ones that must be answered first.

## Progress

- 17 December 2026: you chose to start the backlog before the pilot. Item 4 (owner portal) is built: owner access from the owners page and the company's name and logo. See docs/PROGRESS.md.
- 17 December 2026: item 2 is built: expenses with receipts, purchase price, and the net income and yield page. See docs/PROGRESS.md.
- 17 December 2026: item 3 is built: arrears case files (automatic and by-hand opening, contacts with next steps, formal notices with files, closing by the portfolio manager, days late set by the manager or admin). Checked on the Mac. See docs/PROGRESS.md.
- 18 December 2026: item 1 is built: maintenance requests from staff and from tenants through a per-unit link and QR code, contractors with agreed prices and response times, approval above a cost limit, and an automatic expense when an order is finished. Checked on the Mac. See docs/PROGRESS.md.
- 18 December 2026: item 5 is built: document types kept by the company (property or unit level, alert days, required property or unit types), documents with files and history, renewal and "renewal applied for", a compliance page worst first, sections on property and unit pages, and a line on the owner dashboard. Checked on the Mac. See docs/PROGRESS.md.
- 18 December 2026: item 10 is built: each month frozen per property after it ends (the last 12 rebuilt on first run), a trends page with four headline figures, six monthly charts and filters by district, owner, type and agent, drill-down to a month and a property, a note where records were corrected after freezing, and the overview chart on frozen months. Targets were left out, as you chose. Checked on the Mac. See docs/PROGRESS.md.
- 18 to 19 December 2026: item 13 is built: a city per property, fee values per city, city filters, the Kingdom map and a demo over Riyadh, Jeddah and Dammam. Official Jeddah and Dammam values still to confirm. See docs/PROGRESS.md.
- 19 December 2026: co-owned shares are built (asked for outside this list): shares as parts of the deed, co-owners' access, money by share, white land "rule pending" and frozen months by share. Checked on the Mac. See docs/PROGRESS.md and docs/co-owned-shares.md.
- 19 December 2026: item 6 is built: a comparison page with each property against its type's median, decline alerts against the three-month average with thresholds in Settings, an Excel file and a line on the owner page. Owners see their own properties, by share. Checked on the Mac. See docs/PROGRESS.md and docs/compare-and-decline.md.
- 19 December 2026: item 7 is built: improvement scenarios on each property (keep as it is, lease better, renovate then lease, sell) with net cash, present value, yield and payback, a list of properties with their best option and the owners' choices, and an Excel file. The discount rate and period are in Settings. Owners see their own by share and mark the option they prefer; finance reads. See docs/PROGRESS.md and docs/improvement-scenarios.md. Checked on the Mac.
- 20 December 2026: item 11 is built: units marked short-term, booking statements from our template or a platform file with column matching (guest names never read), a short-term page by month, unit and platform with an Excel file, short-term income in net income and the frozen months, expenses naming a unit, and short-term units out of lease occupancy and the vacant fee. See docs/PROGRESS.md and docs/short-term-rentals.md. Checked on the Mac.

## What already exists

- **Item 4, owner portal: mostly built.** The owner role, read-only owner dashboard, PDF and Excel reports and per-owner scoping are in place. What remains is small: owner invitations by the company and the company's name on the owner's screens.
- **Arrears, alerts and lease expiry** (Phase 4) are the base for items 3 and 5.
- **Settings tables with effective dates** (Phase 7) are the pattern for any new rates or thresholds.
- **Phone intake and review** (Phases 5 and 6) are the pattern for anything entered in the field, such as maintenance requests.

## Items

| #   | Item                                                                                                                                                   | Builds on                     | Rough hours | Weeks at 8 h |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | ----------- | ------------ |
| 4   | Owner portal: invitations, company branding                                                                                                            | Owner role, Phase 8           | 8 to 12     | 1 to 1.5     |
| 2   | Expenses per asset, net income and net yield                                                                                                           | Assets, leases, payments      | 24 to 32    | 3 to 4       |
| 5   | Compliance obligations: licences, certificates, renewal alerts                                                                                         | Lease expiry alerts           | 16 to 24    | 2 to 3       |
| 3   | Arrears case files: contacts made, next step, tenant history                                                                                           | Phase 4 arrears               | 16 to 24    | 2 to 3       |
| 1   | Maintenance: requests, work orders, documentation                                                                                                      | Phone intake, attachments     | 40 to 56    | 5 to 7       |
| 10  | Monthly figure snapshots, trends, filters, drill-down, targets                                                                                         | Dashboards, items 2 and 6     | 32 to 48    | 4 to 6       |
| 6   | Comparing assets, decline alerts                                                                                                                       | Item 10 snapshots             | 12 to 16    | 1.5 to 2     |
| 7   | Improvement scenarios per asset                                                                                                                        | Items 2 and 6, classification | 24 to 32    | 3 to 4       |
| 11  | Short-term rental oversight: statement import, nightly figures                                                                                         | Import (Phase 3), item 2      | 32 to 48    | 4 to 6       |
| 12  | Short-term rental operations: calendar, check-in and out, tasks                                                                                        | Item 11                       | 80 or more  | 10 or more   |
| 8   | Post-handover for developers: warranties, owners' association                                                                                          | Building systems              | 40 to 56    | 5 to 7       |
| 9   | Online rent collection and Ejar                                                                                                                        | An approved integration route | Unknown     | Unknown      |
| 13  | Several cities: a city per property, white land fee rates and zones per city, map and demo over Riyadh, Jeddah and Dammam (asked for 18 December 2026) | Register, fee settings, map   | 24 to 40    | 3 to 5       |

## Suggested order (to be confirmed with the pilot's results)

1. **Item 4 first**: small, already half built, and it helps sell to management companies.
2. **Item 2 next**: expenses unlock net income, which items 6, 7, 10 and 11 all need.
3. **Then by who signed**: if the pilot client is a management company, items 3 and 5; if it is an owner or investor, items 10 and 6; if it is the short-term operator, item 11.
4. **Large items later**: maintenance (1), short-term operations (12) and developers (8) are each close to a new module. Each needs its own scoping session.
5. **Item 9 waits** for an approved integration route, as the brief says.

## Questions to answer before each item

**Item 4, owner portal**

- Does the company invite owners itself, or do we create owner accounts?
- Should the owner see the company's name and logo?

**Item 2, expenses**

- Which expense types: maintenance, utilities, management fees, insurance, others?
- Is there one record per expense, or monthly totals per asset?
- Net yield on market value or on purchase price?

**Item 5, compliance**

- Which licences and certificates, and which authorities issue them?
- How many days before expiry should the alert come?

**Item 3, case files**

- Which steps does a case go through, and who closes it?
- Which contact types are recorded: call, visit, letter, notice?

**Item 1, maintenance**

- Who raises a request: tenant, agent, owner?
- Are contractors recorded with prices and service times?
- Is approval needed above a cost limit?

**Item 10, figures and trends**

- Which figures are snapshotted monthly?
- Who sets targets, and for what?

**Item 11, short-term oversight**

- The 15 operating questions in docs/client/short-term/questions.md.
- Which platform statement formats arrive?

**Item 12, short-term operations**

- Does the operator already pay for a channel manager?
- Which platforms grant access?

**Item 13, several cities**

- Which cities, and who keeps the list? **Answered 18 December 2026: all Saudi cities, preloaded.**
- The white land fee zones and rates for Jeddah and Dammam, and their effective dates (from the official decisions, not guessed). **Answered 18 December 2026: a plot in a city with no rates entered shows "no rates yet", is left out of fee totals, and is listed separately on the fees page.**
- Does the vacant property fee and the classification rules differ by city? **Answered 18 December 2026: the vacant property fee rate is per city, with the same "no rates yet" rule; classification rules stay one set for the company.**
- Do existing properties all become Riyadh, or does someone confirm each one? **Answered 18 December 2026: all set to Riyadh in one step, recorded in the change history; correctable afterwards.**
- Map size: about 20 MB per city at full detail, plus a light map of the whole Kingdom for the overview. **Answered 18 December 2026: a light map of the whole Kingdom plus street detail for chosen cities, starting with Riyadh, Jeddah and Dammam.**

**Item 8, developers**

- The warranty types per unit and per system.
- How service charges are set and collected.

## Rules that still apply

- Settings tables for every rate, threshold and rule; nothing hard-coded.
- Data stays in Saudi Arabia; no outside services or BI tools without your approval.
- Every new page, action and route gets role and organization checks with Playwright tests, as in Phases 1 to 9.
