# Property portfolio control platform

One verified register of a real estate portfolio in Saudi Arabia: assets, leases,
arrears, fee estimates and a proposed action for each asset.

- Run it locally: [docs/LOCAL.md](docs/LOCAL.md)
- Deploy to Oracle Cloud (later): [docs/DEPLOY.md](docs/DEPLOY.md)
- Scope and requirements: [docs/BRIEF.md](docs/BRIEF.md)
- Where we are: [docs/PROGRESS.md](docs/PROGRESS.md)
- Working rules: [CLAUDE.md](CLAUDE.md)

## Code map

| Path                                    | What it holds                                                     |
| --------------------------------------- | ----------------------------------------------------------------- |
| `prisma/schema.prisma`                  | Database schema                                                   |
| `prisma/seed.ts`                        | Demo data (two organizations)                                     |
| `src/lib/db/scoped.ts`                  | Tenant isolation and audit, enforced on every query               |
| `src/lib/authz/`                        | Role permissions, row scope, guards for pages, actions and routes |
| `src/lib/auth.ts`                       | Sign-in, sessions, rate limit                                     |
| `src/lib/storage/`                      | Where uploaded files are kept (local folder now), file-type check |
| `src/lib/register/`                     | Register form validation and queries                              |
| `src/lib/import/`                       | Excel and CSV import: reading, mapping, checks, duplicates        |
| `src/app/`                              | Pages, server actions and API routes                              |
| `messages/`                             | Arabic and English text                                           |
| `tests/`                                | Vitest (unit, integration) and Playwright (acceptance)            |
| `compose.yaml`, `Dockerfile`, `docker/` | Local and server stack                                            |
| `scripts/`                              | Start, backup, restore, VM setup                                  |
