# Progress

## Build phases

| Phase | What gets built                                                                                                 | Done when                                                                                                                        | Status                                   |
| ----- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1     | Project setup, database design, login and roles, deployment (target changed to local Mac, see session log)      | A test user for each role logs in and sees only what the role allows                                                             | Built, waiting for your check on the Mac |
| 2     | Register: owner, asset, unit hierarchy; fields by type; attachments                                             | A plot, a warehouse and a building with its units are created and displayed                                                      | Not started                              |
| 3     | Excel import with a column-mapping step and an error report                                                     | A real owner spreadsheet loads, and rejected rows show with their reasons                                                        | Not started                              |
| 4     | Leases, payment schedule, arrears ageing, expiry alerts                                                         | Each lease's arrears match a manual calculation on test data                                                                     | Not started                              |
| 5     | Review: queue, approve, correct, return with reason, audit log                                                  | No record enters totals before approval, and every change is logged                                                              | Not started                              |
| 6     | Web upload intake from phone (offline-capable), plus the optional AI reading adapter behind the consent setting | 20 real deeds and leases go through intake to the review queue; with AI on, the share of correct fields is measured and recorded | Not started                              |
| 7     | Fee estimates and the classification rules table                                                                | Fees match the reference calculator for the same inputs, and every approved asset has a status                                   | Not started                              |
| 8     | Owner dashboard and agent scorecards                                                                            | The owner page opens in under 3 seconds and fits one desktop screen                                                              | Not started                              |
| 9     | Export (PDF and Excel), backups, restore test                                                                   | The exported file matches the screen, and a restore from backup works                                                            | Not started                              |
| 10    | Load pilot data, fixes, onboarding session with the client                                                      | A client reviewer completes a full cycle from intake to dashboard without help                                                   | Not started                              |

The pilot can start after Phase 4.

### Phase 1 exit criteria (as amended)

| Check                                                                                                                                                     | Status                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Each role signs in and sees only its pages and assets (Playwright `roles-ui.spec.ts`)                                                                     | Passing                                              |
| Route handlers called with the wrong role and another organization's IDs answer 403 (`api-isolation.spec.ts`)                                             | Passing                                              |
| Server actions called directly with the wrong role and another organization's IDs are refused, change nothing, and are audited (`server-actions.spec.ts`) | Passing                                              |
| Sign-in rate limit, admin reset with forced change, sign-in/sign-out/reset in the audit log (`auth.spec.ts`)                                              | Passing                                              |
| Data-layer isolation and audit (Vitest `scoped-db.test.ts`)                                                                                               | Passing                                              |
| `./scripts/up.sh` starts the stack; https://localhost works                                                                                               | Passing in a Linux test run; needs a run on your Mac |
| Nightly backup to a host folder, restore test with `scripts/restore.sh`                                                                                   | Passing in a Linux test run; needs a run on your Mac |
| GitHub Actions: lint, format, typecheck, Vitest, Playwright                                                                                               | Workflow added; first run happens on the next push   |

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

**Next**

1. You run `./scripts/up.sh` on the Mac, sign in as a few roles, and run one restore test (docs/LOCAL.md). If both work, Phase 1 is done.
2. Check that the first GitHub Actions run is green.
3. Then Phase 2: the register (owner, asset, unit tree; fields by type; attachments).

**Open questions**

- Are the white land priority categories numbered 1 to 5 (10%, 7.5%, 5%, 2.5%, 0%)? The seed uses that numbering as a placeholder.
- Should the owner and portfolio manager also manage users, or only the system admin? Today only the admin can.
- Technical condition is free text for now. What scale should it use (for example good, fair, poor)?
- Owner type and agent relationship type are free text for now. Are there fixed lists?
- Oracle home region: confirm it is `me-riyadh-1` before creating any resources (only matters when we move to Oracle).
- The first two commits carry an automated author email. Later commits use your name and GitHub no-reply address. Rewriting the first two needs a force-push to this branch; tell me if you want it.
