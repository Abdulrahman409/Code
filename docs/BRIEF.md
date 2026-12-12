Property portfolio control platform: build brief for Claude Code

You are my pair programmer on a new web application. I am a PMP-certified PMO specialist, not a full-time developer. I will build this myself with you, about 8 hours a week in short sessions, starting Sunday 10 January 2027. Read this whole brief before writing any code.

First thing to do in this session

1. Create the repository structure and save this brief as docs/BRIEF.md, unchanged.
2. Write a short CLAUDE.md at the repository root that holds the standing rules from the sections "Working rules" and "Fixed decisions" below, and points to docs/BRIEF.md for everything else.
3. Create docs/PROGRESS.md with the phase table from "Build phases" and an empty "Session log".
4. Then start Phase 1. Before you write code, show me your plan for Phase 1 in ten lines or fewer and wait for my OK.

What we are building

A web platform that gives the owner of a large mixed real estate portfolio in Riyadh (land, warehouses, buildings) one verified register of every asset. It shows unpaid rent, estimated white land and vacant property fees, and proposes an action for each asset. It is built in three stages: census, then classification, then facility management later.

The first version exists for one purpose: to run one paid pilot successfully, on one district or one asset class, roughly a few hundred units, over 8 to 10 weeks. It is not a finished product. Every choice should serve that pilot.

The pilot succeeds if, at its end, the owner knows three things: what they own, what they are losing, and where to start.

Principles

• Pilot first, platform second. The pilot can start once import, the register and arrears work (end of Phase 4). Classification and the owner dashboard are finished while the census runs.
• Arabic and right-to-left from day one. The interface is fully Arabic and RTL, with English support. Adding RTL later costs more than building it in.
• Import before manual entry. The owner already has spreadsheets. Loading them first is faster than asking agents to retype everything.
• A human approves every record. Automated reading only suggests. The reviewer decides. No record counts in the owner's figures before approval.
• Data stays inside Saudi Arabia. Hosting, database, file storage and backups all live in the Riyadh region.
• Out of the first version: facility management, benchmarks, payments and online rent collection, native mobile apps, integration with the Ejar platform, general accounting, certified valuation, legal representation.

Fixed decisions (already made, do not reopen)

1. Hosting: Oracle Cloud Infrastructure, Saudi Arabia Central (Riyadh) region, on a pay-as-you-go account kept inside the free allowance. One Arm (Ampere A1) VM with 2 OCPUs and 12 GB RAM runs the app and PostgreSQL in Docker Compose behind Caddy for HTTPS. Files go to OCI Object Storage in the same Riyadh region. Target running cost: SAR 0 to 130 a month at pilot scale. Everything must run on ARM64.
2. Automated document reading: built as an optional adapter that is OFF by default. No on-demand vision model is available inside the Kingdom today, so a deed or lease image may only leave the Kingdom for AI reading when the client has given written consent. Model this as a per-owner setting "AI reading consent" with the consent date and who recorded it. When consent is off, the reviewer keys the fields by hand from the image on the same review screen. When it is on, send the image to the Claude API (model set by an environment variable, default claude-haiku-5-5, with claude-sonnet-5-5 as the fallback for low-confidence results), get back each field with a confidence score, and log every call (asset, file, model, time, tokens). Store nothing at the provider beyond the call itself.
3. Field intake: a mobile-friendly web upload form for agents comes first. WhatsApp (Meta Cloud API) is deferred to after the pilot. Design the intake layer so a WhatsApp adapter can be added later without changing the review flow: every intake source creates the same "submission" record.
4. Time: 8 hours a week. Phases below are units of work, not calendar weeks. About 100 hours to pilot-ready.
5. Build or hire: I build it with you. If the pilot is signed before Phase 4 is done, I may hire a contractor for Phases 6 to 9, so keep the code conventional and well documented enough for another developer to pick up.

Tech stack

