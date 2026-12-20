# Running the platform on your Mac

Phase 1 runs on a Mac with Apple Silicon. Oracle Cloud comes later (see DEPLOY.md).

## The idea in brief

Docker Compose starts five small containers that work together: the database,
a one-off job that prepares the database, the web app, Caddy (which serves
the site over HTTPS), and a backup job. Your data lives in a Docker "volume",
which is storage that survives restarts. Uploaded files (deeds, photos) are
kept in the `storage` folder in this repository, and backups are written to
the `backups` folder, both outside that volume, so a damaged volume does not
take them with it.

Caddy uses its own small certificate authority to serve `https://localhost`.
Your browser does not know that authority yet, so you trust it once.

## Before the first run

1. Install Docker Desktop for Mac (Apple Silicon) from docker.com, open it
   once, and wait until the whale icon in the menu bar stops moving. Docker
   Desktop is free for personal use and small companies; larger organizations
   need a paid subscription.
2. Get this repository onto the Mac (clone it, or download the branch as a ZIP
   from GitHub and unzip it), for example into `~/Documents/portfolio`.
3. Open a new Terminal window and go into the folder:
   `cd ~/Documents/portfolio`. With a ZIP download, run
   `chmod +x scripts/*.sh` once.

Type the commands in this guide one line at a time. Do not paste the contents
of the script files into the terminal.

If the terminal says `command not found: docker`, quit Terminal and open it
again after Docker Desktop has started. If it still says so, use the full path
`/Applications/Docker.app/Contents/Resources/bin/docker`, or in Docker Desktop
choose Settings, Advanced, System, then Apply & restart.

## Start

```bash
./scripts/up.sh
```

The first run creates `.env` with new random secrets, builds the app (a few
minutes), applies the database migrations and loads the demo data. Later
runs reuse `.env` and start in seconds.

Open https://localhost.

