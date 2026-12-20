# Deploying to Oracle Cloud (Riyadh)

> Not part of the Phase 1 exit criteria. Phase 1 runs on a Mac (docs/LOCAL.md).
> This runbook is ready for when we move to Oracle.

## The idea in brief

The same Docker Compose stack that runs on the Mac runs on one Oracle virtual
machine. Oracle gives a free allowance of ARM capacity (Ampere A1); we use one
VM with 2 OCPUs and 12 GB RAM. Caddy gets a real HTTPS certificate for your
domain and renews it on its own. Two firewalls stand in front of the VM:
Oracle's network "security list" and the VM's own iptables rules. Both must
allow ports 80 and 443.

You do the console steps (account, VM, network, storage, keys). The scripts do
the rest on the VM.

## 1. Account and home region (you, in the console)

1. Create the Oracle Cloud account yourself and accept the terms.
2. **Check the home region before anything else.** Free Ampere capacity is
   available only in the tenancy's home region, and the home region cannot be
   changed later. In the console, open the region menu (top right):
   - `me-riyadh-1` (Saudi Arabia Central, Riyadh): matches the brief.
   - `me-jeddah-1` (Saudi Arabia West, Jeddah): still inside the Kingdom, but
     not the Riyadh region named in the brief. Stop and decide with the client
     before going further.
3. Upgrade to pay-as-you-go (keeps the free allowance, avoids idle reclaim) and
   set a budget alert at SAR 130 a month.

## 2. Network

1. Networking > Virtual cloud networks > Start VCN wizard > "Create VCN with
   Internet Connectivity".
2. Open the public subnet's security list and add two ingress rules:
   source `0.0.0.0/0`, TCP, destination port `80`; and the same for `443`.

## 3. Virtual machine

1. Compute > Instances > Create instance.
2. Image: Canonical Ubuntu 24.04 (or 22.04). Shape: Ampere, VM.Standard.A1.Flex,
   2 OCPUs, 12 GB memory.
3. Networking: the public subnet from step 2, assign a public IPv4 address.
4. Add your SSH public key.
5. Boot volume: 50 GB is enough for the pilot.
6. Note the public IP address.

## 4. Domain

Point an `A` record for your domain (for example `portfolio.example.sa`) to
the VM's public IP.

## 5. Object storage and keys (for off-machine backups)

1. Storage > Buckets > Create bucket in the home region, named
   `portfolio-backups`, private, Standard tier.
2. Add a lifecycle rule: delete objects older than 14 days.
3. Identity > your user > Customer secret keys > Generate. This gives an
   access key and secret for the S3-compatible API. Store them in your
   password manager; they are shown once.
4. Note your Object Storage namespace (Tenancy details page).

## 6. On the VM

```bash
ssh ubuntu@<public-ip>
git clone https://github.com/Abdulrahman409/Code.git portfolio && cd portfolio
bash scripts/vm/setup-vm.sh
exit                       # log out so the docker group applies
ssh ubuntu@<public-ip> && cd portfolio
cp .env.example .env && nano .env
```

In `.env` set at least:

| Key                  | Value                                                        |
| -------------------- | ------------------------------------------------------------ |
| `POSTGRES_PASSWORD`  | `openssl rand -base64 32`                                    |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32`                                    |
| `PUBLIC_URL`         | `https://portfolio.example.sa`                               |
| `SITE_ADDRESS`       | `portfolio.example.sa`                                       |
| `TLS_DIRECTIVE`      | empty (`TLS_DIRECTIVE=`), so Caddy uses a public certificate |
| `BIND_ADDRESS`       | `0.0.0.0`, so the server accepts connections from outside    |
| `SEED_ON_EMPTY`      | `false`                                                      |

Then:

```bash
mkdir -p storage mapdata && sudo chown 1000:1000 storage
bash scripts/fetch-map.sh      # self-hosted Kingdom and city map, once (see docs/LOCAL.md)
bash scripts/vm/deploy.sh
```

Open `https://portfolio.example.sa`. If it does not load, check the security
list (step 2), `sudo iptables -L INPUT -n --line-numbers` (ports 80 and 443
must be ACCEPT above the REJECT line), and `docker compose logs caddy`.

## 7. First admin user

With `SEED_ON_EMPTY=false` the database starts empty. Create the organization
and its first administrator from the command line on the VM:

```bash
docker compose run --rm migrate npx tsx scripts/create-admin.ts \
  --org "<organization name>" --email <admin email> --name "<admin full name>"
```

It prints a one-time password. Give it to the admin in person; they must
change it at the first sign-in. Running the command again with the same
organization name adds another admin to that organization. The new
organization starts with no fee parameters, so the land priority category
list is empty until fee settings can be edited (Phase 7).

## 8. Backups on the VM

The `backup` container writes nightly dumps and an archive of the uploaded
files to `./backups` on the VM, as on the Mac. Uploaded files themselves stay
in `./storage` on the VM's disk until the Object Storage driver is added (the
app reads files only through `src/lib/storage`, so this is one new driver,
not a change to the upload code). Make sure `./storage` is writable by the
container user: `mkdir -p storage && sudo chown 1000:1000 storage`. To copy them to Riyadh object storage as well, add a daily cron job
on the VM:

```bash
docker run --rm -v "$PWD/backups:/backups:ro" \
  -e AWS_ACCESS_KEY_ID=<key> -e AWS_SECRET_ACCESS_KEY=<secret> \
  amazon/aws-cli s3 sync /backups s3://portfolio-backups/db/ \
  --endpoint-url https://<namespace>.compat.objectstorage.me-riyadh-1.oraclecloud.com \
  --region me-riyadh-1
```

The bucket lifecycle rule (step 5) removes copies older than 14 days.

### Restore test on the VM

Same as on the Mac: `./scripts/restore.sh backups/<file>.dump`. To test a copy
from object storage, download it into `backups/` first with `aws s3 cp`.

## Updating

```bash
cd portfolio && bash scripts/vm/deploy.sh
```
