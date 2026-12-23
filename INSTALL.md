# Install IPEOT Portal

Postgres is the `ipeot-postgres` service in `docker-compose.yml`. A fresh checkout does not use any database that is already running on the machine.

The shared `digi_postgres_db` container, published on host port **5490**, is a local setup on the development machine. It is not started by this compose file and is not required. This stack publishes Postgres on **5492** so the two can run at the same time. The app containers talk to `ipeot-postgres` on port **5432** inside the compose network.

You need Docker with Compose, and about 2 GB of free disk for the images.

## 1. Get the project

```bash
git clone https://github.com/astrixdot/IPEOT-Portal.git
cd IPEOT-Portal
```

## 2. Configure the app

```bash
cp env/ipeot.env.example env/ipeot.env
```

The example points at `ipeot-postgres` port `5432`, user `digi_user`, password `digi_password`, database `ipeot`. Change `SESSION_SECRET` before anyone else uses the machine. Leave `AD_SERVER` and `LDAP_URL` unset to sign in with the users stored in the dump.

`env/ipeot.env` is not committed. On the machine that already uses `digi_postgres_db`, keep that file pointed at the local database (`host.docker.internal` port `5490`). Do not copy the example over it.

## 3. Start the portal

```bash
docker compose up -d --build
```

The first build takes several minutes. On the first start, with an empty `ipeot_pgdata` volume, Postgres loads `ipeot.sql`. That file was dumped from Postgres 15.20 and the service uses the `postgres:15` image. It creates the schemas `core`, `master`, `pragati`, `wf`, `doc`, `notif`, `audit`, `integ`, `rpt`, and `proj`, and fills them with the catalogue, users, and data from that dump. Later starts keep the volume and do not load the file again.

When the containers are healthy, open:

http://localhost:8280/

A database check is available at http://localhost:3034/ping and should report `"db":"ipeot"`.

## Sign in

In development, the seeded accounts still sign in with `Ipeot@123`, including when LDAP is configured. Production uses the directory when `AD_SERVER` or `LDAP_URL` is set.

| CPF | Role |
| --- | --- |
| 100001 | Administrator |
| 100002 | PCC |
| 100010 | Work-centre coordinator |
| 100011 | L3 |
| 100012 | Viewer |
| 100013 | L1 |
| 100014 | Incoming coordinator |

Replace these accounts before a shared deployment.

## Ports

| What | Host port |
| --- | --- |
| Portal | 8280 |
| Postgres | 5492 |
| Auth | 9991 |
| API | 3034 |
| Upload | 5051 |
| Notifications | 8011 |
| Integration | 3035 |

Stop the stack with `docker compose down`. That keeps the `ipeot_pgdata` volume. `docker compose down -v` deletes that volume and the uploaded files. The next start loads `ipeot.sql` again.