### Trust the local certificate (once)

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain caddy-root.crt
rm caddy-root.crt
```

Restart the browser. Until you do this the browser shows a warning; you can
also click through it for a quick look.

## Demo users

Every role exists in two organizations, A and B, with the password from
`SEED_PASSWORD` in `.env` (default `Demo-Pass-2027`):

| Role              | Organization A          | Organization B          |
| ----------------- | ----------------------- | ----------------------- |
| Owner             | owner.a@example.test    | owner.b@example.test    |
| Portfolio manager | manager.a@example.test  | manager.b@example.test  |
| Agent             | agent.a@example.test    | agent.b@example.test    |
| Reviewer          | reviewer.a@example.test | reviewer.b@example.test |
| Finance           | finance.a@example.test  | finance.b@example.test  |
| System admin      | admin.a@example.test    | admin.b@example.test    |

Demo data loads only when the database is empty and `SEED_ON_EMPTY` is not
`false` in `.env`.

## Starting a real company (clean start)

Before a pilot's real data goes in, the main copy at https://localhost must
hold no demo data, because the demo accounts' password is public. One command
does it:

```bash
cd ~/Documents/portfolio
./scripts/clean-start.sh --org "اسم الجهة" --email admin@company.sa --name "اسم المسؤول"
```

It checks that only demo accounts are in the database (if anyone else is, it
stops and deletes nothing), asks you to type `CLEAN`, takes a backup into
`backups`, sets `SEED_ON_EMPTY=false` in `.env`, empties the main database,
moves `storage` aside into `backups`, starts the app and creates the
company's first administrator. It prints a one-time password: give it to the
admin in person; they set their own at the first sign-in.

The admin then opens Settings > "الإعداد قبل البيانات الحقيقية", which lists what
the company still has to set (users, fee values, classification rules and so
on), each with a button to the place where it is set. The order for loading
the company's data after that, with a check and a backup after each stage,
is in docs/PILOT.md.

The demo copy (`./scripts/up.sh --demo`) has its own database and keeps
working with demo data; only use the demo address for demos from then on.

## Updating the code

New work is pushed to GitHub. To bring it onto the Mac, open Terminal and run:

```bash
cd ~/Documents/portfolio
./scripts/update.sh
```

The script downloads the latest code, takes a backup if the app is running,
replaces the code, rebuilds (a few minutes), then restarts Caddy and checks
that https://localhost answers. Your `.env`, uploaded files
(`storage`), the map (`mapdata`) and `backups` are not touched, and the
database keeps everything you entered; any database changes are applied when
the app starts. When it prints "Ready", reload the browser.

If the Mac has an older copy without `scripts/update.sh`, update once by hand
the old way (download the branch ZIP, copy it over the folder without
`.env`, `storage`, `mapdata` and `backups`, run `chmod +x scripts/*.sh` and
`./scripts/up.sh`). After that, `./scripts/update.sh` is all you need.

## A lost password

An admin resets other users' passwords on the users page, but not their own (that would sign them out with a password they never saw; they use "تغيير كلمة مروري" instead). If an admin cannot sign in at all, give them a new one-time password from the server:

```
docker compose run --rm migrate npx tsx scripts/reset-password.ts --email admin.a@example.test
```

It prints a one-time password, signs the user out everywhere, and asks for a new password at the next sign-in. The reset is in the audit log.

## Everyday commands

| What                             | Command                                         |
| -------------------------------- | ----------------------------------------------- |
| Update to the latest code        | `./scripts/update.sh`                           |
| Start after a restart of the Mac | `./scripts/up.sh`                               |
| Stop (data is kept)              | `docker compose stop`                           |
| See logs                         | `docker compose logs -f app`                    |
| Status                           | `docker compose ps`                             |
| Take a backup now                | `docker compose exec backup /scripts/backup.sh` |
| Delete everything, data included | `docker compose down -v`                        |

## The map (once)

Asset pages show the location on a map served entirely from your own
machine: the browser never contacts Google, Mapbox or any other map service
while people use the app. The map is two files taken from OpenStreetMap
(through the Protomaps project): a light map of the whole Kingdom (main roads,
towns, no streets) and street detail for Riyadh, Jeddah and Dammam (with
Khobar, Dhahran and Qatif), plus label fonts and icons. Download it once:

```bash
./scripts/fetch-map.sh
```

This needs Docker and an internet connection, takes several minutes, and
writes to `mapdata/` (change it with `MAP_DATA_DIR_HOST` in `.env`). The script
prints the total size at the end; expect it to be larger than the earlier
Riyadh-only map. Restart the app afterwards with `docker compose restart app`.
Run it again every few months to refresh the streets. Until it has run, asset
pages show the coordinates and a note that the map is not installed. If you
still have the older Riyadh-only file, the app keeps using it until you run
the script again.

To add street detail for another city, list it in `MAP_CITIES`, for example
`MAP_CITIES="riyadh jeddah dammam makkah madinah" ./scripts/fetch-map.sh`.
The cities the script knows are listed at the top of `scripts/fetch-map.sh`.

The download only fetches public map data; nothing about your portfolio is
sent anywhere. Map data © OpenStreetMap contributors (ODbL), credited on the
map itself.

## Office network (pilot users on other devices)

The pilot runs on this Mac and is reached over the office Wi-Fi only
(decided 20 December 2026). Nothing is opened to the internet: a laptop or
phone must be on the same office network as the Mac.

Turn it on once, after `./scripts/up.sh`:

```bash
./scripts/office-network.sh
```

It prints the address to open (the Mac's network name, such as
`https://yourmac.local`, and its current number address as a fallback) and
saves `office-certificate/portfolio-office.crt`. Run it again whenever the
Mac's address changes. `./scripts/office-network.sh --off` goes back to
this Mac only: the platform then stops accepting connections from other
devices altogether.

Each laptop and phone installs that certificate once, so the browser trusts
the platform's HTTPS address. The file is public: it lets a device check the
platform's certificate and cannot be used to sign in. Send it by AirDrop or
email, then:

- iPhone or iPad: open the file and allow the profile. Settings > General >
  VPN & Device Management > install it. Then Settings > General > About >
  Certificate Trust Settings > turn on "Caddy Local Authority".
- Android: Settings > Security > Encryption & credentials (names differ by
  maker) > Install a certificate > CA certificate > choose the file. Many
  Android phones cannot find `.local` names: use the number address.
- Another Mac: double-click the file, open it in Keychain Access, Trust >
  Always Trust.
- Windows: double-click the file > Install Certificate > Local Machine >
  "Trusted Root Certification Authorities".

Things to know:

- The Mac must stay on and awake during working hours: System Settings >
  Energy (or Battery > Options) > prevent automatic sleeping when the display
  is off. If macOS asks whether Docker may accept incoming connections, allow
  it.
- Use the office's own Wi-Fi, not a guest network: guest networks usually
  keep devices from reaching each other.
- Ask whoever runs the office router to keep the Mac's address fixed, so the
  number address in the printout stays valid.
- Agents in the field can fill the phone form without a connection; it
  keeps the entries on the phone and sends them when the phone is back on the
  office Wi-Fi. Open the form once on the office Wi-Fi before going out.
- Tenant maintenance links and their QR sheets need an address tenants can
  reach from their own phones, so do not hand them out during this pilot.
- The demo copy (`--demo`) is separate and not affected.

## Uploaded files

Deeds and photos attached to assets are saved in `storage/` (change it with
`STORAGE_DIR_HOST` in `.env`). Files are named by the app, never by the
uploader, and are only reachable through the app after a permission check;
there is no public link. Accepted: PDF, JPEG, PNG, WebP and HEIC, up to
15 MB each (`ATTACHMENT_MAX_MB`). The type is checked from the file's
content, not its name. Do not edit or delete files in this folder by hand:
the database keeps a checksum of each one and refuses to serve a file that
has changed.

## Importing a spreadsheet

The import reads an owner's asset list from Excel or CSV and adds it to the
register as drafts. Nothing is saved until you press "Confirm import", so you
can upload, look and cancel as often as you like.

To try it with the made-up sample file:

1. Sign in as the portfolio manager and open "الاستيراد" (Import).
2. Choose `tests/fixtures/import/sample-register-ar.xlsx` from the project
   folder and press "Upload and read file".
3. Check the column mapping. Words the app does not know (such as "فيلا")
   are listed under "Unknown words"; leave them to have their rows rejected.
4. Read the preview: 5 assets, 8 units, 2 new owners, 7 rejected rows with
   reasons, 1 duplicate code, and the converted Hijri date on row 21.
5. Press "Confirm import". The assets appear under "الأصول" as drafts.
6. The duplicate code waits under "Duplicate codes to review" on the import
   page, where you apply or dismiss it.

The uploaded file is kept in `storage/` with the other uploads and is
included in backups.

## Backups

The `backup` container writes one database file and one archive of the
uploaded files per night to `backups/` at 02:00
Riyadh time (`BACKUP_HOUR`), keeps 14 days (`BACKUP_RETENTION_DAYS`), and
writes a checksum next to each. If the Mac was asleep at 02:00, the
backup is taken within ten minutes of it waking. To keep backups somewhere else, such as an external disk, set
`BACKUP_DIR` in `.env`.

### Restore test (do this once a month and after any change to backups)

```bash
./scripts/restore.sh backups/<newest file>.dump
```

This checks the backup's checksum, restores it into a scratch database
called `restore_check`, lists every table with its row count in the backup
and in the live database, checks that every attachment in the backup has its
file in the matching `.files.tar.gz` archive, and leaves live data untouched.
It ends with "Restore test passed." The live side may show higher counts if
work happened since the backup. A damaged backup or a missing file stops the
script with a message saying which. Record the date and result in
docs/PROGRESS.md.

The same scripts are tested automatically on every change
(`tests/integration/backup-restore.test.ts`): a database is backed up,
restored into an empty one and compared table by table, row for row.

### Real restore

```bash
./scripts/restore.sh backups/<file>.dump --replace-live
```

It stops the app, replaces the live database and the `storage` folder,
brings the restored tables up to date with the current code, and starts the
app again. Nothing live is thrown away: the database as it was is saved first
as `backups/before-restore-<time>.dump`, and the current `storage` folder is
moved aside as `storage.before-restore-<time>`. Remove both once you are
satisfied. You must type `RESTORE` to confirm.

## Demo for others (seed data only)

```bash
./scripts/up.sh --demo
```

This starts a second copy of the app with its own database, which is wiped
and reloaded with seed data at every start and never holds real data.
On top of the seed it loads a fuller invented portfolio for showing to
clients (`prisma/showcase.ts`): land in several zones, warehouses, buildings
and rest houses in Riyadh, Jeddah and Dammam, with leases, late payments and
vacancies. Jeddah and Dammam have no fee values in the demo, so their
properties show as "no rates yet" on the fees page. A
Cloudflare quick tunnel publishes it at a random
`https://<words>.trycloudflare.com` address, printed at the end. No Cloudflare
account is needed. Each run of `./scripts/up.sh --demo` starts a fresh tunnel,
so the address changes every time; if a shared link stops working, run it
again and send the new address. Stop the demo with:

```bash
docker compose --profile demo stop demo-tunnel demo-app demo-db
```

## A second copy for the build branch

The pilot copy in `~/Documents/portfolio` follows the pilot branch. New
features are built on `claude/after-pilot-build`. To look at them without
touching the pilot's database, set up a second folder once:

```bash
mkdir -p ~/Documents/portfolio-build && cd ~/Documents/portfolio-build \
  && curl -fsSL https://github.com/abdulrahman409/code/archive/refs/heads/claude/after-pilot-build.zip -o build.zip \
  && ditto -x -k build.zip unpacked && rsync -a unpacked/*/ ./ && rm -rf build.zip unpacked \
  && chmod +x scripts/*.sh && ./scripts/build-copy.sh
```

What the script does (`scripts/build-copy.sh`): it writes a `.env` for this
folder with new secrets and its own settings, then starts it with the demo.

|                 | Pilot copy              | Second copy                   |
| --------------- | ----------------------- | ----------------------------- |
| Folder          | `~/Documents/portfolio` | `~/Documents/portfolio-build` |
| Address         | `https://localhost`     | `https://localhost:8443`      |
| Branch followed | pilot                   | `claude/after-pilot-build`    |
| Database, files | its own                 | its own, demo data only       |
| Office network  | as set up               | this Mac only                 |

- Both can run at the same time. The second copy has its own sign-in cookie,
  so signing in to one does not sign you out of the other.
- Safari asks once more to accept the certificate for the new address.
- The map is read from the pilot folder, so nothing is downloaded twice.
- To update the second copy, run `./scripts/update.sh` in its folder: it
  follows the build branch because of `UPDATE_BRANCH` in its `.env`.
- To stop it: `docker compose stop` in its folder (add `--profile demo` to
  stop its demo too). To remove it for good, including its database:
  `docker compose --profile demo down -v`, then delete the folder.
- Never load real data into the second copy; it is for looking at features.

## Developing without Docker

For quick code changes you can run the app directly on the Mac:

```bash
brew install postgresql@16 && brew services start postgresql@16
createdb portfolio_dev
npm install
# In .env set DATABASE_URL=postgresql://<you>@localhost:5432/portfolio_dev
npx prisma migrate dev
npm run db:seed
npm run dev          # http://localhost:3000
```

Tests:

```bash
createdb portfolio_test   # once
npm test                  # Vitest
npm run test:e2e          # Playwright (creates portfolio_e2e itself)
```

Set `TEST_DATABASE_URL` and `E2E_DATABASE_URL` if your PostgreSQL user or
password differ from the defaults in `vitest.config.ts` and `playwright.config.ts`.

## Checking AI reading on the invented documents

This measures how well AI reading does on the 20 invented deeds and leases in
`tests/fixtures/intake/`. It sends them to the Claude API, so it needs an
Anthropic API key and costs a little money. All the data in them is made up.

1. Add your key to `.env` (`ANTHROPIC_API_KEY=...`), then run
   `docker compose up -d app` so the app picks it up, and
   `docker compose restart caddy`.
2. In the app, on the Owners page, record AI reading consent for a test owner
   (the demo owner is fine). Check that the low-confidence threshold is set on
   the settings page.
3. Send the documents and wait for the readings (a few minutes):

   ```bash
   docker compose run --rm --no-deps migrate npx tsx scripts/ai-reading-check.ts send
   ```

4. Print the result:

   ```bash
   docker compose run --rm --no-deps migrate npx tsx scripts/ai-reading-check.ts report
   ```

The send step signs in as the demo agent (`agent.a@example.test`, password
from `SEED_PASSWORD`). After a clean start that account no longer exists, so
name another user and, if needed, the owner: add
`-e CHECK_EMAIL=... -e CHECK_PASSWORD=... -e CHECK_OWNER=...` right after
`--no-deps` in both commands. The ten test assets it creates
(codes starting with `TEST-AI-`) stay in the register, as assets are never
deleted.
