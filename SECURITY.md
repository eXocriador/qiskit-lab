# Security

## Reporting a vulnerability

Please report it privately through GitHub: the repository's **Security** tab → **Report a vulnerability**. Do not
open a public issue. Include what you sent, what happened and what you expected; a minimal OpenQASM file or
request is ideal. You will get an answer within a week. Fixes go to `main`; there are no maintained release branches.

## What the service is

A public, account-free web app. It has no users, sessions or cookies of its own, and it stores nothing a visitor
sends. Its write paths are simulations (`POST /run/bell`, `POST /run/ghz`, `POST /api/lab/run`); everything else is
read-only. A background collector reads published calibration data into Postgres.

## Threat model

| asset | threat | defence |
|---|---|---|
| CPU and memory of the host | a visitor circuit that is huge, deep, exponentially nested or slow to simulate | input limits before parsing and after inlining (source 8,000 characters, 10 qubits, 16 classical bits, 300 gates, shots ≤ 10,000, a density-matrix cost cap); the whole lab run, parsing included, happens in a forkserver child with 15 s of CPU, a 30 s wall clock and an address-space ceiling, killed on overrun |
| the same, by volume | many requests at once | one simulation at a time for the whole process, the rest answered 429 at once (never queued); request bodies over 64 KiB answered 413 before parsing; the observatory and probe reads go through a short cache and a bounded pool of database connections |
| files on the server | OpenQASM `include`, a crafted result id | includes beyond the built-in `qelib1.inc` are refused; result ids match a strict pattern before any file is opened |
| the IBM Quantum token | leaking through logs, errors or responses; a visitor circuit spending QPU time | only the collector and hand-run scripts read it, the compose files blank it for the web service; tokens and the database password are masked in logs, stored error texts and Sentry events; the web app never submits jobs |
| the database | SQL injection | values always go as query parameters; the only interpolated identifiers are module constants and whitelisted metric names through `psycopg.sql.Identifier` |
| visitors | script injection through the page | the SPA renders text, never HTML from the API; `SITE_SCRIPTS` are attribute-escaped operator configuration |
| the operator | interactive API docs advertising every route | `/docs` and `/openapi.json` are off unless `API_DOCS=1` |

## Limits and what you must add

- **Rate limiting is the reverse proxy's job.** The app protects itself with the single-simulation lock, so one
  client can keep the simulator busy for others. Behind a proxy the app sees only the proxy's address, so a per-IP
  limit belongs there: for example a few simulation requests per minute per IP on `/run/*` and `/api/lab/run`. The
  local `docker-compose.yml` publishes the port on loopback only for this reason.
- **TLS and security headers** (CSP, HSTS) are also the proxy's. If you add `SITE_SCRIPTS`, your CSP must
  allow them.
- **`EXTRA_ROUTERS_DIR` runs code with the app's privileges.** Mount only code you trust, read-only. Routes it adds
  are not part of this threat model; keep internal ones off the public router (for example by path in the proxy).
- **Publishing live calibration.** With `IBM_QUANTUM_TOKEN` set, the public API serves the live calibration your
  account can see. Check IBM's terms before exposing such a deployment.
- **The local database** takes its password from `POSTGRES_PASSWORD` in `.env` (compose refuses to start without
  one) and publishes no port; its connection inside the compose network is not encrypted (`sslmode=disable`).
- The lab child's memory ceiling is an address-space limit (`RLIMIT_AS`) over what the forkserver child already
  maps, not a cgroup limit: give the container a memory limit too (`mem_limit` in the compose files).
- The memory ceiling needs Linux (it reads `/proc/self/status`). On macOS the app runs for development with the CPU
  and wall-clock ceilings only: deploy publicly in a Linux container. Windows is not supported (no `resource`).

## Supply chain

Dependencies are installed only from lockfiles (`uv.lock`, `web/package-lock.json`). Base images and GitHub
Actions are pinned by digest or commit SHA. CI runs `pip-audit` and `npm audit --omit=dev` on every push, and
Dependabot proposes updates weekly.