• Next.js (App Router) with React and TypeScript, one codebase for the owner dashboard, admin screens and the agent form.
• Tailwind CSS with full RTL support (dir="rtl" on html, logical properties such as ms-/me-/ps-/pe-). Arabic font self-hosted (for example IBM Plex Sans Arabic via next/font). No external CDN for fonts, scripts or analytics.
• PostgreSQL with Prisma ORM and versioned migrations.
• Authentication with a maintained library (Auth.js or Better Auth), email and password, sessions stored in our own database. No third-party identity provider.
• Role checks enforced on the server for every query and action, never only in the UI.
• Excel import and export with a maintained library such as exceljs. PDF export rendered from the same HTML as the screen (headless Chromium), so the export matches what the user sees, with Arabic shaping and RTL intact.
• Internationalisation with an i18n library; Arabic is the default locale, English second. All user-facing strings in message files, none hard-coded.
• Tests: Vitest for logic (arrears, fees, classification rules), Playwright for the acceptance checks of each phase.

Users and roles

Role	What they do	What they see
Owner or decision-maker	Reads the dashboard, approves priorities	Everything
Portfolio manager	Follows actions and agents, approves data	Everything
Agent (property manager)	Enters data for their own assets, updates leases and collection	Only assets assigned to them
Reviewer	Reviews agent entries, approves or returns them with a reason	Assets assigned to them
Finance	Pulls arrears and fee reports	Read only, plus export
System admin	Manages users and permissions	Settings

Glossary

• Asset: a plot of land, a warehouse or a building owned by the owner.
• Unit: a leasable part of an asset: apartment, shop, office or sub-warehouse.
• Census: collecting, checking and approving the data for every asset.
• Classification: giving each asset one status and a proposed action.
• Arrears: rent that was due and not collected after its due date.
• White land: undeveloped land inside the urban boundary. Liable to the fee when the owner's total land in the city reaches 5,000 m2.
• Priority category: the district's category under the white land regulation, which sets the fee rate: 10%, 7.5%, 5%, 2.5% or 0% of land value a year.
• Legally vacant: a usable building not used for 6 months or more in a year.
• Value at risk: arrears plus estimated annual fees for an asset.

Data model (core entities and key fields)

• Owner entity: name, type, contact. Every record is scoped to an owner, so a second client later does not need a rewrite.
• Asset: code, type (land, warehouse, building), owning entity, deed number, district, coordinates, area (m2), assigned agent, technical condition, classification status.
• Land (extra fields): use, inside urban boundary (yes or no), priority category, estimated value (SAR), fencing, encroachments.
• Warehouse (extra fields): number of units, leasable area, services.
• Building (extra fields): floors, units, year built, main systems (HVAC, lifts, fire), market value. Main systems are captured during the census so facility management can use them later without a second collection round.
• Unit: type, area, occupancy, vacancy start date.
• Lease: tenant, start and end dates, annual rent (SAR), payment frequency, Ejar contract number.
• Payment: due date, amount due, amount collected, collection date.
• Agent: name, relationship type, assigned assets, contact.
• Attachment: deed, lease, photos; stored in object storage with a database record (uploader, time, linked asset or lease, checksum).
• Submission: an intake record from any source (web form now, WhatsApp later), with its files, suggested field values with confidence scores (if AI reading is on), status (pending, approved, returned), reviewer, reason for return.
• Classification rule: stored in a table, not in code, so rules can be edited during the pilot.
• Fee parameters: white land rates per priority category, the 5,000 m2 threshold, and the vacant property fee rate, stored as editable settings with an effective date. The vacant fee rate is not announced yet, so it is a configurable assumption, and every screen that shows it labels it as an estimate.
• Audit log: who, when, which record, value before and after, for every change.

Use money as integer halalas or numeric(14,2), never floats. Store dates in Gregorian; display format is a setting.

Functional requirements

Each requirement has a test that proves it. Write the Playwright or Vitest test from the "Done when" column.

