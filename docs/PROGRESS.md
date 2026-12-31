# Progress

## Build phases

| Phase | What gets built                                                                                                 | Done when                                                                                                                        | Status                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1     | Project setup, database design, login and roles, deployment (target changed to local Mac, see session log)      | A test user for each role logs in and sees only what the role allows                                                             | Done (checked on the Mac, 15 Dec 2026)                                    |
| 2     | Register: owner, asset, unit hierarchy; fields by type; attachments                                             | A plot, a warehouse and a building with its units are created and displayed                                                      | Done (checked on the Mac, 15 Dec 2026)                                    |
| 3     | Excel import with a column-mapping step and an error report                                                     | A real owner spreadsheet loads, and rejected rows show with their reasons                                                        | Done on invented data (Mac, 16 Dec 2026)                                  |
| 4     | Leases, payment schedule, arrears ageing, expiry alerts                                                         | Each lease's arrears match a manual calculation on test data                                                                     | Done (checked on the Mac, 15 Dec 2026)                                    |
| 5     | Review: queue, approve, correct, return with reason, audit log                                                  | No record enters totals before approval, and every change is logged                                                              | Done (checked on the Mac, 15 Dec 2026)                                    |
| 6     | Web upload intake from phone (offline-capable), plus the optional AI reading adapter behind the consent setting | 20 real deeds and leases go through intake to the review queue; with AI on, the share of correct fields is measured and recorded | Done on invented data: 96.7% of AI-read values correct (Mac, 17 Dec 2026) |
| 7     | Fee estimates and the classification rules table                                                                | Fees match the reference calculator for the same inputs, and every approved asset has a status                                   | Done on hand calculation (16 Dec 2026)                                    |
| 8     | Owner dashboard and agent scorecards                                                                            | The owner page opens in under 3 seconds and fits one desktop screen                                                              | Done (checked on the Mac, 16 Dec 2026)                                    |
| 9     | Export (PDF and Excel), backups, restore test                                                                   | The exported file matches the screen, and a restore from backup works                                                            | Done (checked on the Mac, 16 Dec 2026)                                    |
| 10    | Load pilot data, fixes, onboarding session with the client                                                      | A client reviewer completes a full cycle from intake to dashboard without help                                                   | Not started                                                               |

The pilot can start after Phase 4.

### Phase 1 exit criteria (as amended)

| Check                                                                                                                                                     | Status                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Each role signs in and sees only its pages and assets (Playwright `roles-ui.spec.ts`)                                                                     | Passing                                |
| Route handlers called with the wrong role and another organization's IDs answer 403 (`api-isolation.spec.ts`)                                             | Passing                                |
| Server actions called directly with the wrong role and another organization's IDs are refused, change nothing, and are audited (`server-actions.spec.ts`) | Passing                                |
| Sign-in rate limit, admin reset with forced change, sign-in/sign-out/reset in the audit log (`auth.spec.ts`)                                              | Passing                                |
| Data-layer isolation and audit (Vitest `scoped-db.test.ts`)                                                                                               | Passing                                |
| `./scripts/up.sh` starts the stack; https://localhost works                                                                                               | Passing on your Mac (15 December 2026) |
| Nightly backup to a host folder, restore test with `scripts/restore.sh`                                                                                   | Passing on your Mac (15 December 2026) |
| GitHub Actions: lint, format, typecheck, Vitest, Playwright                                                                                               | Passing (green on GitHub)              |

### Phase 2 exit criteria

| Check                                                                                                                 | Status                  |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Done when: a plot, a warehouse and a building with its units are created and shown in one tree (`register.spec.ts`)   | Passing                 |
| FR-02: choosing land shows deed and urban boundary fields and hides unit fields (`register.spec.ts`)                  | Passing                 |
| FR-03: deed and photos attached and shown on the asset page, with uploader, time and checksum (`attachments.spec.ts`) | Passing                 |
| FR-03: location shown on a map served from our own server (`map.spec.ts`)                                             | Passing                 |
| New actions and routes refuse the wrong role and another organization's IDs (`register`, `attachments`, `map` specs)  | Passing                 |
| Backups include uploaded files; restore test checks every attachment has its file                                     | Passing on your Mac     |
| You add an asset with photos on the Mac and see it on the map                                                         | Done (15 December 2026) |

### Phase 5 exit criteria

| Check                                                                                                                      | Status             |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Done when: an asset leaves the arrears totals on any change and returns only after approval (`review.test.ts`)             | Passing            |
| Done when: every review step is in the audit log with who did it (`review.test.ts`, `review.spec.ts`)                      | Passing            |
| Send, return with a reason, correct, approve on screen; approval refused if the asset changed meanwhile (`review.spec.ts`) | Passing            |
| A portfolio manager cannot approve their own changes (`review.test.ts`, `review.spec.ts`)                                  | Passing            |
| Change history per asset, newest first, tenant names hidden (`review.test.ts`, `review.spec.ts`)                           | Passing            |
| New pages and actions refuse the wrong role and another organization's IDs (`review.spec.ts`)                              | Passing            |
| You run the review flow on the Mac                                                                                         | Done (15 Dec 2026) |
| You open an asset's change history on the Mac                                                                              | Done (15 Dec 2026) |

### Phase 3 exit criteria

| Check                                                                                                                                                     | Status                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Done when (sample file): every row of `sample-register-ar.xlsx` gives the result listed in its README (`import.test.ts`)                                  | Passing                                              |
| Done when (sample file, in the app): upload, mapping, preview, rejected rows with reasons, Excel download, confirm (`import.spec.ts`)                     | Passing                                              |
| Agent imports are assigned to that agent; unknown words can be translated and are remembered (`import.spec.ts`)                                           | Passing                                              |
| Duplicates go to the portfolio manager, who applies or dismisses each one (`import.spec.ts`)                                                              | Passing                                              |
| New pages, actions and routes refuse the wrong role, another organization and another agent's import (`import.spec.ts`)                                   | Passing                                              |
| Done when (invented file, decided 16 Dec 2026): every row of `invented-owner-file-ar.xlsx` gives the result in its notes (`import-invented.test.ts`)      | Passing                                              |
| Invented file in the app: the register sheet is chosen over the summary sheet, the user can switch sheets, another organization cannot (`import.spec.ts`) | Passing                                              |
| Real owner spreadsheet                                                                                                                                    | Moved to the pilot (Phase 10)                        |
| You run an import on the Mac                                                                                                                              | Done (15 Dec 2026); invented file done (16 Dec 2026) |

## Session log

### Session 1 (12 December 2026)

**Done**

- Brief saved, CLAUDE.md and this file created.
- Phase 1 built with your eight amendments, plus the change of target to the Mac:
  - Next.js 16, TypeScript strict, Tailwind with logical properties, Arabic RTL default with English, IBM Plex Sans Arabic served locally.
  - Full Prisma schema for the data model with Organization > Owner > Asset, plus auth tables and audit log.
  - Tenant isolation in one Prisma extension (organization, owner, agent and reviewer scope, foreign key checks, audit of every change).
  - Better Auth: email and password, database sessions, sign-up disabled, rate-limited sign-in (5 per minute per address), admin reset with a temporary password that must be changed, sign-in, sign-out, failed sign-in and reset written to the audit log.
  - Seed with two organizations, one owner each, six role users each, three demo assets each.
  - Docker Compose (db, migrate, app, Caddy with internal CA, backup), demo profile with a seed-only database behind a Cloudflare quick tunnel.
  - Nightly backups to `./backups`, 14-day retention, checksums, `scripts/restore.sh` (scratch restore test, and full live restore).
  - docs/LOCAL.md, docs/DEPLOY.md (Oracle, including home region and iptables), scripts/vm/.
  - GitHub Actions CI.
- Tests: Vitest 31 passing, Playwright 30 passing.
- Next.js telemetry turned off everywhere (it is on by default).
- Commit history re-authored to Abdulrahman Alsharif with the GitHub no-reply address (force-pushed with your approval).

**Next**

1. You run `./scripts/up.sh` on the Mac, sign in as a few roles, and run one restore test (docs/LOCAL.md). If both work, Phase 1 is done.
2. Check that the first GitHub Actions run is green.
3. Then Phase 2: the register (owner, asset, unit tree; fields by type; attachments).

**Open questions**

- Are the white land priority categories numbered 1 to 5 (10%, 7.5%, 5%, 2.5%, 0%)? The seed uses that numbering as a placeholder.
- ~~Should the owner and portfolio manager also manage users?~~ Decided 15 December 2026: only the system admin (see session 2).
- ~~Technical condition scale?~~ Decided 15 December 2026: good, fair, poor (see session 2).
- ~~Owner type and agent relationship lists?~~ Decided 15 December 2026 (see session 2).
- Oracle home region: confirm it is `me-riyadh-1` before creating any resources (only matters when we move to Oracle).

### Session 2 (13 December 2026)

**Done**

- GitHub Actions confirmed green.
- Phase 2 built at your request while the Phase 1 check on the Mac is still pending:
  - Register: add owners, add and edit assets, add and edit units; the tree shows owner > asset > unit for each role's scope. The asset form shows only the fields for the chosen type, and the type is fixed after creation. Validation on the server; money kept exact; the land priority category must exist in the fee settings.
  - Attachments: deed, photo or other file per asset. Type checked from the file content (PDF, JPEG, PNG, WebP, HEIC), 15 MB limit, SHA-256 checksum, uploader and time recorded. Files sit in `./storage` on the Mac, outside the Docker volume, and are only reachable through a permission-checked link.
  - Backups now include an archive of the uploaded files; the restore test checks every attachment has its file, and a full restore puts the files back.
  - Self-hosted map (your choice C): a Riyadh map file from OpenStreetMap, fonts and icons, downloaded once with `scripts/fetch-map.sh` and served by our own server. Verified in a browser: Arabic street names render correctly and the browser contacts no outside service.
  - `scripts/create-admin.ts`: creates the organization and first admin on a fresh server, with a one-time password.
  - Two bugs found by the new tests and fixed: the scoped client's upsert did not stamp the organization on the create half, and select boxes lost their values after a refused submit.
- Tests: Vitest 48 passing, Playwright 54 passing.

**Next**

1. On the Mac: `./scripts/up.sh`, then `./scripts/fetch-map.sh` and `docker compose restart app`. Sign in as the portfolio manager, add a plot with coordinates and a photo, a warehouse and a building with units, and check the tree and the map. Run one restore test. This closes Phases 1 and 2.
2. Then Phase 3: Excel import with column mapping and an error report. Before it starts I need the tools the client uses today to track assets (open question in the brief).

**Decided**

- Any edit to an asset (fields or units) returns it to draft until approved again. Uploading a file does not change its status. (Confirmed by you, 13 December 2026; covered by `register.spec.ts` and `attachments.spec.ts`.)
- Agents may create assets (confirmed by you, 14 December 2026). An asset an agent creates is assigned to that agent and starts as draft; only the portfolio manager adds owners and assigns agents and reviewers. Enforced in the create action and again in the scoped data layer; covered by `register.spec.ts` and `scoped-db.test.ts`.
- No deletion of owners, assets, units or attachments (confirmed by you, 14 December 2026). The scoped data layer refuses deletes on these records; covered by `scoped-db.test.ts`.
- The map covers greater Riyadh for now (confirmed by you, 15 December 2026). Other regions can be added later by widening `MAP_BBOX` in `scripts/fetch-map.sh` and running it again.
- A new organization starts with no fee parameters; the land priority category stays empty until fee settings are built in Phase 7 (confirmed by you, 15 December 2026). Land plots can be registered without it. The real zones and rates are needed before Phase 7.
- Only the system admin manages user accounts (confirmed by you, 15 December 2026). Already enforced by the `users:manage` permission; covered by `permissions.test.ts` and `server-actions.spec.ts`.
- Technical condition is a fixed scale: good, fair, poor (confirmed by you, 15 December 2026). A dropdown on the asset form; the server refuses any other value. The migration converts existing text that clearly matches (English or Arabic) and empties the rest. While doing this, the asset API route was found not to return an edited asset to draft; fixed and tested.
- Owner type is a fixed list: individual, company, government entity. Agent relationship is a fixed list: employee, broker, contractor (confirmed by you, 15 December 2026). The owner form uses a dropdown and the server refuses other values. Agents have no form yet; the list is in the database and the validation is ready for when one is added. The migration converts existing text that clearly matches and empties the rest.
- For Phase 3: the client tracks assets today in a mix of Excel, another system and paper (you, 15 December 2026). Details of the other system still needed.

**Open questions**

- Uploaded files are stored on the Mac now. The Object Storage driver for Oracle is not built yet; it is one new driver behind the same storage layer.
- Earlier questions still open: priority category numbering (needed before Phase 7), Oracle home region.

### Session 3 (15 December 2026)

**Done**

- Answered the open questions from session 2 (recorded under session 2, Decided): agents may create assets; no deletion; map covers Riyadh for now; priority categories stay empty until Phase 7; only the system admin manages users; fixed lists for technical condition, owner type and agent relationship (built and tested).
- First run on your Mac. Fixed along the way:
  - `scripts/up.sh` failed on macOS bash 3.2 (empty list treated as unset). Fixed; CI now runs the Mac scripts on bash 3.2.
  - Docker Desktop was not installed; setup steps added to docs/LOCAL.md.
  - `scripts/fetch-map.sh` now shows progress while it downloads fonts.
- On the Mac: stack up, https://localhost trusted, signed in, map downloaded, a plot with a pin on the map and a photo, a warehouse and a building with units in the tree, restore test passed (all tables match, attachment file present).
- **Phases 1 and 2 are done.**

**Decided**

- Phase 3 plan presented (upload, column mapping, preview with report, confirm, rejected rows downloadable, tests from the sample file).
- Both the portfolio manager and agents may run an import, and an agent's import may create new owners (confirmed by you, 15 December 2026). Following the earlier rule, assets from an agent's import are assigned to that agent.
- Duplicates (confirmed by you, 15 December 2026): the import checks every row. A row whose asset code already exists changes nothing by itself; it goes to a "duplicates to review" list for the portfolio manager, also when an agent ran the import. The list shows the existing asset beside the file's row with differences highlighted. Per row the portfolio manager either applies the file's values (the asset returns to draft, the change is logged) or dismisses the row.
- The same code twice in one file (confirmed by you, 15 December 2026): the first row is imported, later rows with that code go to the duplicates list as if the asset already existed.

**Phase 3 built (same session)**

- New menu entry "Import" for the portfolio manager and agents. Steps: upload an .xlsx or .csv file (up to 10 MB, first sheet, up to 5000 rows); the app finds the header row under any title rows and suggests a field for each column; you correct the mapping and translate words it does not know (for example "قطعة أرض" to land); the preview shows counts, new owners, the assets to be saved, rejected rows with reasons, rows with duplicate codes and every converted Hijri date; rejected rows download as Excel with a reason column; confirm saves.
- Every row goes through the same checks as the register forms. Arabic digits, thousands separators, Excel date cells and Hijri dates are cleaned first.
- Confirm creates unknown owners, saves assets as drafts tagged with their import, assigns an agent's import to that agent, sends duplicate codes to the portfolio manager and remembers the mapping for next time. If saving stops part way, confirming again finishes the rest without copies.
- The portfolio manager's "Duplicate codes to review" page shows the register next to the file with differences shaded, and applies or dismisses each one.
- Fixed in passing: a code whose first row was rejected no longer sends a later valid row to the duplicates list.
- Tests: Vitest 74 passed; Playwright 65 passed; lint, format and types clean.

**Proposed in the build, now all decided by you**

1. One "value" column fills the land's estimated value or the building's market value. **Decided by you (15 December 2026):** warehouses have no value field, so a value on a warehouse row is left out, the rest of the row is imported, and the preview and report list it under "Notes on accepted rows".
2. **Decided by you (15 December 2026):** a cell filled in a column that does not belong to the asset type (for example "inside urban boundary" on a warehouse) is left out, the rest of the row is imported, and it is listed under "Notes on accepted rows". Unit columns on a land row still reject the row, because land has no units.
3. **Decided by you (15 December 2026):** applying a duplicate: file values replace register values, blank file cells change nothing, units are matched by code and added when new, no unit is removed. The owner and the asset type are never changed by Apply; the screen shows the owner difference only for information.
4. **Decided by you (15 December 2026):** a totals row at the foot of an owner file (a row with no asset code whose label is "الإجمالي", "المجموع", "Total" or similar) is skipped quietly: not imported and not listed as rejected.

**Next**

- On the Mac (15 December 2026): code updated through Terminal, sample file uploaded, preview showed 5 assets, confirm saved 5 assets, and the duplicate appeared on the review page.
- A real owner spreadsheet, with personal data removed or replaced, to finish Phase 3.
- Phase 4 (leases, payment schedule, arrears ageing, expiry alerts) starts now, before Phase 3's real-spreadsheet check, at your request (15 December 2026). This is an agreed exception to the rule that a phase starts only when the previous one is done; Phase 3 stays open until a real owner spreadsheet loads.

**Earlier in this session**

- Made-up test spreadsheet for Phase 3 added: `tests/fixtures/import/sample-register-ar.xlsx`, with a row-by-row list of expected results in `tests/fixtures/import/README.md`. It is a guess at the layout; a real owner spreadsheet is still needed to finish Phase 3.
- Import creates owners it does not know yet (confirmed by you, 15 December 2026). Today only the portfolio manager may add owners, so who may run an import will be part of the Phase 3 plan.
- Import converts Hijri dates to Gregorian automatically (confirmed by you, 15 December 2026), using the Umm al-Qura calendar, Saudi Arabia's official one. The import report shows each converted date so it can be checked. Storage stays Gregorian.

**Phase 4 decisions**

- Payment schedule (confirmed by you, 15 December 2026): the annual rent is split into equal payments per period (12 monthly, 4 quarterly, 2 half-yearly, 1 annual), each due on the first day of its period, counted from the lease start date.
- Short last period (confirmed by you, 15 December 2026): when the term does not divide evenly into periods, the last payment is smaller, in proportion to the time it covers. Payments are rounded to the halala and any leftover halalas go on the last payment, so the payments add up exactly to the rent for the whole term.
- How time is counted (my working assumption, stated so you can correct it): the end date is the lease's last day; whole months count as months, and any extra days as a share of that month's days. So two months left in a quarter pays exactly two thirds of a quarterly payment.
- Uncollected units list, FR-10 (confirmed by you, 15 December 2026): leased units with no recorded collection, ranked by rent overdue so far (largest first), then by annual rent.
- Occupancy from leases (confirmed by you, 15 December 2026): a unit with a running lease shows as occupied; when the lease ends and no new one follows, it shows as vacant from the day after the end date. Units that never had a lease keep the values entered by hand. Worked out from the leases each time it is read, so it never goes stale and needs no nightly job.
- One lease per unit at a time (confirmed by you, 15 December 2026): leases on the same unit may not overlap; a renewal is a new lease starting after the old one ends. This holds unless you state otherwise later (for example a shared unit).
- Editing a lease (confirmed by you, 15 December 2026): before any collection is recorded the lease can be edited freely and its schedule is rebuilt. After a collection, the rent, start date and frequency are locked; the tenant name and Ejar number can still be corrected, and the end date can be brought forward when a tenant leaves early (payments after the new end date are dropped and the last one is shortened). Other changes mean ending the lease and creating a new one.
- Review status (confirmed by you, 15 December 2026): creating a lease or changing its terms (including ending it early) returns the asset to draft, like any register change. Recording a collection keeps the asset's status; every collection is in the audit log with who recorded it and when.
- Working assumptions for collections and ageing (stated so you can correct them): a payment can be collected in parts that add up, never more than the amount due; the collection date is the date of the latest part. A payment is overdue from the day after its due date. Ageing counts days overdue as of today in Riyadh: 1 to 90 days, 91 to 365 days, over 365 days.

**Phase 4 built so far (same session)**

- Step 1, calculations: payment schedule, arrears ageing, occupancy from leases, expiry alerts and overlap checks, as plain functions in `src/lib/leases/` with tests whose expected figures are worked out by hand in the test file (`tests/unit/leases.test.ts`).
- Step 2, screens and rules:
  - Each unit now has its own page (click the unit code on the asset page): occupancy worked out from its leases, and its leases with arrears and an expiry flag.
  - Lease page: the lease, its payment schedule, what is still owed on each payment and how many days late, the arrears in the three age bands, and a form on each open payment to record a collection in full or in part.
  - Lease form for new and changed leases. After a collection the rent, start date and frequency are shown locked; the end date can only move earlier.
  - Who may change leases and record collections: the portfolio manager on all assets, agents on their own. Finance, owners and reviewers can read them within their scope, nothing more. Enforced on the server; a lease or payment ID outside the user's scope is refused and logged.
  - Leases are never deleted.
  - Collections cannot be dated after today (a collection in the future cannot have happened).
- Found while building and fixed: the audit log was storing owner and agent phone numbers in full, against the rule that phone numbers never go into logs. Tenant names, owner phones and agent phones are now masked in the audit log; the entry still shows whether the value changed.
- Tests: Vitest 107 passed; Playwright 70 passed, including the hand-calculated arrears on a test lease shown on screen.

- Step 3, lists: a new menu entry "Leases" opens one page with the expiry alerts, the arrears report (per lease, three age bands, totals that add up) and the leased units with no recorded collection (ranked by overdue rent, then annual rent). Worked out on every visit, so the alerts are always current with no nightly job.
  - Agents see all three lists for their own assets (decided by you, 15 December 2026). The portfolio manager and Finance see the whole organization, owners their own assets. Reviewers and the admin are refused.
  - The arrears report and the uncollected list count approved assets only (brief, rule 6).
  - Working assumption, stated so you can correct it: expiry alerts include assets not yet approved, with their review status shown, because an alert is a prompt to act rather than a figure in the owner's totals.
