# Loading a pilot company's real data

This is the order for putting a real company into the platform, the check
after each stage, and when to take a backup. Follow it top to bottom. Each
stage ends with a check; do not start the next stage until the check
passes. If a check fails, fix it in the app (corrections are edits, recorded
in the audit log) or restore the backup taken before the stage.

The client's files (deeds, tenant lists, statements) stay on the Mac that
runs the platform. They are never sent by chat or email to anyone outside
the client, never copied into the project folder, and never used as test
data.

## Stage 0: a clean copy

The pilot runs on the Mac (decided 20 December 2026), with the main copy at
https://localhost. The whole pilot stays there; the move to Oracle in Riyadh
(docs/DEPLOY.md) comes after the pilot, once the client signs on.

1. Update the code: `./scripts/update.sh`.
2. Run the clean start (docs/LOCAL.md, "Starting a real company"). It
   refuses to run if anyone other than the demo accounts is in the
   database.
3. Run a restore test on the backup it just took:
   `./scripts/restore.sh backups/<newest file>.dump`. It must end with
   "Restore test passed."

4. Turn on office access: `./scripts/office-network.sh` (docs/LOCAL.md,
   "Office network"). Install the certificate it saves on each laptop and
   phone that will use the platform.

Check: signing in with the demo password fails; the admin signs in with the
one-time password and is sent to change it, from a laptop on the office
Wi-Fi using the address the script printed.

## Stage 1: setup (admin)

Open Settings > "الإعداد قبل البيانات الحقيقية" and work down the list.

1. Add the company's users under "المستخدمون": at least one portfolio
   manager and one reviewer; agents and finance as the company needs. Each
   gets a one-time password shown once on screen. Hand it over in person.
   An agent gets an agent record under the same name.
2. Fee values for each city the company holds land or buildings in, taken
   from the official source and entered with the date they take effect.
   Leave a city out rather than guess a value.
3. Classification rules: press "Load the starting rules", then read each rule
   with the portfolio manager and edit what the company does differently.
4. Recommended items: logo, case days, approval limit, job types, tenant
   tiles, document types, decline thresholds, scenario settings, AI
   threshold. Each can wait, and the feature it drives stays off until it is
   set.

Check: the page says the company is ready for real data (every required
row shows done). Each new user signs in once and sets their password.

Backup: take one now (see "Taking a backup" below).

## Stage 2: owners and assets (portfolio manager)

1. Ask the client for the asset list as Excel or CSV, one row per unit,
   with the owner's name on each row. The import suggests a field for each
   column from its name, in Arabic or English; correct any column on the
   mapping screen. The mapping is kept for the next file.
2. Import one owner first. Upload, read the column mapping and the preview:
   the number of assets, units and new owners must match the client's file.
   Rows rejected with a reason are fixed in the file and uploaded again, not
   typed in afterwards.
3. Confirm. The assets go to the review queue, each to be approved on its
   own. Settle duplicate codes on the import page.
4. Repeat for the other owners, one file at a time.
5. Mark co-owned assets and their shares (the portfolio manager only), and
   give rest houses and short-term units their settings, on each asset page.
6. Assign an agent to each asset, and a reviewer to each agent on the
   agents page, in either order. An imported asset has no reviewer of its
   own: it takes its agent's reviewer, and only then does it show in that
   reviewer's queue. The manager cannot approve assets they imported, so an
   asset left without an agent, or with an agent who has no reviewer, stays
   waiting.

Check: "تقدم الحصر" (census progress) shows every imported asset; the count
per owner matches the client's file; no duplicate codes wait for review;
the reviewer's queue ("المراجعة") shows the imported assets.

Backup: take one now.

## Stage 3: documents and review (agents and reviewer)

1. Agents attach the deed and photos to each asset, from the asset page or
   the phone form ("الإدخال الميداني"). If an owner has given AI reading
   consent (recorded on the owner page with the date and who recorded it),
   the image is read and the fields are suggested; otherwise the reviewer
   keys them by hand.
2. The reviewer opens "المراجعة" and approves, corrects or returns each
   draft with a reason. A change the portfolio manager made needs someone
   else to approve it. Give the reviewer the Arabic guide first:
   [client/pilot/reviewer-guide.md](client/pilot/reviewer-guide.md).

Check: the review queue is empty; three assets picked at random have the
deed number, area and city that the deed itself shows.

Backup: take one now.

## Stage 4: leases, collections and expenses

1. Enter each lease on its unit: tenant, dates, rent and payment schedule.
   Collections received so far are recorded against the schedule.
2. Record expenses and purchase prices where the owner has them.
3. For short-term units, upload the booking platform statements month by
   month ("كشوف الحجوزات") and check each preview against the statement
   totals before confirming.
4. Grant each owner access from the owners page when their figures are
   complete.

Check: for three properties chosen with the owner, the rent due, the
arrears and the occupancy on the owner page match the owner's own records.
Any difference is traced to a lease or a collection and corrected there.

Backup: take one now, then run a restore test on it.

## After loading

- The nightly backup runs on its own; run a restore test once a month and
  record it in docs/PROGRESS.md.
- Keep a short log of anything the client's data did that the import or the
  forms did not expect. Those are questions for the next session, not
  fixes to make on the spot.

## Taking a backup

```bash
cd ~/Documents/portfolio
docker compose run --rm --no-deps --entrypoint /bin/sh backup /scripts/backup.sh
ls -t backups | head -3
```

The new database file and files archive appear at the top, each with its
checksum.