Code	Requirement	Done when	Stage
FR-01	Register an asset under its owner, and units under the asset	The asset and its units show in one tree: owner, asset, unit	1
FR-02	Show different fields by asset type (land, warehouse, building)	Choosing "land" shows deed and urban boundary fields and hides unit fields	1
FR-03	Attach the deed, photos and the map location	Attachments and location show on the asset page	1
FR-04	An agent enters asset data and photos from a phone, in Arabic	The agent submits a full form from a phone and it appears with the reviewer	1
FR-05	Every entry goes through review: agent enters, reviewer approves or returns with a reason	No asset appears in reports before approval	1
FR-06	The portfolio manager sees census progress by agent and district	A view shows: surveyed, approved, remaining	1
FR-07	Record a lease per unit: tenant, term, rent, payment frequency, Ejar number	The lease shows under the unit with all its fields	1
FR-08	Alert on leases that have ended or end within 90 days	An alerts list that refreshes daily	1
FR-09	Calculate each lease's arrears and age them: up to 90 days, up to one year, over one year	The buckets add up to total arrears	1
FR-10	List leased units with no recorded collection, ranked by value	A list sorted descending in SAR	1
FR-11	Match leases with Ejar	Later, only when an approved integration route exists. Not in this build	Later
FR-12	Calculate the white land fee from area, value and priority category, with the 5,000 m2 condition	The result matches the reference calculator for the same inputs	2
FR-13	Identify legally vacant buildings (6 months or more) and estimate their fee	A building vacant 6 months shows "legally vacant"	2
FR-14	Give every asset one status: income-producing, collection-distressed, vacant, undeveloped land, disputed	No approved asset is without a status	2
FR-15	Propose an action for each asset and rank assets by value at risk	A ranked list starting with the highest value	2
FR-16	Portfolio manager sees a scorecard per agent: collection, vacancy, data completeness	One card per agent with current figures	2
FR-17	Owner sees one page: total assets, losses, fees, top ten actions	The page reads on one desktop screen without scrolling	2
FR-18	Export any report to PDF or Excel	The exported file matches the screen	2
FR-19	Work orders, preventive maintenance, contractors, service levels	Stage 3, after the pilot. Not in this build	3

Classification starts with plain rules the owner can read, for example: leased with arrears older than 90 days means "collection-distressed". Ranking by value at risk is a simple sum of arrears and estimated annual fees. A more precise operations research model will replace it later, once the pilot produces data, so keep the ranking behind one function.

Non-functional requirements

Code	Area	Requirement
NFR-01	Language	Full Arabic RTL interface, with English support
NFR-02	Hosting	Data hosted inside Saudi Arabia (Riyadh region)
NFR-03	Data protection	Comply with the Personal Data Protection Law (PDPL) for tenant and agent data: collect only what the requirements need, restrict access by role, and send nothing abroad except AI reading under recorded consent
NFR-04	Permissions	Each user sees only what their role allows
NFR-05	Audit log	Every change logged: who, when, value before and after
NFR-06	Offline	The phone form saves entries when the network is weak and sends them later (queue in IndexedDB, retry on reconnect, no duplicates)
NFR-07	Speed	The owner dashboard opens within 3 seconds at pilot scale
NFR-08	Backup	Daily backup that can be restored (pg_dump to Riyadh object storage, plus a tested restore script)
NFR-09	Data ownership	The owner's data belongs to the owner and is handed over in full at contract end: build a full export (database tables to Excel plus all attachments)
NFR-10	Platform ownership	The platform is licensed, not sold as custom development; keep client-specific settings in data, not code

Census flow

1. The portfolio manager assigns assets to agents.
2. The agent enters each asset's data and photos from a phone (web form).
3. If AI reading consent is on for that owner, the image is read and suggested values with confidence scores are attached to the submission; low-confidence fields are highlighted. If off, the fields stay empty for the reviewer to key in.
4. The reviewer approves, corrects, or returns the entry to the agent with a reason.
5. The agent fixes a returned entry and resubmits.
6. Only approved records feed arrears, fees, classification and the owner dashboard.