- Tests: Vitest 113 passed; Playwright 73 passed. The Phase 4 "done when" (each lease's arrears match a manual calculation on test data) is covered by `tests/unit/leases.test.ts`, `tests/integration/leases-lists.test.ts`, `tests/integration/leases-service.test.ts` and `tests/e2e/leases.spec.ts`.

**Client segments (raised by you, 15 December 2026; decided)**

You sent four client segments (property management companies, individual owners, investors and funds, developers) and asked that they become part of the build. Checked against the brief: about half fits the current phases (collection and arrears, early warning of payment default, alerts, owner view, several owners per management company, occupancy, agent scorecards). The rest is outside the first version or not in the brief: maintenance, expenses and net operating income, outside benchmarks, improvement scenarios, warranties and owners' associations, compliance beyond the fees, legal follow-up. Decided by you (15 December 2026): recorded as product direction with an after-pilot backlog in [docs/DIRECTION.md](DIRECTION.md). The pilot scope and the phases do not change.

**Next**

- Updating on the Mac is now one command, `./scripts/update.sh` (see docs/LOCAL.md, "Updating the code"). It downloads the branch, takes a backup, replaces the code while keeping `.env`, `storage`, `mapdata` and `backups`, and rebuilds. First used on the Mac on 15 December 2026: all four steps done.
- Found on the Mac and fixed: the backup container attached `backup.sh` as a single file, so after the code was replaced it pointed at a deleted copy and backups failed. It now attaches the whole `scripts` and `docker` folders, and the pre-update backup runs in a fresh container.
- Found on the Mac and fixed: unit tags in the assets list were plain text, so there was no way into a unit from the list. They now open the unit page and show occupancy from leases, as the asset page does.
- **Phase 4 checked on the Mac (15 December 2026) and done.** A 2020 lease of 40,000 paid quarterly showed four payments of 10,000; after collections of 10,000 and 2,000 + 500, the ageing showed 27,500 over a year, matching the hand calculation. The Leases page showed both expiry alerts, and the arrears report was empty because adding the lease returned A-BLD-001 to draft (approved assets only).

**Next**

- Phase 3 stays open until a real owner spreadsheet, with personal data removed, loads.
- Phase 5 (review: queue, approve, correct, return with reason, audit log) starts now, before Phase 3's real-spreadsheet check, at your request (15 December 2026). The same agreed exception as for Phase 4; Phase 3 stays open until a real owner spreadsheet loads.

**Phase 5 decisions**

- Review covers the whole asset as one record: its fields, type details, units, leases and attachments.
- Send for review (confirmed by you, 15 December 2026): a saved change stays a draft until the agent (or the portfolio manager) presses "send for review". Only then does the asset join the review queue.
- Approving your own changes (confirmed by you, 15 December 2026): when the portfolio manager has entered or changed an asset since its last approval, someone else must approve it: the assigned reviewer or another portfolio manager. A reviewer may correct and then approve (brief, census flow step 4).
- Imports (confirmed by you, 15 December 2026): confirming an import sends its assets straight to the review queue. Each asset is still approved one by one.
- Working assumptions, stated so you can correct them:
  - Editing an asset that waits for review takes it back to draft; the agent sends it again. A correction by the reviewer or a portfolio manager during review keeps it in the queue.
  - Reviewers correct asset fields, type details and units. For leases they return the asset with a reason, so the lease rules stay with those who record collections.
  - Applying a duplicate from an import sends that asset straight to the queue, like the import itself.
  - Returning an asset needs a written reason, shown to the agent.

**Phase 5 build**

- Step 1, rules: assets record who sent them for review, who returned them and why. Any change by an agent or manager takes an asset back to draft; a correction by a reviewer or manager during review keeps it pending. Approval is refused if the asset changed after the reviewer opened it. Imports and applied duplicates go straight to the queue. The last approval date is kept so the review screen can list changes since then. Code: `src/lib/review/`.
- Step 2, screens: the Review page lists assets waiting for review, oldest first. Each asset has a review screen with every change since its last approval (field, before, after, who, when) and the approve and return buttons. The asset page has "send for review" and shows the return reason. Reviewers see edit links only while an asset waits for review. Checked on the Mac (15 December 2026).
- Step 3, history: every asset has a "change history" page, open to anyone who can read the asset. It lists data changes, review steps, units, leases, collections and attachments, newest first, at most 500 entries. Tenant names and phone numbers are masked in the audit log itself, so they never appear.
- Tests: Vitest 127 passed; Playwright 80 passed.

**Next**

- **Phase 5 checked on the Mac (15 December 2026) and done.** The review flow ran end to end (send, return with a reason, correct, approve), and the change history showed the review steps with tenant names hidden.
- Phase 3 stays open until a real owner spreadsheet loads.
- Phase 6 (phone intake, then the optional AI reading adapter) starts now, before Phase 3's real-spreadsheet check, at your request (15 December 2026). The same agreed exception as for Phases 4 and 5; Phase 3 stays open until a real owner spreadsheet loads.

**Phase 6 decisions**

- Phone entries go into the asset (decided by you, 15 December 2026): an entry from the phone writes its values into the asset at once, attaches its files to the asset, and sends the asset to the review queue built in Phase 5. Each entry is also kept as a "submission" record (source, who sent it, the values entered, AI suggestions if any), so a WhatsApp adapter can be added later without changing the review flow. One queue and one review screen.
- New assets from the phone (decided by you, 15 December 2026): besides filling in their assigned assets, an agent can add a new asset from the phone. It is assigned to that agent and goes to the review queue like any other entry.
- Working assumptions, stated so you can correct them:
  - A new asset sent from the phone whose code already exists in the organization is refused when it arrives; the phone keeps it in its outbox with the reason, for the agent to fix and resend.
  - A submission follows its asset's review: approved or returned with the same reason.
  - For an existing asset, a blank field on the phone means "leave as is", so an entry made offline never wipes data someone else entered meanwhile. Clearing a value is done on the desktop register.

- AI reading package (decided by you, 15 December 2026): Anthropic's official package (`@anthropic-ai/sdk`) is added for the optional AI reading adapter.
- Low-confidence threshold (decided by you, 15 December 2026): 80%. A field read below it is highlighted for the reviewer and read again by the fallback model. Stored in a settings table, not in code.
- Lease images (decided by you, 15 December 2026): with AI reading on, deeds and leases are both read. Deed values are shown to the reviewer next to the asset fields they can correct. Lease values (tenant, dates, rent, frequency, Ejar number) are shown as suggestions on the unit's lease form for the agent or manager to accept. Reviewers still do not edit leases (Phase 5 rule kept).
- Measuring AI accuracy (decided by you, 16 December 2026): the reviewer marks each AI-read value as correct or wrong by hand. The share of correct fields is counted from those marks.
- Marks before approval (decided by you, 16 December 2026): when a deed has AI-read values, the reviewer must mark every one before the asset can be approved. Returning an asset needs no marks.
- Lease marks (decided by you, 16 December 2026): lease readings from the entry are also shown on the review screen, and the reviewer marks them there with the deed values; approval waits for all of them. The reviewer still does not edit the lease itself.

**Phase 6 build**

- Step 1, intake on the server (15 December 2026): `POST /api/intake` takes one entry (values, files, the phone's request id) and writes it as described above. Code: `src/lib/intake/service.ts`. Tests: `tests/integration/intake.test.ts`, `tests/e2e/intake-api.spec.ts`. Vitest 135 passed; Playwright 83 passed.
- Step 2, the phone form (15 December 2026): a new menu entry "Field entry" (agents and the portfolio manager) opens `/intake`, laid out for a phone. The agent picks an assigned asset (each field shows its current value; blank keeps it) or adds a new one, takes deed, lease and site photos, and can fill the location from the phone. Every entry goes into an outbox on the phone (IndexedDB) and is sent right away, when the network returns, and every 30 seconds while the page is open. Entries the server refuses come back marked "needs fixing" with the reasons and can be corrected and sent again. A service worker (`public/sw.js`) keeps only the `/intake` page and the app's own script and font files, so the form opens with no network; no other page or data is stored by it. Large photos are reduced to 2,400 pixels on the longest side before they wait in the outbox. Signing out forgets the saved asset list and page; unsent entries stay until the same user signs in again. Tests: `tests/e2e/intake.spec.ts` (network cut, offline reload, automatic send, fix and resend, scope, roles). Vitest 135 passed; Playwright 87 passed. Checked on the Mac (15 December 2026): an entry made offline was sent after reconnecting.
- Step 3, the AI reading adapter (15 December 2026), in three parts:
  - Settings and consent: the 80% threshold lives in a new `Setting` table (seeded, and added for existing organizations by the migration). The administrator can change it on the settings page. With no threshold set, AI reading does not run. The portfolio manager has a new "Owners" page (link on the register) listing each owner's consent; "Change" records consent with the date the owner gave it, or withdraws it. Who recorded it is taken from the signed-in user, and every change is in the audit log.
  - Reading: after an intake entry is saved and the phone has its answer, the deeds and leases in it are read in the background, but only when an API key is set, the threshold is set and the owner has consented. HEIC photos cannot be read by the API and are skipped (PDF, JPEG, PNG and WebP are read). The main model reads each file; if the call fails, or any field it read is below the threshold, the fallback model reads the file again and its values replace the low ones when it is more confident. Every call is logged (asset, file, model, time, tokens, success). The prompt is fixed text, so nothing personal is sent except the document itself. Suggestions are stored on the submission; in the audit log they are hidden, because a lease reading holds the tenant's name. Code: `src/lib/ai-reading/`. The reading is best effort: if the server stops in the middle, the entry is still saved and is keyed by hand.
  - On screen: deed values appear on the review screen beside the asset's current values, and on the edit page with a "use this value" button per field. Lease values appear on the new and edit lease forms for the agent or manager. Fields below the threshold are shaded. Nothing is saved until the person saves the form.
  - Tests: `tests/unit/claude-reader.test.ts` (request shape, refusal, confidence kept between 0 and 1, with a fake client), `tests/integration/ai-reading.test.ts` (no consent, no key or no threshold means no call; photos and HEIC not read; fallback; failed call logged; tenant name not in the audit log; other organization), `tests/e2e/ai-settings.spec.ts` and `tests/e2e/ai-suggestions.spec.ts` (roles and other organizations, also by calling the actions directly). Tests never call the real API. Vitest 147 passed; Playwright 96 passed.
  - Checked on the Mac (16 December 2026): the owners page and the consent change work.
  - Not yet checked against a real document: that needs an API key and a consented owner on the Mac (step 4).

- Step 4, measuring (16 December 2026): on the review screen, the approve form now lists every value AI read from the entries waiting for review, deeds and leases, each with "correct" and "wrong". Approval is refused until every value is marked; the marks already given stay on screen. Returning needs no marks. Marks are kept in a new `AiFieldMark` table with the confidence and whether it was below the threshold, but not the value itself, so a tenant's name is not stored a second time. The portfolio manager has a new "AI reading accuracy" page (link on the Owners page): the share of correct values per entry and in total, for deeds and leases, by field, and above or below the threshold (this shows whether 80% is the right line), plus the number of files read, calls, failed calls and tokens. Tests: `tests/integration/ai-reading.test.ts` (approval blocked without marks, return needs none, marks saved and counted, other organization), `tests/e2e/ai-suggestions.spec.ts` (marking on screen, report, roles). Vitest 150 passed; Playwright 98 passed.
  - Checked on the Mac (16 December 2026): the accuracy page opens from the Owners page and shows that no values are marked yet.

- Interface refresh (16 December 2026, your request, between phases): the top bar became a side menu grouped into Portfolio, Census, Analysis and Administration, with icons and the current page marked; on a phone it folds behind a menu button. Owners and AI reading accuracy are now in the menu. Every page shares one restrained look: a page header with title, one line of explanation and actions; white panels with thin borders; tables with a light header row and aligned numbers; review status as coloured pills; one primary button style and one secondary. No gradients, heavy shadows or decorative effects; icons are drawn inline, so nothing is loaded from outside. The phone menu button stays disabled until the page can respond. Agents still land on the phone form after signing in. Vitest 150 passed; Playwright 99 passed.
  - Checked on the Mac (16 December 2026): the new look works.

**Phase 6 plan**

1. Intake on the server: one "submission" per entry, written into the asset and sent to the review queue. A retry from the phone never creates a second entry. Tests.
2. The phone form: pick an assigned asset or add a new one, fields by type, photos from the camera. Works with a weak or no network: entries wait on the phone and send themselves when the network returns. Tests with the network cut.
3. The AI reading adapter, off by default: a per-owner consent setting with date and who recorded it; when on, deed and lease images are read and suggestions with confidence scores appear on the review screen, low-confidence fields highlighted; every call is logged. Tests use a stand-in reader, never real documents. (Built.)
4. Measuring: for AI-read entries, the share of correct fields from the reviewer's marks, per entry and as a total. (Built.) Then the "done when" on the Mac: 20 real deeds and leases through intake to the review queue.

**Next (end of step 4)**

- To try AI reading on the Mac you need an Anthropic API key in `.env` (`ANTHROPIC_API_KEY`) and an owner whose written consent you have recorded. Without a key nothing is sent anywhere.
- The "done when" on the Mac: 20 real deeds and leases sent through the phone form, read with AI on, marked by a reviewer, and the share of correct values recorded here from the accuracy page.

**Open questions**

- What is the client's other asset system, and can it export to Excel or CSV? (You do not know yet.)
- Priority zone numbering and rates (needed before Phase 7).
- Oracle home region (needed before the move to Oracle).

## Phase 7: Fee estimates and classification rules (started 16 December 2026)

Started while Phases 3 and 6 wait for real material (your go-ahead, 16 December 2026).

- Step 1, fee settings (16 December 2026): the Settings page shows the fee parameters in force today (white land rate per priority category, land area threshold, vacant property fee rate, legal vacancy months), a form to add a value from a date, and the full history marked in force, upcoming or replaced. A new value never overwrites an earlier one; saving a value for a date that already has one corrects it, and the audit log records the change. The vacant fee rate is always marked as an estimate. Priority category numbers are typed in with their rates, so no zone numbering is built into the code. Only the system administrator can change them (the Phase 1 permission for settings). Tests: `tests/unit/fee-parameters.test.ts`, `tests/integration/fee-parameters.test.ts`, `tests/e2e/fee-settings.spec.ts`. Vitest 158 passed; Playwright 101 passed.
  - Checked on the Mac (16 December 2026): the fee settings page works and a future rate shows as upcoming. Docker Desktop stopped once (its VM was killed); restarting Docker and running `./scripts/up.sh` brought everything back.

- Step 2, white land fee (16 December 2026). Rules decided by you, one question at a time, with the Ministry of Municipalities and Housing white land calculator as the reference:
  - Value is the plot's area times its price per m2. The price per m2 is a new land field on the asset form and phone form, reviewed like the other fields.
  - The fee applies when the owner's land, added together, is over the area threshold in the fee settings. Plots in every zone count, including zones at 0 per cent.
  - The yearly fee uses the rates in force today. It is rounded once, to the nearest halala.
  - Only approved plots are used. A plot waiting for approval has no fee and is not added to the owner's total. A plot missing its area, zone or price shows as missing data, never as zero.
  - Only land plots count; warehouses and buildings never do.
  - The new "White land fees" page (Analysis menu) lists each owner's counted area, whether they are over the threshold, each plot's value, rate and fee, and the totals. It uses the existing fee reports access: owner, portfolio manager and finance. The same roles see the plot's fee on its asset page; agents and reviewers do not, because they see only their assigned plots and the owner total would be incomplete.
  - The demo land plot now has a price of SAR 1,500 per m2 (from its demo value), so it shows a fee of SAR 697,500.
  - Tests: `tests/unit/white-land.test.ts` (hand-worked numbers), `tests/e2e/white-land-fees.spec.ts`. Vitest 168 passed.
  - Checked on the Mac (16 December 2026): after entering the price and approving, the demo plot shows SAR 697,500. A comparison with the ministry calculator on a real plot is still to do.

- Step 3, vacant property fee estimate (16 December 2026). Rules decided by you:
  - Buildings only; warehouses never get this fee. Only approved buildings; one waiting for review shows "awaiting approval".
  - The fee is due only when every unit of the building has been vacant for the legal vacancy period in the fee settings or more (6 months or more, as FR-13 says; confirmed 16 December 2026). Such a building shows "legally vacant". A partly let building pays nothing. The building becomes due once its most recently vacated unit passes the period.
  - The yearly fee is the vacant fee rate times the building's market value, rounded once to the halala. The rate is always shown as an estimate.
  - Vacancy dates come from leases, as on the lease screens. A vacant unit with no start date (never leased and none entered), a building with no units, or a building with no market value shows as missing data. Nothing is guessed.
  - The menu item is now "Fees" (الرسوم): white land fees first, then the vacant fee estimate per building with its status. The same roles see the building's estimate on its asset page.
  - The demo vacant rate is 0 per cent, so the demo shows SAR 0 until a real rate is entered.
  - Tests: `tests/unit/vacant-fee.test.ts` (hand-worked numbers), `tests/e2e/vacant-fees.spec.ts`. Vitest 178 passed; Playwright 109 passed.

- Step 4, classification (16 December 2026). Rules decided by you:
  - Each rule is one fixed check, kept in a settings table the system administrator edits: under dispute; unpaid rent older than a number of days; all units vacant today; asset type; any asset. Each rule has an order, a status, a proposed action, an active switch and a date from which it applies. Rules are never deleted; a rule is switched off instead.
  - Rules are tried from the lowest order number up. The first rule that matches gives the asset its status and proposed action. An asset no rule matches shows as unclassified, never guessed.
  - "Under dispute" is a new yes/no field with a note on the asset form and phone form, reviewed like the other fields.
  - "All units vacant" counts buildings and warehouses with at least one unit, every unit empty today.
  - Starting rules (order, check, status, action): 10 under dispute, disputed, refer to legal and follow up the case; 20 unpaid rent older than 90 days, collection distressed, start collection and notify the tenant; 30 all units vacant, vacant, market the units for lease; 40 land, undeveloped land, study development, lease or sale; 50 any other asset, income producing, keep and monitor collection. The seed loads them for the demo organizations. A new organization starts with none; the Settings page then offers a button to load them.
  - Only approved assets are classified. The new "Classification" page (Analysis menu) ranks them by value at risk: unpaid rent plus the yearly white land fee or vacant fee estimate. Same roles as the fees page: owner, portfolio manager and finance. The same roles see the status and action on the asset page.
  - Tests: `tests/unit/classification.test.ts`, `tests/integration/classification.test.ts` (every approved asset has a status, the plot's fee, ranking, other organization), `tests/e2e/classification.spec.ts` (manager view, administrator adds and switches off a rule and the page follows, wrong roles refused also when the action is called directly, other organization). Vitest 196 passed; Playwright 113 passed.
  - Checked on the Mac (16 December 2026): the starting rules were loaded from the Settings page and the classification page shows a status for each approved asset.
  - The "every approved asset has a status" half of the Phase 7 "done when" passes. The other half, matching the ministry calculator, needs one real plot.

**Next (Phase 7)**

- Compare one real plot's fee with the ministry calculator (Phase 7 "done when"). Then Phase 7 can be closed.
- The real vacant fee rate replaces the demo 0 per cent before the pilot.
- The real zone numbers and rates replace the demo values (10, 7.5, 5, 2.5 and 0 per cent for categories 1 to 5) before the pilot. (16 Dec 2026: these rates match Article 6(2) of the regulation; only the zone map remains.)

## Phase 8: Owner dashboard and agent scorecards (started 16 December 2026)

Started while the ministry comparison for Phase 7 waits for a real plot (your go-ahead, 16 December 2026).

- Step 1, owner page (FR-17, 16 December 2026). Rules decided by you:
  - Approved assets only. Pending assets show as a count that is not added to anything.
  - Total assets: the count by type, the total market value and the units let today. Buildings use their market value; warehouses use a new reviewed "market value" field on the asset and phone forms; land uses area times price per m2, the same value as the white land fee. An asset without a value is counted as missing, never as zero.
  - Losses are unpaid rent only, as on the arrears screens. Nothing is estimated for empty units.
  - Fees: the yearly white land fee and the vacant fee estimate, shown apart from losses. Total at risk is losses plus fees.
  - Top ten actions: the first ten from the classification ranking, leaving out assets with nothing at risk.
  - Seen by the owner and the portfolio manager (the Phase 1 dashboard permission). An owner sees only their own assets.
  - The demo warehouse now has a market value of SAR 6,000,000.
  - Tests: `tests/unit/owner-dashboard.test.ts` (hand-worked values and totals), `tests/e2e/owner-dashboard.spec.ts`. The "done when" test loads 40 buildings with 400 let units, leases and payments, then checks every figure changes by the expected amount, the page opens in under 3 seconds (0.27 seconds measured), and everything, the top ten included, fits a 1366 x 768 browser window without scrolling. Vitest 202 passed; Playwright 116 passed.
  - Checked on the Mac (16 December 2026): the owner page shows. Safari first said it could not connect after the update while the server was answering; restarting Caddy (`docker compose restart caddy`) and opening https://localhost again fixed it.
  - Redesigned after your review (16 December 2026: flat, too much text, cramped table, no visuals). The total at risk now leads, large, with one bar splitting it into unpaid rent, white land fees and vacant fees. The brand colour marks only unpaid rent and the ranking bars; the rest is grey. Assets, market value and an occupancy bar sit in a quiet panel beside it, with pending approval as one link. The top ten table has normal rows, a bar beside each value at risk, and no owner column when every row has the same owner. The notes under each figure were replaced by one footnote. Still fits 1366 x 768 at pilot scale.
  - Redesign checked on the Mac (16 December 2026).
  - Where the money leaks (your choice, 16 December 2026): the split bar became one bar per cause, largest first, with its amount and share: unpaid rent in the arrears screens' age bands (up to 90 days, 91 to 365 days, over a year), white land fees and vacant fees. Only the largest is in the brand colour. Still fits 1366 x 768 at pilot scale.

- Step 2, agent scorecards (FR-16, 16 December 2026). Rules decided by you:
  - One card per agent, covering the agent's approved assets. Only the portfolio manager sees the page (new permission `scorecards:read`, as the brief says). Approved assets without an agent are counted in a note above the cards.
  - Collection: collected / due for instalments due from 1 January of this year to today, with both amounts. An overpaid instalment does not cover another one. No instalments due shows no rate.
  - Vacancy: vacant units / all units today on the agent's buildings and warehouses, from leases as on the lease screens.
  - Data completeness: the share of the agent's approved assets with nothing missing for the figures. Land needs area, priority category and price per m2; buildings and warehouses need a market value, at least one unit, and a start date for every vacant unit. The card lists each incomplete asset and what it lacks.
  - Percentages round to whole numbers; 0% and 100% show only when exact. No targets are set, so nothing is coloured good or bad.
  - Tests: `tests/unit/scorecards.test.ts` (hand-worked figures), `tests/e2e/scorecards.spec.ts` (a test agent's card shows 50% collection, 25% vacancy and 50% completeness with the missing price listed; other organization; other roles refused and logged). Vitest 210 passed; Playwright 119 passed.

**Next (Phase 8)**

- Checked on the Mac (16 December 2026): the leak bars and the agent scorecards work. Phase 8 is done: its "done when" test passes (owner page under 3 seconds and on one screen at pilot scale).
- Phase 7 stays open until one real plot is compared with the ministry calculator.

## Phase 9: Export, backups and restore test (started 16 December 2026)

Started while Phase 7 waits for the ministry comparison (your go-ahead, 16 December 2026).

Decisions by you (16 December 2026):

- PDF is made by the browser's own "Print, Save as PDF". Nothing is added to the server, and Arabic prints exactly as on screen.
- Exports leave tenant names out. Assets and units identify each row.
- Export uses the existing `reports:export` permission (owner, portfolio manager, finance), and only on pages that role can already open.
- Business intelligence (history, trends, filters, drill-down, targets) waits until after the pilot. Recorded as item 10 in docs/DIRECTION.md.

- Step 1, PDF (16 December 2026). An "Export PDF" button on the owner page, the agent scorecards, white land and vacant fees, classification, leases and arrears, and the census page opens the print dialog. The print layout is A4 and drops the side menu, the phone header and the buttons; it keeps the page colours, never splits a card or table row across pages, repeats table headings on each page, and adds "exported on" with the date. On the leases page the tenant column is on screen only.
  - Test: `tests/e2e/export-pdf.spec.ts`. On each of the six pages the manager's button opens printing; the print view hides the menu and buttons and shows the export date; a real A4 PDF is produced; the tenant name shows on screen and not in print; an agent has no button, and the owner and finance do. Vitest 210 passed; Playwright 122 passed.

- Step 2, Excel (16 December 2026). An "Export Excel" button beside "Export PDF" on the same six pages downloads the report's tables (`/api/export/[report]`). The download needs the export permission and the permission of the report's own page, so finance cannot download the owner page and an agent cannot download anything. The data comes from the same functions and the same scoped database as the page. Each sheet has the title, the date and the page's notes, then a table with filters and a fixed header row. Amounts are numbers in riyals with two decimals, dates are real dates, percentages are real percentages, missing values are empty, and sheets read right to left in Arabic. Tenant names are never written. ExcelJS was already in the project for the Phase 3 import, so nothing new was added.
  - Tests: `tests/unit/workbook.test.ts` (cell types, sheet names, layout) and `tests/e2e/export-excel.spec.ts`: every button downloads a right-to-left file; the file's totals equal the screen on all six pages; amounts are numbers and dates are dates; no tenant name of organization A is in the leases file; organization B's manager sees none of A's assets; signed out, agent, reviewer, admin, finance on the owner page and owner on the scorecards are refused and logged. Vitest 218 passed; Playwright 127 passed.

**Next (Phase 9)**

- PDF checked on the Mac (16 December 2026).
- Check Excel on the Mac: press "Export Excel" on a report and open the file in Excel or Numbers.
- Step 3, backup restore test (16 December 2026, your go-ahead). The nightly backup and `scripts/restore.sh` existed since Phase 1; what was missing was a test that proves a restore works without anyone reading the numbers.
  - `tests/integration/backup-restore.test.ts` runs the real `scripts/backup.sh` and `scripts/restore.sh` on a database of its own (the demo seed plus one uploaded photo): the backup is restored into an empty database and every table must match the original row for row (a fingerprint of each table's full contents, not only counts). It also checks that a backup with one damaged byte is refused, that an attachment whose file is missing from the files archive fails the check, and that backups older than 14 days are deleted while newer ones stay.
  - To make this possible, both scripts can now run straight against PostgreSQL as well as through Docker (`RESTORE_DIRECT=1`, folder overrides for the backup). Nothing changes on the Mac.
  - `restore.sh` now lists every table, not nine, and ends with "Restore test passed."
  - Bug found and fixed: `restore.sh` stopped silently, printing nothing, when a setting such as `STORAGE_DIR_HOST` was missing from `.env`. Your Mac's `.env` has all of them, so it was not affected.
  - docs/LOCAL.md updated. Vitest 230 passed.
- Restore test on the Mac (16 December 2026): `portfolio-20261216-160620.dump` restored into `restore_check` and ended with "Restore test complete. The live database was not changed." That is the message of the script from before today's change, so the Mac had not yet taken the update; the old script also stops before that line if a file is missing, so the backup and its files restored. Next time, after the update, it should end with "Restore test passed."
- Phase 9 "done when" (the exported file matches the screen, and a restore from backup works) is met by tests.
- Excel export checked on the Mac (16 December 2026). Phase 9 is done.

## Closing Phases 3, 6 and 7 on invented data (decided 16 December 2026)

Buyers will not share documents before they buy. Your decision: finish Phases 3, 6 and 7 on invented data instead of waiting. Every invented file is made up from scratch (no real names, ID numbers, deed numbers or phone numbers) and marked as a test sample. The checks on real data move into the pilot (Phase 10), after the sale.

- Phase 7: compare invented plots with the ministry's public calculator (needs no client data).
- Phase 3: an invented owner spreadsheet laid out the way owners usually keep them, with the usual mess (merged headings, Hijri dates, Arabic-Indic digits, mixed units, gaps). Built: `tests/fixtures/import/invented-owner-file-ar.xlsx`, with expected results per row in `invented-owner-file.md`. It found six gaps, all fixed:
  - Only the first sheet was read. Now the sheet whose column names best match the register is read, and the mapping screen has a sheet list to pick another (your choice, 16 Dec 2026). Changing the sheet suggests the header row and columns again.
  - Headers with units ("المساحة م2", "قيمة الأصل (ريال)") and a few common names ("الحالة الإيجارية", "شاغرة منذ") were not recognised. Units are ignored when matching headers.
  - "8000 م²" and "750,000 ريال" were refused. The unit the column expects is removed first; any other word still fails the check.
  - Latitude and longitude in one cell are now split.
  - A warehouse's value was dropped; it now fills the warehouse market value added in Phase 8.
  - Land's price per square metre (used by the white land fee) can now be imported.
  - Left for you on the mapping screen, on purpose: colloquial words such as "فاضي", which you translate once and the app remembers.
- Phase 6: 20 invented deed and lease images through phone intake to the review queue, and, with AI reading on, the share of correct fields measured.

## UI refresh (16 December 2026)

Your choice: the UI/UX Pro Max checklist fixes plus a visual refresh. Its suggested style (dark theme, Latin-only fonts from Google) was not used: it does not suit an Arabic app and the fonts would load from an outside server. IBM Plex Sans Arabic stays, served from our own server.

- Colours: a full teal scale around the brand colour #0f4c5c, and greys with a trace of the same teal, set once in globals.css so every page follows. Cards have a faint shadow and slightly rounder corners; table rows tint on hover; badges are pills.
- Side menu: a small brand mark, the active page marked by a light bar on its leading edge instead of a white block, and the signed-in user's initial beside their name.
- Fixes from the checklist: the hand cursor on everything clickable; a visible focus ring on every link and control for keyboard users; smooth 150 ms hover changes; no motion for people who ask their system for less; light grey text darkened to pass the 4.5:1 contrast minimum; on touch screens, buttons, fields and menu links at least 44 px tall. Export buttons have print and download icons.
- The owner page still fits 1366 x 768. Vitest 218 passed; Playwright 127 passed.
- Your review on the Mac (16 December 2026): the new look "feels dead". You chose "life and feedback": page parts rise into place one after another, bars grow from zero, the menu highlight slides to the new page, buttons lift on hover and press on click, menu icons brighten on hover. Off in print and with the system "reduce motion" setting. The owner page fit test now measures after the motion settles.
- Then (16 December 2026): the app should impress owners who are not technical ("bells and whistles"). You chose all four showpieces: a live portfolio map, counting numbers and charts, rich colour and icons, and asset photo cards. The owner page keeps its one-screen rule; the map and the collection trend go on a new "Portfolio overview" page, first in the menu.
- Showpieces step 1 (16 December 2026): the owner page greets the user by name ("صباح الخير" or "مساء الخير", by the hour in Riyadh) with today's date in Gregorian and Hijri (Umm al-Qura); the total at risk, the number of assets and the market value count up when the page opens (the true figure stays in the page for screen readers, printing and tests); one tile per asset type with its own colour and icon (land amber, warehouses slate blue, buildings teal). The footnote moved into the money card and the pending approvals link beside the date, so the page still fits 1366 x 768 at pilot scale. Vitest 221 passed; Playwright 127 passed.
- Showpieces step 2, portfolio overview (16 December 2026): a new page, first in the menu, for the owner and the portfolio manager (the owner page's permission; the owner page stays where people land after signing in).
  - Four figures that count up: properties by type, market value, an occupancy ring that fills, and rent collected this year with its share of rent due.
  - A map of Riyadh with one pin per approved asset that has a location, coloured by type; a pin opens a small card with the type, district, value and a link to the asset. Assets without a location are listed under the map, linking to the edit form for those who may edit. If the map files are not installed on the server, the card says so instead of showing an empty box.
  - Rent collection for the last twelve months: for each month, the rent due up to today (grey) and what was collected on it (teal), bars from zero, growing on arrival.
  - One card per approved asset: its latest photo (served through the attachments route, with its access checks), or a large type picture in the type's colour when there is none; code, type, district, status, value, value at risk and units let.
  - Same figures as the owner page (it reads the same rows). The demo building now has a location in Al Olaya, seed only.
  - Tests: `tests/unit/monthly-collection.test.ts` (months, cut-off at today, overpayment, year change) and `tests/e2e/overview.spec.ts` (every approved asset as a card and pin; latest photo or type picture; figures equal the owner page; the owner and organization B see only their own; agent, reviewer, finance and admin refused and logged). Vitest 226 passed; Playwright 132 passed.
  - Checked on the Mac (16 December 2026): the overview page works.
- Showpieces step 3, branded sign-in (16 December 2026): the sign-in page is split in two. The brand side (teal, with a faint dot grid and a drawn city line, no photos or outside files) shows the platform's name, one line on what it does and three points: assets on one map, rent due and overdue, fees and classification from the approved settings. The form side greets "مرحبًا بعودتك", has icons in the fields, a button to show or hide the password, and a "signing in" state on the button. On a phone the brand side becomes a short band above the form. Test added to `tests/e2e/auth.spec.ts` (brand heading, password toggle, failed sign-in message). Vitest 226 passed; Playwright 133 passed.
  - Checked on the Mac (16 December 2026): the new sign-in page works. All showpieces are done.

## Short-term rental operators (decided 16 December 2026)

A prospect owns 62 apartments across Riyadh and rents them short term. You want the tool to cover both oversight and operations for him, and to start now, before the pilot ends. Recorded as a segment and as backlog items 11 and 12 in docs/DIRECTION.md. The pilot track (Phase 9 step 3, then Phase 10) is paused while this is scoped. Facts needed from him before rules are written: see the questions in the session reply.

### Session 4, continued (16 December 2026): Phase 3 on invented data

Done:

- Invented owner spreadsheet built, with its expected results. The import gaps it found were fixed, as listed under "Closing Phases 3, 6 and 7 on invented data".
- Sheet choice in the import: the best-matching sheet is read, shown on the mapping screen, and can be changed. New column `ImportBatch.sheetName` (migration `20261216180000_import_sheet_name`).
- Tests: `tests/unit/import-invented.test.ts` (18 tests) and a new browser test in `import.spec.ts`. Two older tests updated because warehouses now keep their value. All checks pass: 248 unit and integration tests, 134 browser tests.

Next:

- Done: you imported `tests/fixtures/import/invented-owner-file-ar.xlsx` on the Mac and it worked (16 Dec 2026). Phase 3 is closed on invented data; the real owner spreadsheet check moves to the pilot (Phase 10).
- Phase 7: waiting for the inputs the ministry's white land calculator asks for.
- Phase 6: 20 invented deed and lease images.

Open questions:

- "استراحة" (a rest house) is not a register type. Answered below: it is now its own type.

### Session 4, continued (16 December 2026): rest house type

Decisions (you, 16 December 2026):

- A rest house (استراحة) is its own asset type.
- It is let as a whole property only. Leases are tracked now; daily bookings come later with the short-term rental work.
- Its own field is a market value only, like a warehouse.
- Fees: not sure yet. Until you confirm, no white land or vacant fee estimate applies to a rest house.

Built:

- New type `REST_HOUSE` with `RestHouseDetails.marketValue` (migration `20261216200000_rest_house`).
- Every rest house gets one built-in unit (code "1", type "whole property") when it is created, from the form, the import or phone intake. Its lease, arrears and occupancy work like any unit. Adding another unit is refused on the page and in the server action; the built-in unit's area and occupancy can be edited.
- Import: the words "استراحة" and "استراحه" are read as a rest house. The row's occupancy and vacancy date fill the built-in unit; a unit number, type or area on a rest house row is rejected with the reason. The invented file now gives 10 accepted and 3 rejected rows.
- The type appears in the register, the asset page, the owner page, the overview (olive green, its own icon), the scorecards, the classification rules, the review screen, phone intake and the Excel export.
- Fixed on the way: applying an import duplicate for a warehouse did not save its market value.
- Tests: `tests/unit/rest-house.test.ts` (7 tests) and a browser test in `register.spec.ts`. All checks pass: 256 unit and integration tests, 135 browser tests.

Phase 7: the ministry's white land calculator needs a Nafath sign-in, so it could not be used as the reference. How to check the fees instead is open (see below).

Open questions:

- Which fees apply to a rest house, if any.
- Phase 7's reference for the fee check, now that the ministry calculator needs Nafath.

### Session 4, continued (16 December 2026): Phase 7 fee check by hand

- The ministry calculator needs a Nafath sign-in. Your decision: check the fee by hand from the published executive regulation (Umm al-Qura, 22 August 2025) instead. Real plots are checked in the pilot.
- The regulation says the fee applies when the owner's land is "not less than" 5,000 m² (Article 7(4)). The app charged only above 5,000 m². Your decision: follow the regulation. Exactly 5,000 m² is now charged; the fees page wording changed to match.
- The regulation's rates (10, 7.5, 5, 2.5 and 0 per cent for zones 1 to 5, Article 6(2)) are the same as the demo values, so they no longer need replacing.
- Three invented owners worked step by step in `docs/fee-check-white-land.md`; the app gives the same figures to the halala (`tests/unit/white-land-reference.test.ts`).
- Phase 7 "done when" now passes on both halves: fees match the hand calculation, and every approved asset has a status.

Next:

- Mac checked (16 December 2026): the fees page shows "at or over the threshold".
- Fee check reviewed and confirmed by you (16 December 2026). Phase 7 closed.

Open questions (before the pilot):

- Co-owned land: the regulation splits the fee by ownership share (Article 2(3)); the register has no shares.
- The vacant property fee rate is still not announced.
- Which fees apply to a rest house, if any.

### Session 4, continued (16 December 2026): Phase 6 on invented documents

- Your decision: run the Phase 6 check on invented documents, without the AI accuracy measurement for now (it needs an API key and costs money).
- 20 invented images: 10 deeds and 10 leases, with an answer key (`tests/fixtures/intake/`). Every value is made up; each image carries a test-sample banner and watermark and no official logo or seal. Each document tests one thing a real reading meets: Arabic-Indic digits, thousands separators, a tilted photo, a faded copy, Hijri-only dates, monthly rent only, a two-year total, no Ejar number, boundary lengths beside the area. See `invented-documents.md`.
- New browser test `tests/e2e/intake-documents.spec.ts`: an agent sends 10 new assets from the phone form, each with its deed and lease; all 20 files arrive once, the assets wait for review with the keyed deed values, and the portfolio manager sees all ten in the review queue.
- Gap found by the test and fixed: the review screen did not show the documents, so a reviewer had to leave it to compare values with the deed. It now shows the deeds and leases from the entries waiting for review (served only through the permission-checked file route).
- Vitest 259 passed; Playwright 136 passed.

Next:

- Checked on the Mac (17 December 2026): two entries sent from the field entry page with invented deeds and leases show both documents on the review screen.
- Phase 6 stays open on the AI half: measuring the share of correct fields needs an Anthropic API key and your go-ahead for the cost. The answer key is ready for it.

Open questions (before the pilot):

- Co-owned land shares, the vacant property fee rate, and rest house fees (unchanged).
- New assets from the phone have no reviewer yet, so they appear only in the portfolio manager's queue until a reviewer is assigned. This is how it was built; say if a reviewer should be assigned automatically.

### Session 4, continued (17 December 2026): update script

- After an update, https://localhost stopped answering on the Mac while the app was healthy: Caddy still pointed at the old app container. `docker compose restart caddy` fixed it.
- Your request: `scripts/update.sh` now restarts Caddy as its last step and waits until https://localhost/login answers, then prints "Ready". The first update after this change still runs the old script, so the restart takes effect from the update after it.

### Session 4, continued (17 December 2026): measuring AI reading on the invented documents

- Your decision: measure AI reading now, on the 20 invented documents (no real data goes to the API).
- New command `scripts/ai-reading-check.ts` (steps in docs/LOCAL.md): `send` signs in as a user and sends 10 test assets (codes `TEST-AI-…`), each with a deed and a lease, through the same route the phone form uses; the app reads them with its own key. `report` compares the readings with the answer key and prints the share of correct values in total, for deeds and leases, by field, and above or below the threshold, with calls and tokens.
- The comparison (`src/lib/ai-reading/answer-key.ts`) accepts numbers in any digits or separators and the listed alternatives; tests in `tests/unit/answer-key.test.ts` (7 passed). Tried here against a local copy of the app without a key, with stand-in readings for the report.
- The reviewer's marks in the app stay the official record; the report is the check against a known answer.

Next:

- Run on the Mac (17 December 2026, run 78841C): all 20 documents read; **87 of 90 values correct (96.7%)**. Deeds 29 of 30, leases 58 of 60. Every area, deed number, rent, payment frequency, start date and tenant name was right, including Arabic-Indic digits, separators, monthly-only and two-year-total rents, tilted and faded copies.
- The three wrong values:
  - D09 district read بنيان for بنبان (one dot, small print on a photographed background), confidence 0.95.
  - L03 end date read 2027-06-04 for 2027-06-05 (Hijri conversion one day off), confidence 0.40, so it was below the threshold and highlighted.
  - L03 Ejar number read 99902260003 for 99920260003 (two digits swapped), confidence 0.90.
- Two of the three errors came with high confidence, so the 80% threshold does not catch every wrong value. The existing rule covers this: the reviewer must mark every AI-read value before approval, not only the highlighted ones.
- 22 calls (20 on the main model, 2 re-reads on the fallback model), none failed; 55,888 tokens in and 6,370 out. Cost under USD 0.20.
- Phase 6 closed on invented data (your decisions: finish phases on invented data; measure AI now). Real documents are checked in the pilot.

### Session 4, continued (17 December 2026): client conversation packs

- Your decisions: three separate packs in Arabic (short-term rental operator, management company, owner or investor); each with a short deck, a live demo script, discovery questions and a one-page pilot offer; pilot terms left blank; short-term bookings presented openly as the next stage.
- The demo profile now loads an invented showcase portfolio on top of the seed (`prisma/showcase.ts`): land in four zones, a warehouse, two buildings and two rest houses, with leases, late payments and vacancies. Update the Mac before the first demo.
- `docs/client/` holds the packs (index in `docs/client/README.md`):
  - decks of 10 slides with speaker notes, screenshots from the showcase data in `docs/client/screens/`;
  - demo scripts using `./scripts/up.sh --demo` and the demo users; AI reading is off in the demo, so the scripts quote the 96.7% result instead;
  - discovery questions (the short-term list moved here from `docs/short-term-questions.md`);
  - one-page offers (.docx) with blanks for duration, asset count, price and start, and the data statements: hosting planned in Riyadh, AI reading only with written consent, image sent to Claude only then.
- The generators are kept in `docs/client/source/` (outside lint); their libraries are installed in a temporary folder, not in the project.

Next:

- Review the three packs, fill the blanks per client, and run the demo once on the Mac before the first meeting.
- Phase 10 (pilot) starts when a client agrees.

Open questions (before the pilot): unchanged. Co-owned land shares, the vacant property fee rate, rest house fees, and automatic reviewer assignment for phone entries.

- Update on the Mac failed while unpacking: macOS `unzip` cannot handle the Arabic file names of the decks and offers and stops with a false "disk full?" message. Fixed by naming them `deck.pptx` and `pilot-offer.docx` in each pack, and `scripts/update.sh` now unpacks with `ditto`, which handles any file name (from the update after next).
- Checked on the Mac (17 December 2026): update completed with the plain file names, and the demo copy (`./scripts/up.sh --demo`) is running.
- Checked on the Mac (17 December 2026): the showcase data shows on the trycloudflare demo address (it does not load on https://localhost, by design). The demo scripts now say to present from the demo address only.

### Session 4, continued (17 December 2026): after-pilot plan

- You asked to start building the post-pilot work. Your decision: plan only, no code until the pilot ends (the rule that a phase starts only after the previous one is done stays).
- Draft plan in docs/AFTER-PILOT-PLAN.md: what already exists (the owner portal is mostly built), rough hours per backlog item, a suggested order, and the questions to answer before each item.
- There is no `main` branch on GitHub yet; all work is on `claude/confident-einstein-didvl7`.

### Session 4, continued (17 December 2026): text spilling out of boxes

- You saw text spilling out of boxes on the Mac. A scan of every page with the showcase data at 1280 px wide found two places: the asset-type chips on the owner page (four types squeezed into three columns) and the large amounts in the overview cards (kept on one line in narrow cards).
- Fixed: the chips are now two by two; the overview amounts are one size smaller when four cards share a row and may wrap before "ريال". A rescan at 1024, 1280 and 1440 px found nothing. Overview and owner page tests: 8 passed, including the owner page still fitting one desktop screen.
- The scan used Chromium; Safari can draw Arabic slightly wider. If you still see a spot in Safari, send the page name.
- Checked on the Mac (17 December 2026): after the update the boxes look fine in Safari.

### Session 4, continued (17 December 2026): reviewer for phone entries

- Your decision: a new asset sent from the phone goes to the sending agent's reviewer. The portfolio manager sets one reviewer for each agent; without one the entry waits in the manager's queue, as before. This answers the open question on automatic reviewer assignment.
- Built: `Agent.defaultReviewerId` (migration `20261217120000_agent_default_reviewer`); a new page **الوكلاء** (`/agents`, portfolio manager only, under "الحصر") with a reviewer list for each agent; the phone route uses it for new assets only. Existing assets keep the reviewer the manager chose. Only active users with the reviewer role can be set; the scoped client keeps it inside the organization.
- Tests (`tests/e2e/agent-reviewer.spec.ts`, 10 passed; full suites 266 unit and 141 end-to-end passed): the entry reaches the agent's reviewer and shows in their queue; without a reviewer it stays with the manager; a reviewer or agent from another organization and a non-reviewer are refused; five other roles calling the action directly are refused and logged. The role menu test now includes the page.
- The demo seed leaves the reviewer empty, so demos behave as before (the manager reviews phone entries).

Open questions (before the pilot): co-owned land shares, the vacant property fee rate, rest house fees.

- Checked on the Mac (17 December 2026): the agents page works after the update.

### Session 4, continued (17 December 2026): rest house fees

- Your decision: rest houses pay neither the white land fee nor the vacant property fee. The code already worked this way (the white land fee covers land only, the vacant fee buildings only); it was a temporary default and is now confirmed.
- New test `tests/integration/rest-house-fees.test.ts` (3 passed): a vacant, approved rest house with a market value and 20,000 m², with a vacant fee rate in force, appears in neither estimate.

Open questions (before the pilot): co-owned land shares, the vacant property fee rate.

### Session 4, continued (17 December 2026): rest houses shown under buildings

- Your decision: rest houses are a sub-category of buildings on screens only. They keep their own type, the single built-in unit and no fees; the data does not change.
- Owner page: three type tiles (land, warehouses, buildings); the buildings tile counts rest houses and says how many ("منها استراحتان"). Overview: the counts and map legend use the same three groups; rest houses take the building colour on the map and cards, with their own icon. Excel export of the owner page: buildings include rest houses, with an "of which rest houses" row. Type pickers (asset form, phone entry, classification rules) list "استراحة (ضمن المباني)".
- The grouping lives in one place (`TYPE_GROUPS`, `typeGroup`, `groupCounts` in `src/lib/register/constants.ts`).
- Tests: `tests/e2e/rest-house-grouping.spec.ts` (4 passed) plus the owner page, overview, register, export and intake specs (38 passed together).
- Full suites: 269 unit and 150 end-to-end passed. While running them, the phone entry tests were found to leave test assets behind, which broke two other tests on a second run; they now clean up after themselves. The earlier report of 141 end-to-end passing had missed 5 failures from this cause.
- Screens checked at 1280 wide (owner page and overview): no text leaves its box.
- Next: check on the Mac; refresh the deck screenshots of the owner page if wanted (they show the old four tiles).
- Checked on the Mac (17 December 2026): rest houses show under buildings after the update.
- Client packs: the owner page and overview screenshots were retaken with the three type tiles, and the three decks rebuilt (all pass the file check). The investor and short-term demo scripts now tell the presenter that the buildings tile includes rest houses.
- Checked on the Mac (17 December 2026): the decks show the three type tiles.

## After-pilot item 4: owner portal (started 17 December 2026)

Your decisions (17 December 2026): skip Phase 10 for now and start the backlog; item 4 first. The portfolio manager gives an owner access from the owners page with a one-time temporary password (no email or SMS service). The owner sees the company's name and logo.

Plan:

1. Owner access: on the owners page, each owner shows its sign-in account. The manager can give access (name and email), issue a new temporary password, and stop or restore access. The owner must change the password at first sign-in.
2. Company identity: the admin uploads a logo in settings (PNG, JPEG or WebP, up to 200 KB, checked from the file content). The company name and logo show at the top of the side menu and on printed reports; Excel reports carry the company name. The logo is kept in the database and served only to signed-in users of the same company.

Done when:

- The manager gives an owner access; the owner signs in with the temporary password, must change it, and then sees only their own portfolio.
- The manager can issue a new temporary password and stop access; a stopped owner cannot sign in.
- Other roles, and owner or user IDs from another company, are refused and logged.
- After the admin uploads a logo, the owner sees the company name and logo in the menu and on a printed report, and the Excel export carries the company name. A user of another company cannot fetch it.
- Step 1 done: owner access. The owners page has a new "دخول المالك" column; each owner's access page lists its sign-ins and lets the manager create one (name and email, a 14-character temporary password shown once), issue a new temporary password, and stop or restore access. Stopping signs the owner out at once. Tests: `tests/e2e/owner-access.spec.ts` (10 passed): the full flow down to the owner seeing only their own assets; a new password replacing the old; stopped access blocking sign-in; a used email refused; another company's owner, or another company's account, refused and logged; five other roles refused on the page and on direct calls. Role, isolation, sign-in and consent tests still pass (27).
- Step 2 done: company identity. Settings has a new "هوية الشركة" panel where the admin uploads or removes the logo (PNG, JPEG or WebP up to 200 KB, set by `LOGO_MAX_KB`; the type is checked from the file content). The logo is kept in the database (migration `20261217180000_organization_logo`) and served only by `/api/branding/logo`, which reads the company from the session, so no one can ask for another company's logo. The company name and logo sit at the top of the menu for every user of the company, and at the top of every printed page; each Excel sheet has the company name under its title. The audit log records a logo change by its size, not the file.
- Tests: `tests/e2e/branding.spec.ts` (9 passed): upload, then the owner sees the name and logo in the menu, on the print view and in Excel; another company's users get their own (none) and signed-out visitors are refused; a non-image and a file over the limit are refused; five non-admin roles cannot upload or remove (logged) but can see the logo; the admin removes it. The Excel test now expects the company row; one new test checks it on every sheet.
- Full suites: 269 unit and 170 end-to-end passed.
- Item 4 meets its "done when". Next: check on the Mac, then item 2 (expenses), which needs your answers first: expense types, one record per expense or monthly totals, and net yield on market value or purchase price.
- Checked on the Mac (17 December 2026): owner sign-in and the logo work. The admin `admin.a` could not sign in: its password had been reset (it was marked "must change password"), most likely from the reset button on its own row of the users page, which signs the admin out with a password they never saw.
- Fix: the users page no longer offers a reset on your own row (it links to "تغيير كلمة مروري"), and the action refuses it and logs the attempt. New server command `scripts/reset-password.ts` gives any user a new one-time password when nobody can reset it in the app (docs/LOCAL.md, "A lost password"). Tests: `tests/integration/reset-password.test.ts` (2 passed), a new test in `tests/e2e/auth.spec.ts`; sign-in and role specs 15 passed; unit and integration 271 passed.
- Checked on the Mac (17 December 2026): after the reset command, admin sign-in works again.

## After-pilot item 2: expenses, net income and net yield (started 17 December 2026)

Your decisions (17 December 2026): four expense types (maintenance and repairs; utilities; management fees; insurance and government fees). One record per expense, with an optional receipt. The portfolio manager and finance record and correct expenses; expenses are never deleted. Owners see the expenses of their own assets. Agents and reviewers do not see expenses or receipts (confirmed by you, 17 December 2026). Net income and net yield over the last 12 months. Net yield on market value and, when entered, on purchase price, side by side.

Plan:

1. Expenses: a new record (asset, type, date, amount, note) on the asset page, with an optional receipt file. Corrections are edits, kept in the audit log.
2. Purchase price: a new optional field on every asset type, entered and reviewed like market value.
3. Net income page: for each asset, rent collected and expenses paid in the last 12 months, net income, market value and net yield, purchase price and yield on cost, with portfolio totals. PDF and Excel like the other reports. Owners, the portfolio manager and finance see it.

Done when:

- The manager or finance records an expense with a receipt and corrects it; the change is in the audit log; no one can delete it.
- Agents, reviewers and owners cannot record expenses; another company's asset or expense IDs are refused and logged.
- The net income page matches a hand-checked example: collected rent minus expenses in the last 12 months, divided by market value, and by purchase price when present.
- The owner sees only their own assets on it, and the Excel file's totals match the screen.
- Step 1 done: expenses. The asset page has a new "المصروفات" section for owners, the portfolio manager and finance: each expense with date, type, amount, note and its receipts, newest first, and the total for the last 12 months. The manager and finance add an expense (type, date, amount, note, optional receipt as PDF or image, checked from the content) and correct it in place; a correction can add another receipt and keeps the earlier one. An expense date cannot be after today. Receipts are served only by `/api/attachments/[id]`, and only to roles that read reports. New table `Expense` (migration `20261217200000_expenses`), registered in the scoped client: scoped by company and asset, every change audited, delete refused. Routes: `POST /api/assets/[id]/expenses`, `PUT /api/expenses/[id]`.
- Tests: `tests/e2e/expenses.spec.ts` (10 passed): manager and finance record with a receipt and correct it, with the audit row checked; a fake image, a future date and a missing amount save nothing; agent, reviewer, owner and admin refused on both routes and logged; another company's asset and expense IDs refused and logged; the owner sees expenses and opens a receipt, agents and reviewers see neither; the 12-month total leaves out an expense dated exactly a year ago.
- Full suites: 271 unit and 181 end-to-end passed.
- Decided (17 December 2026): expenses and receipts stay hidden from agents and reviewers.
- Checked on the Mac (17 December 2026): the expenses section works.
- Step 2 done: purchase price. A new optional field "سعر الشراء (ريال)" on every asset type (migration `20261217220000_asset_purchase_price`), on the asset form under the area, shown on the asset page, and reviewed like the other fields: saving it sends the change through review and it appears in the change history. The spreadsheet import reads it from a column such as "سعر الشراء" or "تكلفة الشراء", and the duplicates list compares it. The phone form does not ask for it (field agents rarely know it), and a phone entry keeps the value already saved. Like market value, amounts are typed without thousands commas.
- Tests: `tests/e2e/purchase-price.spec.ts` (2 passed): the manager enters it and sees it on the page, in the audit log and in the history, and a bad amount is refused; a phone entry keeps it. A new unit test reads the column for land and a rest house. Full suites: 272 unit and 183 end-to-end passed.
- Checked on the Mac (17 December 2026): the purchase price shows on the property page.
- Step 3 done: net income page. New menu item "صافي الدخل" (owner, portfolio manager, finance) at `/net-income`. For each approved property: rent collected and expenses in the last 12 months, net income, market value and yield on it, purchase price and yield on cost; totals and both portfolio yields in cards at the top. PDF and Excel like the other reports. Rules in `src/lib/net-income/calc.ts`:
  - The period runs from after the same day a year ago up to today, as on the asset page.
  - Rent collected counts each instalment's collected amount by its collection date (a part-paid instalment counts on its last collection date).
  - Market value is the same figure as the owner dashboard (land: area x price per m2).
  - A property without a value has no yield; it is never treated as zero. Each portfolio yield uses only the properties that have that value.
  - Approved properties only, like the owner dashboard; the page says how many are left out.
- Tests: `tests/unit/net-income.test.ts` (3 passed), the hand-checked example with rounding; `tests/e2e/net-income.spec.ts` (4 passed): a made-up building matches the example for manager, finance and owner, with rent and an expense just outside the period left out; the owner sees exactly their own approved properties and the Excel totals equal the screen; agent, reviewer and admin are refused (logged) on the page and the file; another company does not see these properties. The roles test now expects the new menu item. Checked at 1366 px: the table fits.
- Full suites: 275 unit and 187 end-to-end passed.
- Item 2 meets its "done when".
- Checked on the Mac (17 December 2026): the net income page works.
- Decided (17 December 2026): keep the five calculation rules of the net income page as built (listed under step 3 above).

## After-pilot item 3: arrears case files (started 17 December 2026)

Your decisions (17 December 2026): a case opens automatically once a lease's oldest unpaid instalment is a set number of days late (the number is a setting), and can also be opened by hand earlier. Steps: open, contacted, promise to pay, formal notice, closed; a closed case records why (paid in full, agreed instalments, tenant left, referred to legal; legal work stays outside the app). Agents record contacts and next steps on their assigned properties; only the portfolio manager closes a case; finance and owners read. Contact types: phone call, visit, message, formal notice (with the file attached). Each contact has a date, a short note and the next step with its due date.

Plan:

1. Data and rules: the threshold as a company setting (no automatic cases until it is set; the demo seed sets 30 days), case and contact records (never deleted, every change audited, notes kept out of the audit log because they may hold personal details), and the rule for when a lease needs a case, with hand-checked unit tests. An automatic case is worked out when the page is read, like the arrears list, and is saved the first time someone works on it; no nightly job. After a case is closed, a new automatic case appears only when an instalment that fell due after the closing date passes the threshold (my working rule).
2. Screens: a cases list (open and closed, oldest overdue first, next step due), a case page with the lease's arrears, the contacts in date order, a form to record a contact and move the step, and the manager's close form with its reason. "Open a case" on each arrears row for opening by hand.
3. Tests and checks: Playwright for each role and for another company's IDs, then the Mac.

Done when:

- A lease over the threshold shows an open case with nobody acting; a lease under it can be opened by hand.
- An agent records a call and a formal notice with a file on an assigned property and moves the step; the change is audited without the note text.
- Only the portfolio manager can close, with a reason; agents, finance, owners and reviewers cannot; reviewers do not see cases; another company's case or lease IDs are refused and logged.
- Owners see the cases of their own properties only.

Step 1 done (17 December 2026): tables, the "days late" setting on the settings page, and the opening rule with unit tests.

Step 2 done (17 December 2026):

- New menu item "ملفات المتأخرات" (/cases): open cases with their step, opening date, amount overdue, days late and next step (a late next step shows in red); closed cases with their reason.
- One page per lease (/cases/<lease>): the rent overdue line by line, the current case, its contacts in date order, the form to record a contact (type, date, short note, next step and its date, the step after this contact, and the notice file for a formal notice), and the manager's close form. Earlier closed cases are listed below with their contacts.
- "ملف المتأخرات" link on each row of the arrears list.
- Notice files are stored like other files, checked from their content, and shown only to roles that read cases (reviewers cannot open them). They are not listed with the asset's general files.
- Choices I made, to confirm or change: the step in the form starts at the case's current step, and the latest contact's next step becomes the case's next step. A next-step date needs a next step and cannot be before the contact. Opening by hand needs an approved property with rent overdue.
- Tests: tests/e2e/cases.spec.ts (automatic case shown before anyone acts, agent records a call that saves the case, notice needs its file, agent cannot close, manager closes with a reason, reopening by hand after a close). The roles test now expects the new menu item.

Next: step 3, the role and other-company checks, the owner's scope and the audit check, then the Mac.

Step 3 done (17 December 2026): tests/e2e/cases-access.spec.ts (7 tests) checks each "done when":

- A lease past 30 days shows a case with nobody acting; a lease 10 days late shows none until opened by hand, and a second open is refused.
- The agent records a call and a formal notice with its file; the audit log has entries for the case and its contacts, but never the note or next-step text.
- Finance and the owner read the case and its notice file but cannot record, open or close.
- The reviewer gets "access denied" on the cases pages (logged), cannot open a notice file, and has no menu item.
- A second owner's property in the same company: the agent (not assigned) and owner A do not see it and are refused; the manager sees it.
- Another company's manager and owner are refused on every case route and page, and each refusal is logged. The case page now logs a refusal when the lease is outside the user's scope (new helper logPageDenied in src/lib/authz/guard.ts).
- Only the portfolio manager closes; agents, finance, owners, reviewers and admins get 403; the closed case is kept.
- The Excel export test now skips empty cells when reading the arrears total row (the new case link column added one).
- Results: 280 unit tests; full Playwright run all passed (199, counting the export test rerun after its fix).

Item 3 is complete pending your check on the Mac.

Open questions: none new. Still open before the pilot: co-owned land shares, and the vacant property fee rate.

Follow-up (17 December 2026): you decided the portfolio manager may also set the days late before a case opens by itself. New permission "case:threshold" (portfolio manager and admin). The admin keeps the form in Settings; the portfolio manager has the same form at the bottom of the cases page. Every change goes to the audit log. Corrected the cases page text, which wrongly said the portfolio manager sets it in Settings. Test added to tests/e2e/cases-access.spec.ts: admin and manager save it, agent, finance, owner and reviewer are refused and each refusal is logged.

Mac check (17 December 2026): you confirmed the portfolio manager can set the days late from the cases page. Item 3 (arrears case files) is done.

## After-pilot item 1: maintenance (scoped 17 December 2026)

Your decisions (17 December 2026):

- Requests are raised by agents and the portfolio manager, and by tenants through a link (or QR code) per unit, with no tenant account. A tenant's submission waits until a staff member accepts it.
- The tenant form asks for the problem type, a short description, up to 3 photos and a phone number. The phone number is personal data: kept out of logs, error messages and the audit log.
- A company list of contractors, with agreed prices per job type and promised response times, so late or over-price work is flagged.
- Work orders above a cost limit (a setting) wait for the portfolio manager's approval; below it, agents go ahead.
- A finished work order adds a maintenance expense with its final cost and invoice file, so it counts in net income. Finance can still correct the expense.
- Access like arrears cases: agents work on their assigned properties, the manager on all; finance and owners read (owners their own properties only); reviewers do not see maintenance.
- Steps: received, accepted, waiting approval (only above the limit), sent to contractor, visited, done (final cost and invoice), or cancelled with a reason. One request has one work order. The response time is measured from "sent to contractor" to "visited".

Working assumptions (confirmed by you, 17 December 2026):

- Job types (plumbing, electrical, air conditioning and so on) are a list kept in settings, not fixed in code. The seed adds a few examples you can change.
- The portfolio manager keeps the contractor list and the cost limit (the admin can also set the limit in Settings, as with the case days).
- "Over price" means the final cost is above the contractor's agreed price for that job type; "late" means the visit came after the promised response time.

Plan:

1. Data and rules: job types, contractors with prices and response times, the cost limit setting, requests and work orders (never deleted, audited, phone numbers masked), and the late and over-price rules with unit tests.
2. Staff screens: maintenance list (open first, late and over-price flagged), the request page with each step, the approval, the "done" form that adds the expense, cancel with a reason; the contractors page.
3. Tenant link: a secret link per unit (the manager can replace it if it leaks), a QR code on the unit page, the public form with file checks and limits against abuse, and the staff inbox to accept or reject submissions.
4. Tests and checks: Playwright for each role, other company IDs, the public form's limits, then the Mac.

Done when:

- An agent raises a request on an assigned property, sends it to a contractor below the limit, records the visit and finishes it with a cost and invoice; the expense appears on the property and in net income.
- Above the limit the work order waits until the portfolio manager approves; nobody else can approve.
- A tenant submits from the unit's link without signing in; the submission appears for staff and becomes a request only when accepted. A wrong or replaced link shows nothing about the property.
- Late visits and costs above the agreed price are flagged on the list and the contractor's page.
- Reviewers see nothing; owners see only their own properties; another company's IDs are refused and logged; phone numbers never appear in the audit log.

### Maintenance step 1: data and rules (17 December 2026)

Done:

- New tables: job types, contractors, contractor prices (agreed price and response hours per job type), and maintenance requests, each holding its one work order. All belong to a company, go through the scoped client, are audited and are never deleted. The tenant's phone number, the problem description, the cancel reason and the contractor's phone are masked in the audit log.
- Two new file kinds: maintenance photo and contractor invoice.
- Rules with unit tests (src/lib/maintenance/rules.ts): the allowed steps, approval above the limit, late visits and costs above the agreed price.
- Permissions: everyone except reviewers and the admin reads maintenance; agents and the manager work on it; only the manager approves and keeps contractors; the manager and the admin set the limit and the job types.
- Settings page (admin): a Maintenance panel with the approval limit and the job types (add, rename, switch off). The manager gets the same on the maintenance page in step 2.
- Seed: limit 5,000 SAR and six example job types (plumbing, electrical, air conditioning, carpentry, painting, other).
- Tests: tests/unit/maintenance-rules.test.ts, and tests/e2e/maintenance-setup.spec.ts (the admin sets both, four other roles are refused and logged, another company's job type is refused and logged).

Choices I made (tell me if you want them different):

- While no limit is set, every work order waits for the manager's approval. A limit of zero does the same.
- An estimate exactly at the limit goes ahead without approval; only above it waits.
- A visit exactly at the promised hours is on time; one minute later is late.
- A staff request starts at "accepted"; only tenant requests start at "received".

Next: step 2, the staff screens. Step 3 will add the secret link field on units (another small migration) and needs the `qrcode` package, which I will ask about first.

### Maintenance step 2: staff screens (17 December 2026)

Done:

- Maintenance page (new menu item): raise a request (property, unit or whole property, job type, description, up to 3 photos); open requests with late ones first, then those waiting for a decision; finished and cancelled requests with the "above agreed price" flag. The manager also sees the approval limit and job types here.
- Request page: the problem and photos, the work order, and the next step for the user's role: accept (tenant requests), choose contractor and estimate, approve (manager only), record the visit (Riyadh time, not in the future, not before sending), finish with final cost and invoice, or cancel with a reason.
- Finishing adds a maintenance expense to the property for the final cost, with the invoice as its receipt, so it shows on the property and in net income.
- Contractors page: add and edit contractors, agreed price and response hours per job type, and each contractor's finished, open, late and above-price counts. A page per contractor lists its orders with the flags. Phone numbers show only to agents and the manager.
- Photos and invoices are served only to roles that read maintenance; they are not listed among the property's documents.
- Tests: tests/e2e/maintenance.spec.ts (6 tests): the full agent flow with the expense on the property; approval above the limit (agent, finance, owner and reviewer refused and logged, and an order cannot be placed again with a lower estimate to skip approval); late and above-price flags on the list and the contractor's pages; cancelling; reviewers, unassigned properties and company B refused and logged; the description never reaches the audit log. Full run: 209 passed.

Choices I made:

- An order can only be sent from "accepted". Once it waits for approval, the agent cannot lower the estimate to skip the manager; they cancel and raise it again if needed.
- The finished expense is dated the day the order is finished, with no note (the request page links to it).
- A cancelled order is never counted late.

Next: step 3, the tenant link and QR code. It needs the `qrcode` package; I will ask before adding it.

### Maintenance step 3: tenant link, QR code and inbox (18 December 2026)

Done:

- Each unit can have one secret link (32 random characters). The portfolio manager creates it on the unit page, or replaces it after a confirm; the old link and any printed code stop working at once. Agents on the property see the link and its QR code but cannot change it.
- A printable sheet per unit: company name, "maintenance reports", a short instruction, the QR code and the unit code. Nothing about the tenant.
- The tenant's page (/m/...) needs no account. It asks for the problem type, a description, a mobile number and up to 3 photos (images only, checked from the file's content). A wrong or replaced link shows "this link is not valid" and nothing about the property.
- Limits: 5 reports an hour from one network address, 10 a day on one unit. A hidden trap field quietly drops reports filled in by scripts.
- Reports arrive as "received" in a new "new from tenants" list on the maintenance page. They join the working list only when an agent or the manager accepts them; otherwise they are cancelled with a reason. The phone shows on the request page to agents and the manager.
- The QR code is drawn on our own server with the `qrcode` package (MIT, approved 18 December 2026). Nothing loads from outside.
- Tests: tests/unit/tenant-link.test.ts (token shape, phone pattern, hourly limit) and tests/e2e/maintenance-tenant.spec.ts (5 tests): link creation and the sheet; agent and company B refused and logged when replacing; owner and finance see no panel, finance refused on the sheet; the full tenant report with photo, inbox, accept; wrong and replaced links; bad phone, PDF as photo, four photos, the trap field, both limits; phone, description and token never in the audit log. Full run: 298 unit, 214 end-to-end passed.

Choices I made:

- The link's address uses the address staff are on when they open the unit page (localhost, the office server or the demo tunnel). A sheet printed from the demo tunnel stops working when the tunnel address changes, so print real sheets from the office server.
- The public report route is the one route that writes without sign-in. The secret token is its permission, and it reaches only its own unit through a narrow scoped client (`getTenantLinkDb`) that may only add a request and its photos.
- The tenant page shows the company name, not its logo (the logo route needs sign-in).

Next: step 4, the Mac check of the whole maintenance flow, then close item 1.

### Maintenance step 4: tests and checks (18 December 2026)

Done:

- Checked every "done when" line against the tests and filled the gaps:
  - The finished order's expense now also shows in net income, and finance can still correct it; net income follows the correction (tests/e2e/maintenance.spec.ts).
  - Owners and agents do not see another owner's request or its photo; opening it is refused and logged; the manager sees it (new tests/e2e/maintenance-access.spec.ts).
  - Owners and finance read requests but have no buttons; calling the routes directly is refused and logged and nothing changes.
  - Company B is refused and logged on the unit's QR sheet.
- Fixed: three pages (request, contractor, QR sheet) recorded refused visits under a doubled name ("page:page:..."), so those refusals were logged but not under the name the other pages use. They now match.
- Full run: 298 unit tests and 216 end-to-end tests passed.

"Done when" for item 1, each with its test:

- Agent flow below the limit, expense on the property and in net income: maintenance.spec.ts.
- Above the limit only the manager approves: maintenance.spec.ts.
- Tenant link without sign-in, inbox, accept; wrong or replaced link shows nothing: maintenance-tenant.spec.ts.
- Late and over-price flags on the list and contractor pages: maintenance.spec.ts.
- Reviewers see nothing, owners only their own, company B refused and logged, phone never in the audit log: maintenance.spec.ts, maintenance-access.spec.ts, maintenance-tenant.spec.ts.

Mac check (18 December 2026): you ran all six steps on the Mac and they worked: the link and printed sheet, a report from your phone, the inbox and accept, the full work order to the expense, net income for finance, and the replaced link refused. **Item 1 is closed.**

Next: you choose the next backlog item. Left from the plan: 5 (compliance obligations), 10 (monthly snapshots and trends), 6 (comparing assets), 7 (improvement scenarios), 11 (short-term rental oversight), 12 (short-term operations), 8 (developers), 9 (waits for an approved integration route).

Open questions before the pilot (unchanged): co-owned land shares; the vacant property fee rate.

## After-pilot item 5: compliance obligations (scoped 18 December 2026)

Your decisions (18 December 2026):

- Document types are an editable list in settings, like maintenance job types. The seed adds examples you can change: Balady licence, Civil Defense safety certificate, building insurance, elevator certificate, fire system maintenance contract, building permit.
- A document belongs to a property or to one of its units. Each type says which.
- Each type has its own alert lead days, set by the manager.
- Each type says whether it expires. A type without expiry is valid once recorded and never alerts.
- Each type lists the property types (or, for unit-level types, the unit types) that must have it. A property or unit without a valid one shows as "missing".
- Access like maintenance: agents on their assigned properties and the manager on all record and renew; finance and owners read (owners their own only); reviewers see nothing.
- Renewing adds a new record; the old one stays as history, marked replaced. Nothing is deleted.
- Every record needs the document file (PDF or photo), checked from its content.
- Staff can mark "renewal applied for" with a date and note. The document still shows as due or expired, with the note, until the new one is recorded.
- Each record holds: type, property or unit, document number, issuing authority, issue date, expiry date, note and the file.
- Shown on a new compliance page (expired, due soon, missing, worst first), on each property and unit page, and as counts on the owner dashboard.

Working assumptions (to confirm):

- "Expired" means the expiry date has passed in Riyadh time; the expiry day itself is still valid. "Due soon" means within the type's lead days.
- "Missing" is checked only for approved properties, so properties still in the census do not fill the list.
- The issuing authority is free text on each record, prefilled from a default on the type.
- The seed's lead days and "must have" lists are examples only, marked as such, for you to set.
- The admin can also keep the document types in Settings, as with job types.

Plan:

1. Data and rules: document types (level, expires, lead days, required property or unit types), compliance documents with history and "renewal applied for", a new file kind, and the state rules (valid, due soon, expired, missing) with unit tests.
2. Screens: document types in settings (manager and admin); the compliance section on property and unit pages (add, renew, mark applied for); the compliance page; counts on the owner dashboard.
3. Tests and checks: Playwright for each role, another company's IDs, files and history, then the Mac.

Rough size: 16 to 24 hours.

Done when:

- The manager adds a document type with its level, expiry, lead days and the property or unit types that need it.
- An agent records a document with its file on an assigned property; it shows as valid, then as due soon inside the lead days, then as expired after the date.
- Renewing keeps the old record as history; "renewal applied for" shows its note while the document stays due or expired.
- A property or unit of a required type with no valid document shows as missing; a type without expiry never alerts.
- The compliance page lists expired, due soon and missing, worst first; the owner dashboard shows the counts for the owner's own properties.
- Reviewers see nothing; owners see only their own properties; another company's IDs are refused and logged; the file is served only through the attachments route.

### Compliance step 1: data and rules (18 December 2026)

You confirmed the five working assumptions above.

Done:

- New tables: document types (property or unit level, expires or not, lead days, default issuing authority, the property or unit types that must hold it, in use) and compliance documents (property, unit for unit-level types, number, authority, issue and expiry dates, note, "renewal applied for" date and note, and the newer record that replaced it). Both belong to a company, go through the scoped client, are audited and are never deleted.
- A new file kind for the scanned document. It is served only to roles that read compliance, and it is kept out of the property's general documents list.
- Rules with unit tests (src/lib/compliance/rules.ts): valid, due soon and expired by the type's lead days; types without expiry never alert; missing for approved properties and units of a required type with no current record; worst first.
- Permissions: owners, the manager, agents and finance read compliance; agents and the manager record and renew; the manager and the admin keep the document types. Reviewers see nothing.
- Seed: six example document types (Balady licence for shops, Civil Defense certificate, building insurance, elevator certificate, fire system maintenance contract, building permit with no expiry). Their lead days, authorities and required types are examples for you to set.
- Tests: 308 unit, 216 end-to-end passed.

Choices I made (tell me if you want them different):

- A current document that has expired shows as expired, not also as missing, so it is listed once.
- Order on the compliance list: expired (longest overdue first), then missing, then due soon (soonest first).
- An expiring type with a record that has no expiry date (possible only if a type is later switched to expiring) shows as due soon, so someone adds the date.
- Document number and issue date are optional; the expiry date is required when the type expires.
- Lead days can be set from 0 to 730.

Next: step 2, the screens.

### Compliance step 2: screens (18 December 2026)

Done:

- Compliance page (menu: الامتثال): three counts (expired, missing, due soon) and one list, worst first, with the property, unit, type, state and days left or overdue. A "renewal applied for" note shows under the type. The manager keeps the document types at the bottom of the same page.
- Settings page: the same document types panel, for the admin.
- Property page and unit page: a "licences and certificates" section. Each type shows its current record (expiry, number, issue date, authority, note, file), its state, and the earlier records under "earlier records". Agents and the manager can record a document, renew it (a new record and file; the old one stays as history) and mark "renewal applied for" with a date and note.
- Owner dashboard: one line in the "top actions" card, for example "الامتثال: 1 منتهية، 2 ناقصة، 1 قريبة الانتهاء", linking to the compliance page. It lists only counts above zero and is hidden when nothing needs attention, so the page still fits one 1366x768 screen.
- The file-saving code shared with maintenance moved to src/lib/storage/attach.ts, so both features store files the same way.
- Tests: new tests/e2e/compliance.spec.ts (manager adds a type, the land property shows as missing, agent records with date and file checks, renewal applied for, renewal clears the alert and keeps history, owner sees no forms, dashboard line). The role menu test now includes the compliance page. 308 unit and 220 end-to-end tests pass.

Choices I made (tell me if you want them different):

- A document type's level (property or unit) cannot change after it is created, so records never end up on the wrong level.
- A switched-off type stops alerting and is not counted as missing, but its records stay visible on the property.
- When a record has a date problem and no file, both errors show together.
- The "renewal applied for" button shows only while a document is due soon or expired.

Next: step 3, role and isolation tests (reviewers, other companies' IDs, files through the attachments route only), the full suite, then your Mac check.

### Compliance step 3: tests and checks (18 December 2026)

Done:

- New tests/e2e/compliance-access.spec.ts, checked against the "done when":
  - Reviewers: the compliance page is refused and logged, the property page has no compliance section, the files are refused, and direct calls are refused and logged.
  - Owners see only their own properties (a second owner's property and its file are refused); agents see only their assigned properties, and marking "applied for" on an unassigned one is refused and logged.
  - Owners and finance see the section with no forms; recording, renewing and marking applied for by direct call are refused and logged, and nothing changes.
  - Only the manager and the admin keep the document types; the same save sent by an agent, owner or finance user is refused and logged.
  - Company B: company A's property page, file, and the record, renew and applied-for calls are refused and logged; editing A's document type through B's own form is refused and logged, and A's type keeps its name.
- Fix found by these tests: opening another company's property page showed "access denied" but did not write it to the audit log. It now does, like the other pages.
- Tests: 308 unit and 225 end-to-end passed.

Covered by unit tests rather than browser tests: a document turning expired after its date, a type without expiry never alerting, and a unit of a required type (for example a shop without a Balady licence) showing as missing. The demo data shows the last one on A-BLD-001.

Next: your Mac check, then item 5 is closed.

Mac check (18 December 2026): you ran all five steps on the Mac and they worked: adding a document type, a due-soon document, renewal applied for and the renewal with history, the missing Balady licence on the shop unit, and the owner's dashboard line with no forms. **Item 5 is closed.**

Built so far from the after-pilot backlog: items 4, 2, 3, 1 and 5. Left: items 10, 6, 7, 11, 12, 8 and 9. Still open before the pilot: co-owned land shares, and the vacant property fee rate.

## After-pilot item 10: monthly snapshots and trends (scoping, 18 December 2026)

Your answers:

- Figures saved each month: collection (rent due, collected, collection rate), occupancy and arrears by age, value at risk by cause with the white land and vacant property fees, and net income and yield.
- Past months are frozen and never change; if a later correction would change a figure, the month shows a note.
- Filters: district, owner, property type and agent.
- No targets yet. Snapshots, trends, filters and drill-down first.
- History: the last 12 months are rebuilt from the records already in the system and marked as rebuilt.
- Drill-down: from a month's figure to the properties behind it as frozen, then to each property's payments as they stand today.
- Who sees it: owners (their own properties), the portfolio manager and finance. Agents and reviewers do not.
- Where: a new trends page in the Analysis menu. The overview page's 12-month collection chart switches to the frozen figures and links to it.

Working assumptions (to confirm):

1. Only approved properties are counted, as on the owner page.
2. A month's figures are as of its last day, Riyadh time. Collection counts the rent due in that month and what was collected on it; arrears, occupancy and value at risk are as they stood on the last day.
3. Freezing needs no new background service. The first time anyone opens the app after a month ends, the month is frozen before the page loads, so nothing entered after the month end slips into it.
4. Rebuilt months use the fee rates in force in each month (the rates already have effective dates) but today's market values and purchase prices, because the system keeps no history of values. They are labelled "rebuilt".
5. Net yield on the trend is over the 12 months ending with that month, matching the net income page. The "changed since" note is worked out when the trends page opens, by recalculating the month and comparing it with the frozen figures.

How it is stored: one frozen row per property per month, holding that month's figures and the property's district, owner, type and agent at the time, so filters show the month as it was.

Plan:

1. Data and calculation: the monthly snapshot table, the month-end calculation per property reusing the existing rules, freezing on first use after a month ends, rebuilding the last 12 months, and unit tests on a hand-checked month.
2. Screens: the trends page (charts per figure, filters, drill-down to properties then payments, the rebuilt label and the changed-since note), the menu item, and the overview chart switched to the frozen figures.
3. Tests and checks: Playwright for each role, another company's IDs, a correction after freezing showing the note and leaving the figure unchanged, then the Mac.

Rough size: 32 to 48 hours.

Done when:

- After a month ends, its figures are frozen once per property; a later payment or expense for that month leaves them unchanged and the month shows the note.
- The last 12 months are rebuilt on installation and labelled as rebuilt.
- The trends page shows collection, occupancy and arrears, value at risk and fees, and net income and yield month by month, filtered by district, owner, property type and agent.
- Clicking a month's figure lists the properties behind it as frozen; clicking a property shows its payments as they stand today.
- Owners see only their own properties, the manager and finance see the whole company; agents and reviewers are refused; another company's IDs are refused and logged.

### Item 10 step 1: data and calculation (18 December 2026)

You confirmed the five working assumptions above.

Done:

- New tables: frozen months (one per company and month, labelled rebuilt or not) and one frozen row per approved property per month. Each row holds rent due and collected in the month, units and units let, arrears by age, the white land and vacant property fees, money in and out in the month, net income over 12 months, market value and purchase price, plus the property's district, owner, type and agent at the time. Only the snapshot job can write these tables, and the snapshot job can write nothing else.
- Freezing (src/lib/snapshots): before any page, action or route of a signed-in user, any month that has ended is frozen for the whole company, whoever opens the app first. The first run rebuilds the last 12 months. On the seeded test data this took about a quarter of a second; afterwards the check costs about 1 ms per request. If freezing fails, the request still goes on and the next one tries again.
- The figures reuse the owner page and net income rules run for the month's last day.
- One fix in the shared rules: arrears on a past day now count a payment only from its collection date. Before, money collected later would have reduced an earlier month's arrears. Today's figures do not change, because a collection date cannot be in the future.
- Tests: 8 new unit tests on hand-checked months (which months to freeze, across the year end, a missed month labelled rebuilt, a payment collected after the month end, an overpaid instalment, expenses on the month's edges). 316 unit and 225 end-to-end tests pass.

Choices I made (tell me if you want them different):

- If nobody opens the app for a whole month, that month is frozen later and labelled rebuilt; only the month just ended counts as frozen on time.
- The frozen rows are not written one by one into the audit log (hundreds a month); each frozen month is.

Next: step 2, the trends page.

### Item 10 step 2: trends pages (18 December 2026)

You approved both step 1 choices and sent the design layout and look and feel guide (kept in docs/DESIGN-GUIDE.md).

Done:

- New permission "trends:read" for the owner, the portfolio manager and finance. New menu item الاتجاهات in the Analysis group.
- /trends: the latest 12 frozen months for the properties the user can see. Four headline figures for the latest month (collection rate, occupancy, value at risk, net yield on value), each with its change on the month before. Six charts by month: rent due and collected, occupancy, arrears by age, value at risk, income and expenses, net yield. A table by month under them. Rebuilt months are starred and labelled. Months where records were corrected after freezing show how many properties changed; the frozen figures stay as they were.
- Filters: district, owner, property type and agent, kept in the address so a filtered view can be bookmarked. A filter with fewer than two choices is hidden, so an owner sees no owner filter.
- /trends/2026-11: one month, property by property, with the filters carried over. /trends/2026-11/[property]: its frozen figures, the same month from today's records when they differ, and the rent payments due or collected in the month as they stand today.
- The overview chart now shows past months as frozen and this month to date, with a link to the trends page.
- From the guide, on these pages: 28 px headline figures with Western digits, the guide's muted ochre and crimson for arrears, thin borders, no decorative colour.
- docs/DESIGN-GAPS.md lists where the existing screens differ from the guide, for your approval before anything changes.
- Tests: 11 new unit tests (monthly sums, value at risk, yield on valued properties only, the corrected-after-freezing check, filters in the address). 5 new end-to-end tests (twelve months and six charts, a month's rows add up to its line, the type filter carries through, the overview chart matches the frozen months, an owner's view).

Next: step 3, tests with the wrong role and with another company's months, a correction after freezing that shows the note while the figure stays the same, then the Mac check.

Open questions: the two points at the end of docs/DESIGN-GAPS.md.

### Item 10 step 3: access tests (18 December 2026)

You chose: spread the demo over Riyadh, Jeddah and Dammam as a full multi-city change (now after-pilot item 13, to scope after this item), and keep halalas in amounts.

Done:

- tests/e2e/trends-access.spec.ts, 4 tests:
  - Agents, reviewers and the admin are refused on the trends page, a month page and a property page, and each refusal is logged.
  - The manager and finance see a property of another owner in the same company; the owner does not, and opening its page is refused and logged.
  - Company B's manager sees only B's properties; opening A's property pages, or a month that is not a month, is refused and logged.
  - A rent payment entered after a month was frozen: the month shows the corrected-after-freezing note and count, the property page shows the figure from today's records next to the frozen one, and the frozen figure (on screen and in the table) does not change.
- No new actions or routes in this item, so nothing else to test with forged requests.

Next: your Mac check of the trends pages, then scoping item 13 (several cities), one question at a time.

Mac check (18 December 2026): you confirmed the trends pages work on the Mac. Item 10 is closed. Next: scoping item 13 (several cities).

### Item 13 scope: several cities (18 December 2026)

Your answers:

1. Cities: all Saudi cities, preloaded.
2. A land plot in a city with no white land rates shows "no rates yet", is left out of fee totals, and is listed separately on the fees page.
3. The vacant property fee rate is set per city with the same rule; classification rules stay one set for the company.
4. Existing properties are all set to Riyadh in one step, recorded in the change history.
5. Map: a light map of the whole Kingdom plus street detail for chosen cities, starting with Riyadh, Jeddah and Dammam.

Working assumptions (please confirm or correct):

- A. The city list comes from the official list of Saudi cities and governorates, kept in our code with Arabic and English names and grouped by region. No outside service is called. The admin cannot edit it; a missing city is added in a code update.
- B. City is required for new properties. On the phone form, the agent's last city is filled in for the next property.
- C. In a spreadsheet import, a City column is optional; an empty cell is an error to fix in the preview, not a silent Riyadh.
- D. Frozen months get the city too, so the trends page can filter by city. Months already frozen are set to Riyadh with the properties.
- E. Jeddah and Dammam fee rates stay empty until you give me the official figures; the demo then shows their plots as "no rates yet".

Steps:

1. Data and rules: the city list, a city on each property and frozen month, fee rates per city (Riyadh keeps today's rates), "no rates yet" in the fee calculations, hand-checked unit tests.
2. Screens: city on the register, import and phone forms; city filters on the property list, trends and reports; fee settings per city; the fees page list of plots without rates; wording that no longer says Riyadh only; the demo spread over the three cities; the map (Kingdom light map plus city detail, served from our own server).
3. Tests with the wrong role and another company's IDs, then the Mac check.

### Item 13 step 1: data and rules (18 December 2026)

Done:

- City list in `src/lib/cities/list.ts`: the thirteen regions and their cities and governorates, Arabic and English names, kept in our code. Riyadh is the default.
- A `city` field on properties, fee settings and frozen months. The migration sets every existing property and frozen month to Riyadh and writes one change-history line per property ("city: empty to Riyadh").
- Fee settings are now kept per city. Today's values are Riyadh's. The same rate on the same date can be entered for two cities without one replacing the other.
- White land: an owner's land is added up per city, and each city uses its own rates and threshold. Land in Riyadh and land in Jeddah are never added together. A plot in a city with no white land values shows "no rates yet" and is left out of every total. Approval and missing data are still checked first.
- Vacant property fee: each building uses its own city's rate and legal period. A city with neither shows "no rates yet"; a city with only one of the two shows "settings not complete", as before.
- The fees page, the property page and the Excel export show the new status. The fees page keeps one block per owner and city; the screens that name the city come in step 2.
- Tests: `tests/unit/cities.test.ts` (city list, values per city, threshold per city, two owners apart, no rates yet, vacant per city), one new database test for two cities on the same date, and the older fee tests updated with the city.

Checks: type check, lint and 337 unit and database tests pass. Full browser suite: 234 passed.

Decided 18 December 2026: the white land threshold and the legal vacancy period stay per city, like the rates.

Next: step 2, the screens.

### Item 13 step 2: screens (18 and 19 December 2026)

Part 1, forms, filters and fee screens:

- Register form: a required city list, grouped by region. The land priority category list shows only the chosen city's categories; a city with no rates yet shows a note instead, and the server accepts only a category that has a rate in that city.
- Phone form: city is required for a new property and the agent's last city is filled in for the next one (kept on the phone). An existing property shows its current city.
- Import: an optional City column, read from Arabic or English names; an unknown name is translated on the mapping screen like other words. A file without the column takes a city chosen for the whole file on the mapping screen. An empty cell in the column is an error to fix, never a silent Riyadh.
- Property page shows the city; the property list has a city column.
- City filters on the property list, trends, fees, net income and classification. Only cities the user's records are in are offered; the totals follow the filter.
- Fees page: each owner block names its city and threshold; a separate list of plots in cities with no rates yet; the vacant fee table has a city column and its lead names the city whose values it shows.
- Fee settings: a city on every value; the in-force and history tables show the city.
- Plots in a city with no rates do not show the missing priority category as missing data, since no category can be chosen there.
- Tests: `tests/unit/import-city.test.ts`, the required-city schema test, trends filter test, `tests/e2e/cities.spec.ts` (no-rates list and totals, filters, fee value per city, category options), and older tests updated with a city.

Part 2, wording, demo and map:

- Login tagline and the overview map label no longer say Riyadh only.
- Demo: the showcase adds two plots, a warehouse and a building in Jeddah and Dammam. Their fee values stay empty until official figures are given, so they show as "no rates yet". The showcase now adds only the assets that are missing, so re-running it is safe.
- Map: `scripts/fetch-map.sh` now downloads a light Kingdom map (zoom 0 to 10) and one street-detail file for the chosen cities (Riyadh, Jeddah and Dammam by default, `MAP_CITIES` to change). Both maps draw the Kingdom file first and the city file on top. The older `riyadh.pmtiles` is still used when neither new file is there. The overview map starts on the whole Kingdom when no asset has a location.
- Tests: `tests/unit/map-files.test.ts` (file order, older-file fallback, allowed names, layer stacking), e2e map tests updated to the new files.

Mac check, 19 December 2026: update done, the new map works.

### Item 13 step 3: access tests (19 December 2026)

`tests/e2e/cities-access.spec.ts`, 7 tests:

- Fee values per city: an unknown city is refused; a listed city is saved with that city; manager, agent, reviewer, owner and finance are refused and logged; organization B's administrator writes only into B.
- A priority category without a rate in the asset's city is refused on the register form and on the phone form; an unknown city is refused on both. The same register form in Riyadh is accepted, so the refusal is the city.
- City filters: organization B is offered no city choice and sees none of A's records with `?city=jeddah` on the property list, fees, net income, classification and trends; an agent is not offered the city of an asset they are not assigned to and does not see it; refused roles stay refused with a city in the address, and it is logged; a city not on the list is ignored.

Full run: 348 unit tests and 246 browser tests pass. Item 13 (several cities) is done.

Next: the design gaps list (docs/DESIGN-GAPS.md) waits for your approval. Still open before the pilot: co-owned land shares and the vacant property fee rate. Jeddah and Dammam fee values wait for the official figures.

### Design gaps A: colours, corners, shadows, sizes, table rows (19 December 2026)

Approved: the whole design gaps list (A, B and C now, D scoped one item at a time).

- `src/app/globals.css`: deep teal-navy brand `#0D2B32` (hover `#17434D`, tint `#EBF1F2`); warm stone page, hairlines and table headers; slate ink; muted green, ochre and crimson status colours (the green, amber and red scales are remapped, so every status on every screen follows); 6 px cards, 4 px buttons, fields and badges; no card shadows and no button lift; page titles 24 px, card titles 18 px, figures 28 px; table rows 44 px with 12 px headers.
- Side menu and phone header on the brand colour; asset map pin in the brand colour.
- Quiet grey text kept at `#6B777B` for contrast (noted in DESIGN-GAPS.md).
- Full run: 246 browser tests pass, the owner page still fits one 1366 by 768 screen.

Next: B (Western digits, currency symbol, code font).

### Design gaps B: digits, currency, code font (19 December 2026)

- The two messages with Arabic-Indic digits now use Western digits.
- Amounts read "145,000.00 ر.س" in Arabic and "SAR 145,000.00" in English (halalas kept). On screen the new `Money` component (`src/components/money.tsx`) shows the symbol lighter than the figure; `formatSar` stays plain text for sentences, attributes and exports.
- IBM Plex Mono (one file, served from our server, licence beside it) for asset and unit codes in tables and lists and the Ejar number.
- Test helpers that read amounts from the screen now drop the symbol first (it contains a dot).
- Full run: 348 unit tests pass; the browser suite passes after the helper fix (the three tests it broke and two that had not run, rerun and passing).

Next: C (menu groups, menu footer, logo square, login).

### Design gaps C: menu, logo, login (19 December 2026)

- Menu in the guide's six groups, census pages under Assets and administration under Governance (your choice). 248 px wide, faint dividers, platform name at the bottom.
- Company logo, or the building mark, in a white 36 px square.
- Login rebuilt to the guide: 55/45 split, plot-grid panel with one value line, heading "تسجيل الدخول إلى محفظتك", 42 px fields; the old tagline, three points and skyline are removed (their messages too).
- Full run: 246 browser tests pass.

Next: D, one item at a time, scoping questions before any code.

### Design gaps D17: activity log (19 December 2026)

- Scoped with you: asset, lease, maintenance request, compliance document and arrears case; anyone who can open the record sees its log; a closed section at the bottom of each page, full asset history page kept.
- One shared query (`auditEntries` in src/lib/review/service.ts) reads the audit log only for ids already read through the user's scope, so a log never reaches past what the user may open. Loaders per record in src/lib/review/activity.ts; the timeline in src/components/review/activity-log.tsx.
- Labels and values now cover expenses, maintenance, compliance and cases: form labels, step and type names, contractor and document type names instead of ids, amounts with the currency symbol, Riyadh times.
- The full asset history now includes expenses too, and additions that recorded only an id (case contacts) are shown instead of dropped.
- Tests: 6 unit tests (labels, values, Riyadh stamp) and 7 browser tests (tests/e2e/activity-log.spec.ts): a real collection, case contact, cancellation and renewal-applied each appear in the right log with name, role and from/to values; the note and cancel reason stay hidden; owner and finance see the logs; the reviewer and admin are refused with no log; company B is refused and it is logged.

Next: D16 (side drawers), D18 (tenant tiles and ticket number), D19 (A5 QR sheet), D20 (PDF letterhead), each scoped first.

### Design gaps D16: side drawers (19 December 2026)

- Scoped with you: a read-only summary plus "open the full page"; every list that links to an asset, lease, expense or request, reports included; the summary contents as listed in DESIGN-GAPS.md.
- How it works: a click on a record link changes the address to `/peek/<kind>/<id>` without leaving the list; Next.js shows that address in a drawer over the list (a parallel route `@drawer` with an intercepting route). Opened directly or refreshed, the same address shows the summary as a plain page. Ctrl or middle click still opens the full page in a new tab.
- Summaries are read in src/lib/peek/summaries.ts through the user's scoped client; the drawer is src/components/peek/drawer.tsx; the content and its access check are src/components/peek/peek-content.tsx. Each summary uses the full page's permission, so expenses stay with owner, manager and finance.
- Lists wired: assets, overview cards, owner dashboard, lease lists, maintenance list and contractor page, unit page lease rows, asset page expenses, compliance, fees (white land and vacant), net income, classification, AI reading log, import duplicates.
- Tests: 4 browser tests (tests/e2e/drawer.spec.ts): the asset, lease, expense and request drawers open from their lists with the right fields, 520 px on the left in Arabic, close by Esc, button and back with the list's filters kept, and "open the full page" works; the wrong role (admin for assets and leases, reviewer and agent for expenses, reviewer for requests) and company B are refused for every kind, each refusal logged.

Next: D18 (tenant tiles and ticket number), D19 (A5 QR sheet), D20 (PDF letterhead), each scoped first. Mac check of D16 and D17 after the update.

### Design gaps D18: tenant report tiles and ticket number (19 December 2026)

- Scoped with you: six fixed tiles; the manager maps each tile to a job type once; ticket numbers per company per year on every request; optional reporter name; property named in the header.
- Data (migration 20261219100000_tenant_tiles_tickets): `TenantTile` (company, tile, job type), and on each request `ticketNumber`, `category` and `reporterName`. A database trigger numbers each new request from `TicketCounter` and keeps the number fixed afterwards; existing requests were numbered oldest first. The demo maps cleaning and other to "أخرى" and doors and structure to "نجارة".
- Tenant page (src/app/m/[token], src/components/maintenance/tenant-form.tsx): header card, tiles, photo thumbnails, name, phone, 48 px send button, confirmation with ticket, time and share or copy, platform footer. The logo comes from a new public route reached only through the unit's token (`/api/public/maintenance/[token]/logo`).
- Manager: "tenant report tiles" form on the maintenance page and in Settings (permission maintenance:setup).
- The ticket number shows on the maintenance list, the request page and the drawer; the request page also shows the tenant's tile and name (name only for roles that see the phone).
- Tests: tests/e2e/tenant-tiles.spec.ts (3 tests: a hidden tile disappears and is refused; numbers count up per company, run separately for company B and cannot be changed; agent, finance, owner and reviewer are refused and logged, and company B cannot point a tile at company A's job type), and tests/e2e/maintenance-tenant.spec.ts updated (tiles, name, thumbnail, ticket on the confirmation, list and request page, name kept out of the audit log).

### Property name field (19 December 2026)

- Your request: a name for each property. Decided with you: optional.
- `Asset.name` (migration 20261219110000_asset_name), up to 120 characters. Entered on the register form (create and edit) with a short hint, read from an import column headed "اسم العقار", "اسم الأصل", "property name" or "asset name", and compared on the import duplicates screen. Changes go through review and the audit log like any other field.
- Shown as the asset page title (code underneath), under the code in the assets tree, in the asset drawer, on the review page title, and in the tenant page header in place of "type in district". With no name, screens show the code as before.
- Demo data: the warehouse and the building of each company have names (مستودعات السلي, عمارة العليا); the land does not, to show the fallback.
- Tests: a register test (too long refused; the name shows on the page and in the tree; clearing it brings back the code), a unit test for the import column, and the drawer and tenant tests now expect the name.

### Design gaps D19: unit QR sheet (19 December 2026)

- Scoped with you: maintenance phone as a company setting; the full link in small type as the fallback; A5 and A4, per unit and for a whole property.
- Data (migration 20261219120000_maintenance_phone): `Organization.maintenancePhone`, optional. Set by the admin in Settings under company identity (action `updateMaintenancePhone`, permission settings:manage). Empty clears it.
- Sheet (src/components/maintenance/qr-sheet.tsx, styles under `.qr-sheet` in globals.css): the guide's A5 layout, scaled for A4. QR codes are now drawn at error correction H everywhere.
- Pages: the unit's sheet (`/assets/[id]/units/[unitId]/qr`, as before, now with the A5 / A4 switch) and a new property page (`/assets/[id]/qr`) that prints every linked unit, one per page, and counts the units it left out. Both need maintenance work (manager or the assigned agent).
- The English line on an Arabic sheet (and the Arabic line on an English one) needed the language settings to accept an explicit language; src/i18n/request.ts now does.
- Tests: tests/e2e/qr-sheet.spec.ts (3 tests: the admin's phone is checked, saved, printed and cleared; A5 and A4 sizes measured on screen and the paper size set for print; the property page prints the two linked units and counts the third; finance and company B are refused the property page and logged; every non-admin role is refused the phone action and logged; company B's admin changes only company B's phone), and tests/unit/qr-sheet.test.ts (paper size, level H, phone format).

### Design gaps D20: printed report letterhead, summary strip and footer (19 December 2026)

- Scoped with you: four figures of each report's own (list agreed before building, see DESIGN-GAPS.md item 20); reference made from the report code and the time, not stored.
- Still the browser's "Save as PDF": nothing new on the server. src/components/export/report-letterhead.tsx draws the letterhead and strip and adds the page rules; src/lib/export/letterhead.ts builds the reference and the footer rules (the user's name is escaped before it goes into the page rules). The fonts moved to src/app/fonts.ts so the footer uses Plex as well.
- All seven report pages carry it: dashboard, leases, fees, net income, classification, scorecards, census. Scorecards gained an "all agents" figure (src/lib/dashboard/scorecards.ts, `allAgents`), weighted by portfolio size.
- Tests: tests/e2e/export-pdf.spec.ts now covers all seven reports in print (letterhead with company, title, period, reference format, four figures, footer with issuer and page numbers, 16 mm margins, hidden on screen); tests/e2e/branding.spec.ts checks the logo in the letterhead and the plain company line on other pages; tests/unit/letterhead.test.ts (reference across midnight, escaping, footer sides, weighted figures).

Design gaps D are now all done (16 to 20). Next: your Mac check of D16 to D20 and the name field after the update (print one QR sheet on A5 and one on A4 and scan both; save one report as PDF and check the footer shows "page 1 of N" on every page). Still open before the pilot: co-owned land shares, the vacant property fee rate, and official Jeddah and Dammam fee values.

### Mac check: QR sheets and report letterhead (19 December 2026)

- You updated the Mac and confirmed the QR sheets (D19) and the printed report letterhead (D20) work there.
- Not yet confirmed on the Mac: D16 drawers, D17 activity log, D18 tenant tiles and ticket numbers, and the property name field.
- Still open before the pilot: co-owned land shares, the vacant property fee rate, and official Jeddah and Dammam fee values.

### Vacant property fee rate (19 December 2026)

- Searched for an announced rate: none found for vacant buildings. The "up to 10%" figure in the news is the new rate on undeveloped land.
- Possible conflict found: press reports on the Ministry's executive regulations say the vacant building fee is based on the building's fair market rental value, while the app multiplies the rate by its market value (decided 16 December 2026). The articles are behind a paywall, so this is not confirmed. The fee also applies only in zones the Ministry announces; none found yet for vacant buildings.
- Decided with you: keep the market value formula until you have the official text of the executive regulations. Nothing changed in the app; the rate stays an editable estimate (demo 0%).
- When the text arrives: match the base and rate exactly. If the base is annual rental value, add an "estimated annual rent" field per building, since a vacant building has no lease to read the rent from.

Open questions (before the pilot): official vacant fee regulation text (base, rate, zones), co-owned land shares, official Jeddah and Dammam fee values.

### Co-owned shares: decisions (19 December 2026)

Decided with you:

- Co-owners are always owners registered in the company. Any property type can be co-owned.
- Shares are entered as parts of a total, as on the deed (3 of 8); the parts add up exactly to the total; the percentage shows beside it.
- The owner already on the property stays its lead owner: their AI reading consent and classification rule apply to it, and agents pick them in the phone form and import. A property with no shares is 100% its lead owner's.
- A co-owner sees the whole property (units, leases, files, the other co-owners' names and shares); their dashboards and reports count only their share of the money.
- Split amounts: each part rounded down, the leftover halalas go one by one to the largest shares (ties by owner name), so parts always add up to the whole.
- White land fee on a co-owned plot: "co-ownership rule pending" (no fee, out of totals, never 0) until you confirm from the regulation how a co-owned plot counts toward the 5,000 m2 threshold.
- Plan: step 1 shares and access; step 2 money by share; step 3 white land and trends; step 4 tests and docs. Not yet: shares from Excel import or the phone form.

### Co-owned shares step 1: shares, co-owners form, access (19 December 2026)

Done:

- New table AssetShare (property, owner, parts) and a column on the property for the deed's total. Keyed by property and owner, so each change files under the property's history and review changes.
- Co-owners page (/assets/[id]/shares), for roles that edit properties: the total, the lead owner's row (always there), a row per co-owner with a running sum and the percentage. Refused when the parts do not add up to the total, when there is only one holder, when an owner appears twice, or when the owner is not in the company. An empty total gives the whole property back to the lead owner. Saving sends the property back to draft like any other edit.
- Property page: a co-owners panel (names, "3 of 8", percentage) and the lead owner labelled as such. The side drawer lists the co-owners too.
- Access: an owner account now sees properties it leads or holds a share of. Its owner record scope is unchanged, so a co-owner reads the other holders' names only (one helper, holderNames in scoped.ts), never their phone numbers or other properties.
- Tests: unit tests for the rules; e2e for saving, a wrong total, the audit entries, the co-owner's view and drawer, losing access when shares are removed, and the wrong role (owner, finance) and company B, by page and by direct action call, all refused and logged. Company B's owner cannot be added as a holder.

Known gap: on the history page an owner account sees "—" for another co-owner's name in old share entries; staff see the names. (Closed in step 4 for current holders.)

Next: step 2, money by share on the owner's dashboard, net income, arrears, fees and exports.

### Co-owned shares step 2: money by share (19 December 2026)

Done:

- One rule for splitting money (src/lib/shares/rules.ts, splitHalalas): each holder's part of an amount in halalas, rounded down, then the halalas left over go one at a time to the largest shares (ties by name). The parts always add up to the whole amount.
- A "share lens" (src/lib/shares/lens.ts) picked once per request: an owner account that holds shares gets its own share of each co-owned property; every other role gets the figures whole. Company-wide figures for staff are unchanged.
- Split by share for a co-owner: the owner page (value, amounts at risk), the portfolio overview (value, expected instalments), net income (value, purchase price, collected, expenses, so the yields stay right), classification (each ageing band, white land and vacant fees) and the vacant property fee. Each of these pages shows a short note that amounts on co-owned properties are the owner's share, and a "your share: 3 of 8" tag next to the property code. The Excel files of these reports carry the same split and the note.
- Kept whole on purpose: the property page and side drawer (they describe the property), and the lease and arrears lists (they describe what a tenant owes).
- Tests: unit tests for the split (rounding, ties, negative and very large amounts, the lens); e2e on a made-up building held 5 of 8 and 3 of 8, checked by hand: the co-owner sees 20,625.18 of 55,000.50 collected with the same yields, the note and tag on the page and the note and figures in the Excel file; the manager and finance see it whole with no note.

Next: step 3. The white land fee for co-owned land shows "co-ownership rule pending" with no fee until the threshold rule is confirmed, and the overview's frozen past months follow the share.

Open: the co-owned threshold rule (Abdulrahman is checking the regulation).

### Co-owned shares step 3: white land and past months (19 December 2026)

Done:

- White land fee on co-owned land: a plot with recorded shares shows "co-ownership rule pending". It has no fee, and it is left out of the lead owner's counted area and of every total, never shown as 0. The lead owner's group on the fees page notes how many co-owned plots were not counted, since the counted area may change once the rule is known. A new panel on the fees page lists the co-owned plots for every holder, with the viewer's share; a co-owner cannot read the lead owner's group, so this is where they see it. The property page and the Excel file show the same status.
- Past months by share: each frozen month now keeps the deed's shares as they stood when it was frozen (the total and the holders, in the order leftover halalas go to them; new columns on AssetMonth). An owner account sees its share of each co-owned property on the trends pages and the overview's past months, with a note and a share tag. A later change of shares does not change a frozen month. Staff see the months whole. "Changed since frozen" still compares whole figures.
- Months frozen before today have no shares recorded, so a co-owner does not see a co-owned property in those months; the lead owner sees them whole, as frozen. An owner account also no longer sees a past month of a property it neither owned nor held a share of in that month.
- Tests: unit tests for the pending status (counted area, threshold, totals) and for the frozen split (stored order, malformed data, who sees what, parts adding up). E2e: a co-owned plot of 6,000 m2 shows pending for the manager and the co-owner on the fees page, property page and Excel file; the month just ended is frozen again with a co-owned warehouse, the manager sees 10,000.01 whole, and the co-owner sees 3,750.00 (3 of 8) even after the shares change to 4 of 8.

Next: step 4, the final checks and design notes for co-owned shares, then the Mac check of steps 1 to 3.

Open: how co-owned land counts toward the white land threshold (Abdulrahman is checking the regulation); a month rebuilt later uses the shares at the time it is rebuilt.

### Co-owned shares step 4: checks and docs (19 December 2026)

Done:

- docs/co-owned-shares.md: the rules and five examples worked by hand (rounding with three holders and a tie, net income at 5 and 3 of 8, a net loss, white land on a co-owned plot, a past month after the shares change). tests/unit/shares-reference.test.ts checks every figure to the halala.
- History names: a co-owner now sees the names of the property's current lead owner and co-owners in its history and activity log (closes the step 1 known gap). Former co-owners still show as "—" to an owner account, since it sees only the current holders' names.
- Isolation: company B's owner and manager see nothing of a co-owned building on net income, classification, fees, the property page or the Excel file.
- docs/fee-check-white-land.md now says shares are recorded and co-owned land shows "rule pending".

Co-owned shares are complete (steps 1 to 4). Mac check to do: record shares on a property as the manager, then sign in as the co-owner and look at the owner page, net income, fees, trends and the property history.

Open before the pilot: how co-owned land counts toward the white land threshold; the official vacant fee text; the official Jeddah and Dammam fee values. Not yet: shares from the Excel import or the phone form.

### Mac check: co-owned shares (19 December 2026)

Abdulrahman updated the Mac and confirmed co-owned shares work there (steps 1 to 4): recording shares, the co-owner's view, money by share, white land "rule pending", trends and history.

Next: waiting on the open items before the pilot (co-owned land threshold rule, official vacant fee text, official Jeddah and Dammam fee values), or the next item from docs/AFTER-PILOT-PLAN.md.

### Item 6: decisions (19 December 2026)

Decided with you for comparing properties and decline alerts:

- Properties are compared with others of the same type, against the type's median.
- Figures compared: collection rate, occupancy, arrears, net income over twelve months and yield.
- A decline is the latest frozen month against the average of the three months before it. Thresholds: collection rate 10 points below; occupancy 10 points below; arrears 25% above and at least SAR 1,000 more; net income over twelve months 10% below. The yield has no alert of its own.
- Each threshold is a company setting with an effective date, kept like the fee values.
- Alerts appear in places that already exist: a list on the new comparison page and a line on the owner page. No email or SMS. The manager sees all; an owner sees only theirs, by share; finance sees the page and alerts, read only, as on the trends pages.
- My choice, open to change: whether an alert fires is decided on the whole property's figures; a co-owner sees the amounts as their share.
- Plan: step 1 thresholds and the rule; step 2 comparison page, alerts list and Excel; step 3 owner page line, role tests, docs and the Mac check.

### Item 6 step 1: thresholds and the decline rule (19 December 2026)

Done:

- New table DeclineThreshold: the five thresholds, each with an effective date and a note. A new value never overwrites the old one; saving the same threshold and date corrects it. Every existing company got the starting values (10 points, 10 points, 25%, SAR 1,000, 10%) from 1 January 2026, and so does every new company made by the first-admin command and the seed.
- Settings page (administrator only, like the fee values): today's thresholds, a form to add or correct one, and the history with in force, upcoming and replaced.
- The decline rule (src/lib/compare/decline.ts), pure and checked by hand. Details I settled, open to change:
  - "10 points below" means 10 or more: a drop of exactly 10 points raises the alert, 9.99 does not. The same for the percentages and the SAR 1,000.
  - A property needs all three months before the latest to be frozen; one with a shorter history raises nothing yet.
  - A month with nothing due has no collection rate and is left out of the average; if the latest month has nothing due, there is no collection alert.
  - Net income is checked only when its three-month average is above zero.
  - A threshold with no value in force raises no alert for its figure.
- Tests: 13 unit tests on the rule and the values in force, with each figure worked by hand; the first-admin test checks the five starting values; e2e for adding and correcting a future value and for the wrong roles and company B, refused and logged.

Next: step 2, the comparison page grouped by type against the type median, the list of decline alerts and its Excel file, with an owner seeing only their properties, by share.

### Item 6 step 2: comparison page, decline alerts, Excel (19 December 2026)

Done:

- New page "Compare properties" (/compare, in the menu under Trends), for the manager, finance (read only) and owners, like the trends pages. It reads the latest frozen month.
- Decline alerts at the top: each property and figure that fell past a threshold, with the latest month, the three-month average and the change. The thresholds used are those in force on the last day of that month.
- One table per property type: each property's collection rate, occupancy, arrears, net income over twelve months and yield on value, with the type's median at the top. A figure worse than the median shows in amber.
- Owner accounts: only their own properties, and the medians are taken over those properties. On a co-owned property the money is their share, by the shares frozen with the month, with the share tag and the note. Rates and yield are the same for every holder. Whether an alert fires is decided on the whole property.
- Excel file: a sheet of alerts and a sheet per type with the median row.
- Tests: 7 unit tests worked by hand (medians, worse than median, three months needed, the co-owner's amounts, a small share still getting the whole property's alert); e2e on a made-up co-owned building put into the last four frozen months: the manager and finance see two alerts (collection 100% to 80%, arrears 2,000 to 4,000 SAR), the co-owner sees 1,500 against 750 SAR, the Excel files match, and agent, reviewer, admin and company B see nothing.

Next: step 3, a decline line on the owner page, docs and the Mac check.

### Item 6 step 3: owner page line, tests, docs (19 December 2026)

Done:

- Owner page: a line "Decline alerts: N properties fell from their three-month average" beside the compliance line, shown only when there is an alert, leading to the comparison page. The manager sees the company's count; an owner sees their own.
- docs/compare-and-decline.md: where it shows, how each figure is worked out, the median, the alert rules, co-owned properties, and eight examples worked by hand, each checked by the unit tests.
- Tests: the compare spec now also checks the owner page line for the manager and the co-owner; the role menu test includes the new page for owner, manager and finance and refuses it for agent, reviewer and admin. Full e2e run: 277 passed, and the 3 menu checks that needed the new page passed after the update (13 of 13 on the rerun).

Item 6 is built (steps 1 to 3). Mac check to do: open Compare from the menu as the manager, look at the alerts and the type tables, download the Excel file, then sign in as an owner and look at the owner page line and the comparison. As the administrator, Settings shows the five decline thresholds.

Open before the pilot (unchanged): the co-owned land threshold rule, the official vacant fee text, the official Jeddah and Dammam fee values.

### Mac check: comparing properties and decline alerts (19 December 2026)

Abdulrahman updated the Mac and confirmed item 6 works there: the comparison page, the decline alerts, the Excel file, the owner page line and the thresholds in Settings.

Next: waiting on the open items before the pilot (co-owned land threshold rule, official vacant fee text, official Jeddah and Dammam fee values), or the next item from docs/AFTER-PILOT-PLAN.md.

### Item 7: decisions (19 December 2026)

Decided with you for improvement scenarios per property:

- Options compared against "keep as it is": lease better (fill vacant units, change rents, no works), renovate then lease (works cost and period with no income, then new rents and occupancy), and sell (sale price less selling costs). Developing land is left for later.
- Measures: both simple figures (net cash over 5 years, yield on value after the change, payback on any cost, no discounting) and net present value.
- Net present value uses a company discount rate kept in Settings with an effective date; starting value 8% a year, over 5 years.
- Government fees count: each option shows the white land or vacant property fee it keeps or avoids, from the fee settings. Co-owned land stays "rule pending" with no fee.
- "Keep as it is" starts from the leases in force today (assumed renewed at the same rent within the 5 years) less the last 12 months' expenses, less fees. The manager can override any figure.
- Sell: the manager enters the sale price and selling costs in each scenario; the market value on record is offered as the starting price.
- The portfolio manager creates and edits scenarios. The owner sees their own properties' scenarios (by share on co-owned ones) and can mark the option they prefer. Finance reads. Agents and reviewers see nothing.

Proposed plan (to confirm): step 1 the calculation, checked by hand, and the discount rate setting; step 2 scenarios on the property page (create, edit, compare side by side) and the owner's preferred option; step 3 a list of properties with scenarios, Excel, role and other-company tests, docs and the Mac check.

### Item 7 step 1: the scenario calculation and its settings (19 December 2026)

Rules confirmed with you before building: cash counted year by year and discounted at each year end; rents flat unless an increase is entered; keep as it is from today's leases with vacant units staying vacant, last 12 months' expenses each year, and today's fee; lease better with new rents and the month each unit is let, the vacant fee stopping once the building is no longer vacant; renovate with the works cost paid now, no rent during the works, expenses continuing; sell with the price less costs now and nothing after.

Done:

- New table ScenarioSetting: the discount rate and the scenario period, each with an effective date and its history, like the fee values. Every company got 8% a year and 5 years from 1 January 2026, and so does every new company. The period is a setting too (1 to 30 years), so it is not fixed in the code.
- Settings page (administrator only): today's values, a form to add or correct one, and the history.
- The calculation (src/lib/scenarios/calc.ts), pure: cash by year with rent, expenses, fee and one-off amounts; net cash; net present value; the settled yearly net and yield on value; and against keep as it is, the change in net cash and present value and the payback in months on a works cost.
- Tests: 12 unit tests with every figure worked by hand, among them a renovation that brings 45,000 SAR more cash over 5 years but 37,878.31 SAR less in present value, because its cost comes first, and pays back in 54 months; e2e for adding a future rate and for the wrong roles and company B, refused and logged.

Next: step 2, scenarios on the property page (the manager creates and edits them, the options side by side, the owner marks the option they prefer).

### Item 7 step 2: scenarios on the property page (19 December 2026)

Done:

- New tables Scenario and ScenarioChoice. A scenario belongs to one property and is one of: keep as it is (the starting point, at most one per property), lease better, renovate then lease, or sell. Amounts in riyals with two decimals; the unit plan (rent and the month each unit is let) is checked against the property's units when read. ScenarioChoice keeps each owner's preferred option.
- Permissions: scenario:read (owner, manager, finance), scenario:write (manager), scenario:prefer (owner). Agents, reviewers and the administrator see nothing. Both tables go through the scoped client, so another company's property or an owner's other properties are not found.
- The starting point comes from the records: the lease in force today on each unit, the last 12 months' expenses, today's vacant or white land fee, and the market value. The manager can change it ("Change the starting point") and return it to the records.
- Page "Improvement scenarios" (button on the property page): the starting point, buttons to add each kind of option, and a table with keep as it is and every option side by side: net cash over the period, change against keeping it, present value and its change, yield on market value, settled yearly net income, payback for a renovation, and cash by year. The manager edits and deletes options; an owner presses "I prefer this" and sees "Your choice"; the manager sees who prefers what.
- A co-owner sees every amount as their share (3 of 8 parts, for example); percentages and months stay the same.
- Forms: one per kind, with the units table prefilled from today's leases and the sale price from the market value. Wrong values are named per field (a rent without a month, a month outside 1 to 360, works months outside 0 to 360).
- Tests: 16 unit tests for the starting point, the fee rules and the form; e2e (5 tests) with a made-up co-owned building worked by hand: the manager adds, edits and deletes options and changes the starting point; the co-owner sees 3 of 8 and marks a preference; finance reads only; agent, reviewer, administrator and company B are refused and logged; the save, delete and prefer actions called directly by the wrong roles and by company B change nothing.

Next: step 3, a list of properties with scenarios, Excel, a rules document with worked examples, a full e2e run and the Mac check.

### Item 7 step 3: scenarios list, Excel and rules document (19 December 2026)

Done:

- New page "Scenarios" in the menu (overview group, after compare), for owner, manager and finance. One row per property that has options: how many options, the net cash of keeping it as it is, the option with the largest gain and that gain, and the owners' preferences. A co-owner sees their share. Properties with no options are left out.
- Excel export of the list (one row per option per property, with the owner, the measures and the payback), with the letterhead code SCEN. Co-owners get their share and the share note.
- docs/improvement-scenarios.md: the rules in plain language and eight worked examples, checked against the tests.
- Tests: e2e for the list and the Excel file (manager, co-owner share, finance, company B sees nothing), and /scenarios and /api/export/scenarios refused for agent, reviewer and administrator. The roles test now checks the new menu entry and page. Unit tests: 442 passed.

- Full e2e run: 286 passed, 1 failed, 1 did not run (10.2 minutes). The failure was in shares-trends (the frozen month row did not appear within 5 seconds). It passed on its own and in two runs with the specs before it (26 of 26 each time), and passed in both earlier full runs on the same code, so it is treated as a timing flake and watched.
- Checked on the Mac by you: scenarios work.

Next: the next after-pilot item. Left on the list: 11 (short-term rental statements), 12 (short-term operations), 8 (developers' post-handover) and 9 (online collection and Ejar, waiting for an approved route).

Open questions (unchanged): the co-owned land threshold rule, the official vacant fee text, the official Jeddah and Dammam fee values.

### Item 11 step 1: short-term units and the figures calculation (19 December 2026)

Rules agreed with you on 19 December 2026 (the rules document follows in step 4): units are marked short-term rather than a new property type; our own Excel template plus column matching, with readers per platform later once real files with names removed are available; one row per booking; commission from the statement and other costs as expenses.

Done:

- New tables ShortTermPeriod (when a unit is let by the night; at most one open period per unit) and Booking (platform, reference, check-in and check-out days, gross amount, commission, confirmed or cancelled; no guest names). The same platform and reference can only exist once, so an upload in step 2 replaces rather than doubles. Expenses can now name one unit (column only; the expense form gets the unit choice in step 3).
- Permissions: shortterm:read (owner, manager, finance) and shortterm:write (manager). Both tables go through the scoped client.
- The calculation (src/lib/shortterm/calc.ts): nights split across months, amount and commission shared by nights so the parts add up to the halala, cancelled bookings counting their amount in the check-in month with no nights, available nights from the periods, occupancy, average nightly rate, revenue per available night, net after commission and net income, totals over several units worked out from the sums, and the split by platform.
- Unit page: a "Short-term rental" section on apartment units and rest houses. The manager marks the unit short-term from a date and ends it on a date; earlier periods are listed. Owners and finance see the status only. A unit with a lease on or after the date cannot be marked, the lease form refuses dates that overlap a period, "Add lease" is hidden while a unit is short-term, and a period cannot end before nights already booked.
- Tests: 11 unit tests worked by hand (453 unit tests in all, passing); e2e (4 tests): start, end and restart with every refusal, the lease clash both ways, a shop refused, owner and finance read only, the action refused and logged for owner, finance, agent, reviewer and administrator, and company B changes nothing. The lease, roles and server-action specs still pass (27 of 27).

Noted for step 3: a short-term unit with no lease shows as vacant in the lease-based occupancy and could enter the vacant property fee; it will be taken out of those there.

Next: step 2, the template, upload, column matching, preview and confirm.

### Item 11 step 2: booking statements upload (19 December 2026)

Done:

- "Booking statements" page in the menu (manager only). It offers our Excel template (column names and a notes sheet, no example rows) and takes an Excel or CSV file. Any file works: known column names are matched in Arabic and English, the rest is matched by hand once and remembered for the company's next statement.
- Matching screen shows column names only, never cell contents, and leaves columns it does not need (guest name, phone) unread. Status words it does not know (for example "Canceled by guest") are asked once and remembered. A default platform can be set for files that have no platform column.
- Preview lists rejected rows with the reason (unknown property or unit, unit not short-term on those nights, check-out before check-in, nights not matching the dates, commission above the amount, overlap with another booking, a reference repeated in the file, unknown status, a currency other than riyals) and accepted rows as new, replace or unchanged. Hijri dates are converted.
- Confirm saves the bookings with a link to the upload; the same platform and reference replaces the earlier booking (recorded in the audit log), never counted twice. The uploaded file is deleted after confirm or cancel; only the counts and row outcomes are kept.
- Tests: 10 unit tests for matching and the preview rules (463 unit tests in all, passing). E2e (5 tests): template columns; a platform-style CSV matched, previewed and confirmed with a guest name column that reaches neither the database nor the audit log; our template replacing one booking, leaving one and adding one; cancel; the page and both routes refused for owner, finance, agent, reviewer and administrator, all three actions refused and logged, and company B's manager does not find the upload. Short-term and roles specs still pass (19 of 19 together).

Next: step 3, the short-term page (units by month, platform shares), Excel, links to net income and the frozen months, the unit choice on the expense form, and short-term units taken out of lease occupancy and the vacant fee.

### Item 11 step 3: short-term page, net income, frozen months, expenses, occupancy and fee (20 December 2026)

Done:

- "Short-term rentals" page in the Finance menu (owner, manager, finance). For a chosen month: available and booked nights, occupancy, average nightly rate, revenue per available night, revenue, commission, unit expenses and net income per unit and in total; revenue by platform with each platform's share; the last twelve months. Print and Excel (three sheets: units, platforms, months), the Excel for the month on screen. An owner sees the money of a co-owned property by share; nights and rates stay the property's own.
- Net income: short-term revenue after commission is added to rent collected, for the nights in the twelve months (a booking is shared by nights as across month ends). A "Short-term after commission" column appears when any property has some, on the page and in the Excel file.
- Frozen months: income in the month includes short-term revenue after commission, and the twelve-month net income follows the net income page. No new columns; detail stays on the short-term page.
- Expense form: on a property with short-term units, an expense can name one of those units or the whole property; a unit of another property is refused. The expenses table shows the unit. An expense counts for a unit on the short-term page only when it names the unit.
- A unit let by the night on the day is taken out of the lease occupancy counts (owner page, classification, frozen let-unit counts, agent scorecards), shows "Short-term rental" in the property's unit list, and counts as in use for the vacant property fee, so a building with one never owes it (my reading of "out of the vacant fee"; the other reading would let one vacant flat among nine short-term ones charge the whole building).
- Tests: 4 more unit tests (468 in all, passing). E2e: short-term report (7 tests: November figures worked by hand for manager, owner and finance, the December part of a stay crossing the month end, the Excel figures, other roles refused, company B sees nothing, net income with short-term, the frozen month's income equal to the page) and short-term effects (3 tests: fee due, then not once a unit is let by the night; expense unit choice and refusal; owner read only). Together with the dashboard, classification, fees, trends, export, roles and short-term specs: 84 of 84 passing.

Noted: e2e specs that sign in as company B's finance user must run before the sign-in spec, which changes that password; the new specs use company B's manager and owner instead.

Next: step 4, the rules document with worked examples, demo data, the full e2e run and the Mac check.

### Item 11 step 4: rules document, demo data and full run (20 December 2026)

Done:

- docs/short-term-rentals.md: where it shows, who does what, marking units, the statement file and its columns, every preview reason, replace-not-double, the figures with the November example worked by hand (two units, a stay crossing the month end, a cancelled booking kept as revenue, totals from sums, platform shares), rounding, owners with a share, net income and frozen months, expenses naming a unit, occupancy and the vacant fee, and what is not done.
- Demo data (demo profile only, on top of the seed): building A-BLD-005 in Hittin with three furnished apartments let by the night and one leased, and rest house A-RST-003 in Diriyah let by the night. Six months of invented bookings up to 30 days ahead on Airbnb, Gathern and Booking.com (higher rates on Thursday and Friday nights, every ninth stay cancelled with half kept), about 300 in all, and a monthly cleaning expense naming each unit. No guest names. Running it twice changes nothing.
- Full run: 307 of 307 e2e tests passing in one go; 468 unit tests passing; type check and lint clean.

Open questions:

- Vacant property fee: a short-term unit counts as in use (my reading). To confirm against the official fee text before the pilot.
- Still open from earlier: the co-owned land threshold rule, the official vacant fee text, and the official Jeddah and Dammam fee values.

Next: the Mac check (`./scripts/update.sh && ./scripts/up.sh --demo`, then Finance > Short-term rentals: A-BLD-005 and A-RST-003 for the last six months).

### Item 11: single-unit expenses (20 December 2026)

Your decision: on a property with only one unit, expenses left on the whole property count for that unit.

Done:

- The short-term page and its Excel file count such an expense for the unit when it is dated on a day the unit is short-term; earlier expenses stay with the property only. Properties with several units are unchanged. Net income and the frozen months were already counting these expenses for the property, so they do not change.
- docs/short-term-rentals.md updated with a worked example (rest house: 250.00 on the whole property plus 100.00 naming the unit = 350.00; 400.00 from before the period left out).
- Tests: 1 unit test (469 in all, passing); 1 e2e test for the example. The short-term, net income and sign-in specs pass together (20 of 20).

Next: the Mac check. **Checked on the Mac, 20 December 2026: short-term works.**

### Pilot preparation, without a client yet (20 December 2026)

Your choice: prepare everything that does not need a client. Plan in five parts: clean start, setup page, loading runbook, onboarding pack with a full-cycle test, and the open rules with the hosting question.

Done:

- Clean start (`scripts/clean-start.sh`, docs/LOCAL.md): empties the main copy for a real company, after a backup and only when nothing but demo accounts is in it, then creates the company's first admin with a one-time password. Tested on a real Docker stack: wrong arguments and a "no" answer change nothing; a second run is refused.
- Bug found by that test and fixed: `SEED_ON_EMPTY=false` never reached the database setup container, so demo data loaded into an empty database every time. compose.yaml now passes it, and `up.sh` says when real data mode is on.
- Setup page (Settings > "الإعداد قبل البيانات الحقيقية", admin only): what the company still has to set before real data, required (manager, reviewer, no demo accounts, a full fee set for at least one city, classification rules) and recommended (agent, finance, logo, case days, approval limit, job types, tenant tiles, document types, decline thresholds, scenario settings, AI threshold), each with a button to where it is set.
- The admin can now add users (one-time password shown once, handed over in person; an agent also gets an agent record under the same name) and stop or restore a user's sign-in. Users are never deleted. The real-stack test showed the admin had no way to add the manager and reviewer the setup page asks for.
- docs/PILOT.md: the order for loading a company's data (setup, owners and assets, documents and review, leases and money), the check after each stage and a backup after each.
- docs/OPEN-RULES.md: the four rules waiting for an official source, what the app does meanwhile and where each source goes in.
- Tests: 5 unit tests for the setup page (474 in all, passing). E2e: setup page, and adding and stopping users (7 tests: first sign-in forced to change the password, agent record, duplicate email, stop and restore, not your own account, other roles refused, company B's admin refused). Full run: 312 of 316 passed; the 4 failures were older tests that now see two forms per user row. After fixing them, those specs pass again (25 of 25, with the new spec and the vacant fee spec, which now clears frozen months before removing its buildings).

Next: the onboarding pack for the client's reviewer, with a browser test of the full cycle from field entry to the owner page. Then the hosting question.

Open questions: the four items in docs/OPEN-RULES.md.

### Settings for the manager and the owner (20 December 2026)

Your decision: the split I proposed. The manager changes the working rules; the owner sees them and changes nothing; fee values, the AI threshold, the company identity and users stay with the admin.

Done:

- Settings now appears in the menu for the manager and the owner. The page shows each section as a form to those who may change it and as a plain view to the others, with a line at the top saying what they can do.
- Manager: changes case days, the maintenance approval limit, job types and tenant tiles, document types, decline thresholds, scenario settings and classification rules. Sees fee values, the AI threshold, the logo and the maintenance phone.
- Owner: sees all of the above except the AI threshold, and only company-wide rules and their own (not a rule set for another owner). No forms, no edit links.
- Admin: unchanged; the setup page stays admin only.
- On the server: decline thresholds, scenario settings and classification rules now accept the manager (new permission settings:rules); the page opens with settings:read; every other action is as before.
- Tests: new e2e spec (5 tests: the manager's forms and views, the manager saving a threshold, a scenario setting and a rule, the owner's read-only view without another owner's rule, the owner refused on four actions called directly, company B's manager unable to change company A's rule). Older specs updated where the manager or owner was expected to be refused. Full run: 321 of 321 passing; 474 unit tests passing.

Next: your check on the Mac (sign in as the demo manager and the demo owner and open Settings), then the onboarding pack and the hosting question. **Checked on the Mac, 20 December 2026: settings works for the manager and the owner.**

### Where the pilot runs (20 December 2026)

Your decision: the pilot runs on the Mac for now (`./scripts/up.sh`, https://localhost, nightly backups to the host folder). The Oracle documents and scripts stay as they are for later.

Open question: how the client's other users (reviewer, agents on phones, owner) reach the Mac, since https://localhost answers only on the Mac itself.

### Office network for the pilot (20 December 2026)

Your decision: the client's users reach the Mac over the office Wi-Fi only; nothing is opened to the internet.

Done:

- `scripts/office-network.sh`: adds the Mac's network name (yourmac.local) and its current address to the HTTPS certificate and to the addresses allowed to sign in, restarts the web front and the app, and saves the certificate each device installs once into `office-certificate/` (not committed). `--off` goes back to this Mac only. Running it again is safe and keeps the same certificate, so devices do not install it twice.
- Fixed on the way: the list of addresses allowed to sign in was never passed to the app in Docker, so sign-in from any address other than https://localhost would have been refused. compose.yaml now passes it.
- `up.sh` prints the office address when it is on.
- docs/LOCAL.md "Office network": the command, installing the certificate on iPhone, Android, Mac and Windows, keeping the Mac awake, a fixed address from the router, no guest Wi-Fi, the phone form offline outside the office, and no tenant QR links during this pilot. docs/PILOT.md stage 0 now includes it.
- Checked on a real Docker stack here, with a stand-in name: the certificate is valid for the office name; sign-in from the office address is accepted and from a foreign address refused (403); on a phone-sized browser through the office address, the admin signed in, changed the one-time password, opened the setup page and saved a setting; `--off` stops the office name and keeps https://localhost working with the same certificate.

Not checked here: a real iPhone or Android phone installing the certificate, and macOS's own name and address lookups (this machine is Linux). That is your check on the Mac.

Next: your Mac check of the office network, then the Arabic onboarding guide for the client's reviewer and the full-cycle browser test. **Checked on the Mac and an iPhone, 20 December 2026: the office network works.**

### Onboarding pack and full-cycle test (20 December 2026)

Done:

- Browser test of the whole cycle (tests/e2e/full-cycle.spec.ts): an agent on a phone-sized screen enters a new land plot with its deed image; it waits for review with its file attached; the manager sees its fee as awaiting approval; the reviewer approves it from the queue; the owner then sees the plot in the asset tree, its fee due on the fees page (SAR 300,000.00) and the same fee on the plot page; the change history names both the agent and the reviewer. The test gives agent A a default reviewer first, as the admin does on the agents page, and puts the old value back after. Passing, together with the intake, review and fee specs.
- Arabic guide for the client's reviewer (docs/client/pilot/reviewer-guide.md): the office Wi-Fi, installing the certificate on each kind of device, first sign-in and the new password, how assets reach the queue, what to check against the deed and lease, the AI reading marks, approve, return with a clear reason (with examples), correcting directly, the messages that can appear, working rules, and a first-week plan. Every label matches the screens. Linked from docs/PILOT.md stage 3 and docs/client/README.md.
- docs/PILOT.md stage 3 said nobody approves their own change. The code blocks only the portfolio manager from approving a change they made; a reviewer may correct a pending asset and then approve it. The document now says what the code does.

Seen on the way: one test in review.spec (the change history shows a lease change) relies on the leases spec having run first, so it fails when review.spec runs alone. It passes in the full run. Not changed.

Next: your read of the reviewer guide (wording, and whether the reviewer may approve their own corrections or must leave that to someone else). Then the hosting question.

**Decision, 20 December 2026:** the reviewer may approve an asset they corrected themselves. Only the portfolio manager needs someone else to approve their own change. The app and the reviewer guide already work this way; nothing changed. Still to come: your read of the guide's wording, then the hosting question.

### Hosting for the pilot and after (20 December 2026)

Your decisions: the whole pilot stays on the Mac over the office Wi-Fi; the move to Oracle in Riyadh comes after the pilot, once the client signs on. The client materials state both stages.

Done:

- The three demo scripts, the trust slide and its notes in the three decks, and the three pilot offers now say: during the pilot the data stays on a device on the office network and cannot be reached from the internet; after the pilot it moves to a data centre in Riyadh; nightly tested backups in both. Before, they said only that hosting in Riyadh was the plan.
- Decks and offers rebuilt from docs/client/source; the decks pass the file checks and the trust slide was checked as an image for fit.
- docs/PILOT.md stage 0 records when the move to Oracle happens.

Pilot preparation without a client is now complete: clean start, setup page, user management, loading runbook, open rules list, office network, reviewer guide, full-cycle test and the hosting wording.

Next: waiting for a client. Open questions: the four rules in docs/OPEN-RULES.md.

### Review and debugging of the pilot path (20 December 2026)

Your request: review and debug the whole pilot path. Three independent reviews (scripts and backups; permissions and isolation; intake, review, fees, leases, uploads), each finding checked against the code before any change.

No way was found for one company to see another's data, or for a role to do what it may not.

Fixed:

- Imported assets could not be approved by anyone. They arrive with no reviewer, a reviewer sees only their own assets, and the manager cannot approve what they imported. Your decision: an asset with no reviewer takes its agent's reviewer. It happens when the manager assigns the agent, and also when an agent's reviewer is set afterwards, so the order does not matter. A reviewer already on an asset is kept.
- A phone entry could lose files. If saving stopped half way, the retry was told "arrived" and the phone dropped its copies. An entry now counts as arrived only when the asset and every file are saved (new column Submission.completedAt). A retry finishes what is missing and repeats nothing; while an earlier try may still be running, the phone is told to wait. A half-made new asset no longer comes back as "duplicate code".
- One failing entry held up every later entry on the phone. Sending now stops only with no connection or no sign-in.
- clean-start treated a database it could not read as empty, skipping the real-data check and the backup. It now stops and changes nothing.
- A real restore dropped the live database with no copy. It now saves it first as backups/before-restore-<time>.dump, stops on any restore error, brings an older backup's tables up to date with the current code, and restarts the backup container so nightly file backups follow the restored folder.
- The nightly backup used one long sleep, which stands still while the Mac sleeps, so backups drifted to every two or three days. It now checks every ten minutes.
- update.sh deleted the restore safety copies (storage.before-restore-*) and the office certificate folder. Both are now kept.
- "--off" did not close the platform to other devices: it only removed the office name. The platform now listens on this Mac only unless office access is on (BIND_ADDRESS). A setup with office access already on keeps it after an update; the Oracle script sets it for the server.
- The audit log recorded only the id when a record was created with a narrow result (new users, phone entries, uploads). It now records what was written.
- The map route could be asked for a whole large file at once and hold it in memory. Replies are capped at 16 MB.
- Land priority categories for a rate starting today were not offered between midnight and 03:00 Riyadh time.
- Oracle only: an empty TLS_DIRECTIVE was read as "not set". Documentation: how to name another user for the AI reading check after a clean start; the runbook said imports land as drafts (they go to the review queue).
- Tests: the review history test no longer needs the lease tests to have run first (the check moved to where the lease is made); the co-owner trends test no longer fails when the page loads while a month is being frozen.

Checked: 474 unit tests; full browser run 325 of 325 (4 new: reviewer follows the agent in both orders, and a half-saved entry finished on retry); review tests alone 7 of 7. On a real Docker stack: an update keeps office access on; "--off" refuses a connection by address and https://localhost still answers; a real restore of a backup older than today's table change kept a safety copy (which itself passes the restore test), brought the tables up to date and came back up. With a stand-in for Docker: clean-start stops in both failure cases and removes nothing; the backup timing in five cases.

Not fixed, for your decision or a check on the Mac:

1. Month freeze: the month record is written before its rows, so a page loading in that moment on the first day shows the month empty until reloaded.
2. A phone entry with only a photo on an approved asset sends the asset back to review, out of the totals. Intended?
3. An agent can change the co-owner shares of an asset assigned to them. Intended?
4. Sign-in limit (5 tries a minute): behind Docker Desktop every device may count as one address, so the office could share one limit. To check on the Mac with two devices.
5. The tenant's maintenance page shows the asset name.
6. Whoever resets a password can sign in as that user; only the reset is in the audit log.
7. Narrow timing gaps, none seen in practice: a correction landing just after an approval; approval before the AI reading finishes skips the marks; a lease edit against a collection at the same moment; two admins stopping each other.
8. Smaller: adding a user can leave an agent record if the user step fails; "email taken" tells an admin that an address exists in another company; a user can change their own display name with no audit entry; a database error message in the server log could carry form values.
9. update.sh follows the working branch, not a release. A custom storage or backup folder placed inside the project folder is not protected from an update (the default ones are).

Next: your update on the Mac and a check (below), then your answers on items 1 to 6.

### The six open items fixed (20 December 2026)

Your request: "fix all", meaning items 1 to 6 above.

1. Month freeze. A month now carries a "ready" mark, set only after all its rows are written. Until then nobody sees the month or any of its rows (enforced in the scoped client, so no page can forget). A second request arriving meanwhile waits for the first, up to 20 seconds. A month left unfinished for more than 2 minutes (the server stopped mid-way) is removed and frozen again by the next request. New column SnapshotMonth.ready; months frozen before are marked ready by the migration.
2. Photo-only phone entry. An entry on an approved asset that changes no value (photos alone, or values equal to those on record) attaches its files and leaves the asset approved and in the totals. This follows the existing review rule "uploading a file changes nothing". Any changed value still sends the asset to review. Assets that are draft, returned or waiting behave as before. Known small gap: the phone still labels such an entry "Sent for review".
3. Co-owner shares. Only the portfolio manager records them now (new permission asset:shares). Reason: a share lets that owner see the whole property, so it is an access decision like assigning agents. This replaces the 19 December wording "roles that edit properties"; docs/co-owned-shares.md is updated. Say so if agents should keep it.
4. Sign-in limit. Now per account: after 5 failed tries in a minute that account waits, from any address. The limit per address is raised to 30 a minute (AUTH_SIGNIN_ADDRESS_RATE_MAX), so an office that reaches the server as one address no longer shares 5 tries. Trade-off to know: someone who knows a user's email can keep that account waiting by failing on purpose; inside the office network this is a small risk.
5. Tenant page. It shows the property's type and district and the unit, never the property's name (a name often carries the owner's).
6. Password reset. The reset cannot be made impossible to misuse while the admin hands over a temporary password, so the fix is that misuse shows: every sign-in with a temporary password is marked in the audit log, and the change-password page shows the account's holder when the password was reset, the previous sign-in, and a red line if the temporary password was already used before them, with "tell the portfolio manager".

Checked: 476 unit and integration tests (2 new: a month being written is hidden from readers and visible to the job; photos alone leave an approved asset approved). Browser tests extended: an abandoned month claim is replaced on first load; agents and reviewers are refused on shares; the account limit holds from another address while a colleague on the same address signs in; the temporary sign-in mark and the warning on second use; the tenant page without the name. Full browser run: 325 of 325. tsc and eslint clean.

Still open: items 7 to 9 above, and the phone label in item 2.

Next: your update on the Mac. The update adds one column by itself. Then check: (a) from the iPhone on office Wi-Fi, sign in; (b) assign an agent to an asset with no reviewer and see it in the reviewer's queue; (c) reset a test user's password and read the lines on the change-password page.

Confirmed on the Mac (20 December 2026): update done, and all three checks work (iPhone sign-in over office Wi-Fi, the reviewer following the agent, the lines on the change-password page).

### Phone label and the smaller items (20 December 2026)

Your request: the phone label and item 8 together.

- Phone label. An entry that only added files to an approved asset now shows "Files added to the asset" on the phone, not "Sent for review". The server tells the phone which it was, also on a retry.
- User add. If adding a user fails part way, neither a user who cannot sign in nor an agent record with no user is left. Not tested by a browser test (the failure cannot be caused from the screen); read and type-checked only.
- "Email taken". An address used in the same company is still named as taken. One used in another company gets "This email cannot be used", so the message does not confirm who else is on the platform. Same on the owner access form.
- Name change. The sign-in service's own "update user" call is refused: it let a user change their own name with no audit entry and has no screen. Found on the way: a password changed by calling the sign-in service directly was not logged and did not clear "must change password". The log entry and the mark now happen inside the sign-in service, so both ways are covered.
- Server log. A database error leaving an action or a route keeps its kind, code, table and place in our code, and drops the library's message, which can quote form values. The monthly snapshot's failure line is cleaned the same way.

Checked: 478 unit and integration tests (2 new on the cleaned error). Full browser run: 328 of 328 (3 new: photos alone told as not sent to review, the name change refused, a direct password change logged). tsc and eslint clean.

Also noted, no code: your questions on live booking feeds and on features beyond the rules are in docs/DIRECTION.md as after-pilot items 14 to 20. Each needs an outside service or sends data out, so each is your decision.

Still open from the review: item 7 (four narrow timing gaps) and item 9 (update.sh follows the working branch; custom folders inside the project folder).

Next: your update on the Mac, then a separate build branch for the after-pilot features, as you asked, and your choice of the first feature.

### Side menu groups fold (20 December 2026)

Your request: make the side menu's sub-items collapsible into the main headings.

- Each group heading is now a button with an arrow. The group of the page you are on starts open and the others folded. What you open or fold is kept on that device. Going to a page in a folded group opens it. A folded group that holds the current page shows a dot beside its name.
- Same on the phone drawer. No new wording was needed.

Checked: the 8 browser spec files that use the menu, 30 of 30 (1 new: folding, keeping the choice, opening on navigation), and screenshots in Arabic at 1366 by 768. The full run was not repeated for this change alone.

Branches: the pilot stays on claude/confident-einstein-didvl7. After-pilot features are built on claude/after-pilot-build, started from this point, so the pilot copy you show around does not change under you. Pilot fixes go to the pilot branch first and are then brought into the build branch.

Next: your update on the Mac and a look at the menu, then your choice of the first after-pilot feature (docs/DIRECTION.md items 14 to 20, or an earlier one).

Confirmed on the Mac (20 December 2026): the update succeeded.

### Build branch: live booking feed, access research (20 December 2026)

Your request: start with the live booking feed (DIRECTION item 14), for all the apps used in Saudi Arabia. Work is on claude/after-pilot-build. No code yet; this is what access each app grants, from public sources only. Nothing here was confirmed with an app or a provider directly.

Apps found: Airbnb, Booking.com, Gathern, Agoda, Expedia, Almosafer, Mubeet, Darz, Qotoon.

- Airbnb: its API is by invitation only and is reported as not accepting new requests.
- Booking.com: reported as pausing new connectivity providers until further notice.
- Gathern and the other Saudi apps: no public API found. One Saudi management system (StayHub) lists a Gathern link, shown as live on one page and "coming soon" on another.

So a direct link from our platform to the apps is not open to us today. Three routes remain:

1. A channel manager's API (for example Channex: about USD 130 a month plus USD 0.50 per unit; Airbnb, Booking.com, Expedia, Agoda; Gathern not confirmed). Bookings with money, near live. A paid outside service outside the Kingdom that would handle guest data.
2. The API of the management system a client already uses (Hostaway, Guesty, StayHub and others). Depends on each client; nothing to build until a client names one.
3. Calendar links (iCal) that the apps give each host. Free, no partnership, refreshed every few hours. Dates only: live occupancy, no amounts and no guest data. Money still comes from the monthly statement. Whether Gathern gives such a link is not confirmed.

Open question for you: which route to build first.

### Build branch: booking calendars from the apps' calendar links (20 December 2026)

Your choice: calendar links first (route 3). Built on claude/after-pilot-build; the pilot branch is unchanged. Rules and limits are in docs/booking-calendars.md.

The idea: each booking app gives a host a calendar link for a listing. The manager pastes it against a short-term unit, the platform downloads it every few hours and shows the nights the apps count as taken. Dates only: no prices, no guest names. Income and the official occupancy figure still come from the monthly statement.

- New page "Booking calendars" (/short-term/calendar) under Finance: units with a calendar, nights taken in the next 30 days, possible double bookings, the current and coming nights per unit and app, and the links with their last read and state.
- The manager adds and removes links and can read one now. Owner and finance read only and never see the links. Agent, reviewer and administrator are refused.
- A link must be https and on a listed app (Airbnb, Booking.com, Gathern, Agoda, Expedia, Vrbo, Almosafer). The server refuses anything else, re-checks every redirect and never fetches an address inside the machine or the office network.
- The link is treated as a secret: hidden in part on screen, masked in the audit log. Entry titles and notes are read once to tell booked from closed and then dropped.
- Two new tables (calendar links, calendar nights) with one migration. Three settings in .env.example: CALENDAR_REFRESH_MINUTES (180), CALENDAR_ALLOWED_HOSTS, CALENDAR_SOURCE.
- The demo shows invented calendars and downloads nothing (CALENDAR_SOURCE=sample); its data has sample links, with one night booked twice so the alert shows.

Choices I made that you may want changed:

1. Calendar nights stay separate from the statement figures. Nothing on /short-term, net income or the frozen months changes.
2. Only a unit let by the night now can take a link; at most 8 links per unit.
3. A possible double booking is counted only when two apps both say "booked". Closed days are left out, since apps that copy each other's calendars show bookings that way. Booking.com shows its own bookings as closed days, so a clash between Booking.com and another app can be missed.
4. Links are read when someone opens the page and the last read is older than the interval, not on a timer.

Checked: 499 unit and integration tests (21 new). Full browser run: 328 passed and 3 failed; the 3 were the menu test's expected lists, which lacked the new entry. After adding it, the menu and calendar files passed 13 of 13; the full run was not repeated after that one-line test change. tsc and eslint clean. Arabic screenshot at 1366 wide looked right.

Not checked: a real link from any app. This container cannot reach the apps, so the real download path (redirects, timeouts, size limit) is covered by unit tests of its checks only, not by a live read. Gathern's link is still unconfirmed.

Next: your update on the Mac from the build branch, then one real Airbnb or Booking.com calendar link pasted on the main app to see a live read. Open question: does a Gathern host get a calendar link.

### A second folder on the Mac for the build branch (20 December 2026)

Your request: keep the Mac's pilot copy on the pilot branch and set up a second folder for the build branch.

- New script scripts/build-copy.sh, on the build branch. Run once in a new folder, it writes that folder's own settings and starts it: its own database and uploads, address https://localhost:8443, its own image name and sign-in cookie. The pilot folder, its database and https://localhost are not touched. Steps are in docs/LOCAL.md under "A second copy for the build branch".
- To let two copies run together, compose.yaml takes the ports and the image name from .env (defaults unchanged), the sign-in service takes an optional cookie prefix, and update.sh follows the branch named in the folder's .env (default: the pilot branch) and checks the folder's own address.
- These changes are on the build branch only. The pilot branch's files are as they were.

Checked here: the script run twice in a scratch folder (second run refuses), the settings it writes, and the resulting compose configuration (ports 8080 and 8443, images tagged "build", project name from the folder). Sign-in with the separate cookie: the menu and sign-in browser file, 11 of 11. tsc clean.

Not checked: the script on the Mac itself, two copies running side by side under Docker, and Safari with the second address. This container has no Docker service to start the stack.

Next: run the one command from docs/LOCAL.md on the Mac and tell me what it prints.

Confirmed on the Mac (20 December 2026): the second copy runs from its own folder and the booking calendars show. Still not checked: a live read of a real link from an app, and whether Gathern gives hosts a calendar link.

### Build branch: review as a buyer sees it (27 December 2026)

Your request: review the app and fix the weakest parts. You chose the lens "what a buyer sees". I photographed 28 screens in Arabic with the demo portfolio (manager and owner on a laptop, agent and owner on a phone) and fixed the four weakest.

1. Owner page on a phone: it scrolled sideways and the greeting was cut off, because the causes list and the header had fixed widths. The header now wraps, each cause puts its bar under its label on a narrow screen, and the top actions table shows property, status and amount (rank and proposed action stay on wider screens). The laptop layout is unchanged.
2. Reports page: it was one sentence about project phases. It now lists each report the signed-in role may open, what it shows, a link to its page and its Excel file. No new permission: a row appears only when the role may open that report's page, and the download still goes through the existing export route and its checks.
3. Wording: the census page's lead also named a project phase. It now says what the page shows.
4. Scenarios page was empty in the demo. The showcase data now adds invented options on three properties (sell the costliest white land, let or renovate empty units) and one owner choice. Demo data only; the seed and the tests do not use it.

Also: a property code no longer breaks across lines at its hyphens, anywhere.

Reference used: the public Impeccable design skill (Apache 2.0), read for its checklist only. It is not installed in the repository and none of its scripts were run.

Seen and left: the overview map shows no base map here (this container has only the test map files; the Mac has the real ones); the trends charts mark every rebuilt month with a star, which is busy; the review queue and agent cards look thin on a small demo.

Checked: tsc and eslint clean; 499 unit and integration tests; new browser file tests/e2e/reports-index.spec.ts (7 tests: rows per role, each page opens, each Excel downloads, three roles refused, no sideways scroll on a phone) with the menu file, 18 of 18. Full browser run after the changes: 338 of 338. Before and after screenshots compared at 1366 wide and on an iPhone 13 size.

Next: update the second copy on the Mac and look at the owner page on your iPhone, the Reports page and the Scenarios page.

### Build branch: Impeccable design skill added (27 December 2026)

Your request: install Impeccable on the build branch so the `/impeccable` command works.

- Added `.claude/skills/impeccable` (the skill, its reference pages and launcher scripts) and five helper agent files under `.claude/agents`, copied from the public project at commit 6e77654, version 4.13.21, Apache 2.0, with its LICENSE and NOTICE beside it. Build branch only. It is a tool for the coding assistant; nothing in it is part of the app, and it is left out of the Docker image, formatting and lint.
- Not added: the project's hook settings, which would run its checker after every file edit and at the start and end of every session.
- To know before using it: the launcher script is not the whole tool. On first use it downloads a ready-built program (the "engine") from the project's GitHub releases into `~/.impeccable` on the machine it runs on, and checks it against a recorded checksum. That program cannot be read as source here. Some commands also fetch fonts from Google; our rule of no external font CDNs in the app still stands, so fonts it suggests must be self-hosted or declined.
- The command appears in a new session opened on this branch. It was run later the same day; see the next entry.

### Build branch: Impeccable critique of the owner page, and its fixes (27 December 2026)

Your requests: "run it", "run critique on the owner page", then your answers (fix the 4 major ones, show two figures, include the app-wide items), then "more fixes".

What the critique was. Two separate reviews of `/dashboard`, as the tool's method requires: a design review from screenshots, code and the live page, and a set of measurements (the tool's detector, contrast, tap sizes, keyboard order, reduced motion). Score 22 of 40, 36 findings: 4 major, 19 minor, 13 polish. The tool's own save step was not used, because I could not confirm it keeps the report on this machine; the findings are in the session, not in the repository.

Decided by you:

- The owner page leads with two figures, arrears due and expected yearly fees, and no combined total. Recorded in `src/lib/dashboard/owner.ts`. The Excel file and the classification ranking still use the sum (value at risk); only the headline changed.

Fixed, first batch (the 4 major findings and the app-wide items):

- Action rows name the property (its name, or type and district when it has none) with the code beside it.
- On a phone each row shows its proposed action under the name.
- The drawer opened from a row has a "why it is on the action list" block: status, proposed action and the amounts at risk. Only roles with `reports:read` get it (owner, manager, finance); checked on the server.
- App-wide: a loading placeholder and an Arabic error page with "try again" for every signed-in page, a "skip to content" link as the first Tab stop, the folded phone menu is out of the keyboard's reach, the focus ring in the dark menu is light and no longer clipped, and the menu footer text is darker.

Fixed, second batch:

- Wording: "أهم الإجراءات" (no fixed ten), "الوثائق: 32 ناقصة", decline alerts say the indicators fell, type tiles use Arabic singular, dual and plural.
- A "كيف تُحسب؟" note under the causes explains the two figures and that they are not added.
- Links that stand alone are underlined and 44 px tall on touch screens; the export buttons move to the foot of the page on a phone.
- The table is named, its columns are marked for screen readers, very small bars keep a minimum width, the owner column folds under the name on phones, and rows no longer light up when only the name is a link.
- Empty states: a new portfolio is told that figures appear after approval, with a link; a portfolio with nothing at risk gets a plain all-clear.
- Contrast: the zero amounts and the rest-house line now pass 4.5:1.

Something to know about the loading placeholder. Pages now arrive in two steps (frame first, then content). Three older tests that change a form field in the browser straight after opening a page began to fail, because the change was overwritten when the form came alive. They now wait for that moment (`hydrated` in tests/support/e2e.ts). The server refused nothing wrongly; this was test timing. A side effect not tested: a page that reports "not found" after the frame has been sent answers with status 200 instead of 404, as the Next.js documentation describes.

Checks: tsc and eslint clean; vitest 499 of 499; full browser run 344 of 344 (12.6 minutes) on the final code. I looked at the owner page on desktop and iPhone size and at the drawer after the first batch. Not checked: screenshots after the second batch (covered by tests only), the error page in a browser (no test forces a failure), your own iPhone, and the Mac's second copy.

Left for your decision (not changed):

1. Amounts end in `.00` everywhere; the design guide's example has none. Dropping zero halalas on summary screens is an app-wide change.
2. Compliance and decline alerts still sit in the table's title bar. Moving them to a strip of their own adds a row, and the page has no spare height on one desktop screen.
3. Type tiles look like buttons but are not links; the register has no filter by type to link to.
4. The count-up plays on every visit (0.9 s).
5. No sort or filter on the action list.
6. "أصول" and "عقارات" are both used for the same thing.
7. Which side of the figure the currency mark sits on, for Arabic readers.
8. Browser tab titles are the same on every page.

Also open: a commit hook asks for commits to be re-authored as "Claude" so GitHub shows them as verified. Not done, since the rule here is no AI attribution; the commits are yours and show as unverified.

Next: update the Mac's second copy (`./scripts/update.sh` in `~/Documents/portfolio-build`) and look at the owner page on the Mac and the iPhone.

### Build branch: a touch of visual character across the app (27 December 2026)

Your request: "add a touch of bizzaz", then your answers: whole app, lightly; visual character, no added movement.

The idea: one motif, the plot grid from the design guide, which until now showed only on the sign-in panel. Nothing moves and nothing takes space.

- Side menu: the grid sits faintly behind the company name and fades out down the menu.
- Page canvas: every signed-in page has the grid behind its title, fading into the plain surface before the content.
- Summary figures (classification, fees, net income, compliance, short-term, calendars): a small survey corner mark on each figure card.
- Text selection, the typing caret and scrollbars use the brand colours.
- A small drawn plot mark on the error page and on the owner page when it has nothing to list.
- None of it prints; PDF reports are unchanged.

Checks: tsc and eslint clean; vitest 499 of 499. Full browser run: 344 passed, 1 failed. The failure was the same test timing problem as before (a form changed in the browser before the page was ready, in owner-access.spec.ts); the remaining three tests of that kind now wait as well. Those specs then passed twice in a row (52 of 52). The full suite was not run again after that last test change.

Seen by me: owner page, overview and classification on desktop, and the owner page at iPhone size, before the grid was made slightly stronger. Not seen after that. Not seen at all: the plot mark on the error and empty states, the corner marks on a phone, the Mac and the iPhone.

The grid is faint on purpose. Making it stronger is a one-line change in globals.css (`.survey-sheet`, `.plot-grid-dark`).

### Build branch: the grid replaced by a district plan (27 December 2026)

Your request: "replace the grid with a relevant visual". Your answers: a district plan; menu, page titles and the sign-in panel too.

- The drawing: a piece of a neighbourhood plan in thin lines (streets, blocks split into plots of different sizes, a park, two large single plots, one plot filled in). Two files in `public/brand/`, one ink for dark surfaces and one for light, served by the app itself. No photo, no outside file.
- Where: the sign-in panel (drawn large, once, plain at the foot for the value line), behind the company name in the side menu, and behind every page title. It fades into the plain surface, takes no space and does not print.
- The design guide's sign-in description now names the district plan in place of the plot grid.
- Unchanged from the earlier entry: corner marks on summary figures, palette selection and scrollbars, the plot mark on the error and empty states.

Checks: tsc and eslint clean; full browser run 345 of 345 (12.5 minutes) on the final code. Seen by me after the last change: sign-in, owner page and classification on desktop, classification at iPhone size. Not seen: the plot mark on the error and empty states, the Mac and the iPhone.

Strength is set in the two SVG files (`stroke-opacity`); it is faint on purpose.

Next: `./scripts/update.sh` in `~/Documents/portfolio-build`, then look at sign-in, the menu and a few pages on the Mac and the iPhone.

### Build branch: Motion and NumberFlow added (31 December 2026)

Your request: add the two UI libraries, with checks before installing and limits on their use. You approved the install command.

Installed with npm, exact versions, in this project only:

- `motion` 15.0.4 (MIT, github.com/motiondivision/motion), with `framer-motion`, `motion-dom` and `motion-utils` 15.0.4.
- `@number-flow/react` 0.6.2 (MIT, github.com/barvian/number-flow), with `number-flow` 0.6.2 and `esm-env` 1.2.2.

Where they are used:

- NumberFlow (`src/components/flow-figure.tsx`): headline figures on the owner page, the overview and the classification page. A figure stands still when a page opens and rolls in 200 ms only when its value differs from the last time that page showed it.
- Motion, filter change (`src/components/filter-reveal.tsx`): the classification results settle in 160 ms when the city filter changes.
- Motion, panel opening (`src/components/peek/drawer.tsx`): the record drawer slides in over 180 ms; its hand-written CSS animation was removed.
- All are off under reduced motion and in print. No data, calculation, status logic or colour was changed.

Decisions made while doing it:

- The count-up from zero on every visit was removed (`count-up.tsx` deleted): it is decorative under the rule you set, and it was a held critique item.
- Rows reordering: not used. No list reorders on screen; sorts and filters reload the page.
- Because filters reload the page, the last figure and filter per page are kept in the tab's session storage (amounts and a city id, no personal data) and cleared at each sign-in.

Checks: tsc and eslint clean; vitest 499 of 499. Full browser run: 347 passed, 2 failed, both in the new motion tests, which opened the drawer from the classification list after other tests had emptied it. They now open it from the register, and passed twice in a row (8 of 8); the full suite was not run again after that. A second full run had one failure (the roll test tried to catch a 200 ms moment); a figure that has rolled now keeps a mark the test reads. Third full run, on the final code: 349 of 349 (12.9 minutes). The tests confirm no request leaves for another server and no console error. Not seen by me: how the animations look. Not checked on the Mac or iPhone.

To undo: `npm uninstall motion @number-flow/react`, then revert the three commits of this work (`git revert` of 32cd9ee, 2deb243 and the roll-mark commit after them), which restores the count-up and the CSS drawer animation.