Build phases

About 100 hours in total at 8 hours a week. Do not start a phase before the previous one meets its "done when". The pilot can start after Phase 4.

Phase	What gets built	Done when
1	Project setup, database design, login and roles, deployment to OCI Riyadh	A test user for each role logs in and sees only what the role allows
2	Register: owner, asset, unit hierarchy; fields by type; attachments	A plot, a warehouse and a building with its units are created and displayed
3	Excel import with a column-mapping step and an error report	A real owner spreadsheet loads, and rejected rows show with their reasons
4	Leases, payment schedule, arrears ageing, expiry alerts	Each lease's arrears match a manual calculation on test data
5	Review: queue, approve, correct, return with reason, audit log	No record enters totals before approval, and every change is logged
6	Web upload intake from phone (offline-capable), plus the optional AI reading adapter behind the consent setting	20 real deeds and leases go through intake to the review queue; with AI on, the share of correct fields is measured and recorded
7	Fee estimates and the classification rules table	Fees match the reference calculator for the same inputs, and every approved asset has a status
8	Owner dashboard and agent scorecards	The owner page opens in under 3 seconds and fits one desktop screen
9	Export (PDF and Excel), backups, restore test	The exported file matches the screen, and a restore from backup works
10	Load pilot data, fixes, onboarding session with the client	A client reviewer completes a full cycle from intake to dashboard without help

Phase 1 detail (start here)

• Repository: Next.js, TypeScript strict, Tailwind with RTL, ESLint and Prettier, Prisma, Vitest, Playwright, Docker Compose (app, postgres, caddy), .env.example with every variable documented. Never commit real secrets.
• Database: the full schema from the data model above, even if later phases fill it in, so we migrate rarely. Seed script with one owner, test users for all six roles, and demo assets.
• Auth and roles: login, logout, password reset by admin, role-based guards on every server action and route handler, agent and reviewer scoping by assignment.
• Deployment: a written runbook in docs/DEPLOY.md for the Oracle steps I do myself in the console (create the VM in the Riyadh region, open ports 80 and 443, create the object storage bucket, create API keys), and scripts for everything you can automate on the VM (install Docker, pull, migrate, start, renew HTTPS). I create the Oracle account and accept its terms myself; do not try to.
• Acceptance: a Playwright test logs in as each role and confirms what is visible and what is blocked.

Working rules

• I work in short sessions. At the start of each session, read docs/PROGRESS.md and tell me in three lines where we are and what is next. At the end, update the session log with what was done, what is next, and open questions.
• Plan before code for anything larger than one file. Keep changes small and commit after each working step with a clear message. No AI attribution lines, watermarks or "generated by" text in commits, code comments or documents.
• Explain decisions in plain language, briefly. I learn concepts before procedures, so when you introduce something new, tell me the idea in two or three sentences first.
• Write the test from the phase's "done when" before calling a phase finished, and show me it passing.
• If a requirement here is unclear or two parts conflict, stop and ask me one question at a time. Do not invent business rules. Fee rates, classification rules and thresholds come from the settings tables, never hard-coded.
• Do not add services, paid APIs, analytics, tracking or external CDNs beyond what this brief names. Ask before adding any dependency that is not a common, well-maintained package.
• Personal data (tenant names, phone numbers, ID numbers) never goes into logs, error messages, test fixtures copied from real files, or prompts to the AI model beyond the image being read under consent.
• Write user-facing Arabic in clear Modern Standard Arabic. Keep English for code, comments and commit messages.

Open questions (do not block on these; flag them when they matter)

• Who signs the pilot on the client side, and the exact number of assets in scope.
• The tools the client uses today to track assets (affects the import mapping in Phase 3).
• Whether an approved integration route with Ejar exists (FR-11 stays out until it does).
• The vacant property fee rate, once announced.
• The legal entity that contracts with the client.
