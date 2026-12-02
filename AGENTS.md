# Quantum Lab: notes for agents and contributors

A FastAPI service with a React SPA: an Aer circuit lab with real-chip noise, an IBM calibration observatory and
an SQD chemistry experiment. Read `README.md` for what it does; this file is how to change it safely.

## Commands

```bash
uv sync                                    # Python 3.14, deps from uv.lock (add --group chem for chem/)
API_DOCS=1 uv run uvicorn app.main:app --reload   # API on :8000, docs at /docs
uv run ruff check . && uv run ruff format --check .
uv run mypy                                # config in pyproject.toml
uv run pytest -q                           # TEST_DATABASE_URL=… adds the Postgres tests (throwaway DB only)

cd web
npm ci && npm run dev                      # SPA with hot reload, proxies /api, /run, /health to :8000
npm run typecheck && npm run lint && npm test && npm run build

docker build .                             # the last stage runs every gate above inside Docker
docker compose up --build                  # local stack (target `runtime`, no gates)
```

CI (`.github/workflows/ci.yml`) runs all of these plus `pip-audit` and `npm audit --omit=dev`. A change is done
when they are green.

## Code map

| path | what |
|---|---|
| `app/main.py` | the app: health, `/run/*`, `/api/results`, routers, body cap, extras, SPA mount (last) |
| `app/circuits.py` | Bell/GHZ, the Aer runner and `SIM_LOCK` |
| `app/lab/` | `sim.py` parses, checks and transpiles visitor OpenQASM; `runner.py` runs a whole lab request in a forkserver child with limits; `child.py` is what the child runs; `routes.py` is `/api/lab/*` |
| `app/observatory/` | `devices.py` is the one device seam; `sources.py` reads calibration (IBM or the shipped fakes); `collect.py` the collector; `store.py` Postgres; `api.py` the public read API; `chain.py` best-chain search; `health.py` the score |
| `app/probes/` | forecast-vs-measured probe sets: `plan.py`, `circuits.py`, `run.py` (CLI, the only path to a QPU), `store.py`, `api.py` |
| `app/web.py` | the SPA mount: shell with `SITE_URL`/`SITE_SCRIPTS` tags, real 404 page, cache headers |
| `app/extras.py` | the `EXTRA_ROUTERS_DIR` hook for deployment-specific routers |
| `app/bodylimit.py`, `app/redact.py`, `app/observability.py` | request-body cap, secret scrubbing, Sentry (errors only) |
| `db/migrations/` | dbmate SQL |
| `chem/`, `scripts/` | the SQD pipeline and the IBM hardware scripts (run by hand) |
| `results/` | committed experiment data written by `scripts/sqd_n2.py`; do not hand-edit |
| `web/src/` | the SPA: `shell.ts` routes sections, `sections/<id>/` one folder per page with its `i18n.ts`, `quantum/` the dependency-free in-browser engine, `ui/` the UI parts |
| `tests/` | pytest; `test_*_db.py` need `TEST_DATABASE_URL` |

New work starts from the closest existing example:

| new | start from |
|---|---|
| an API router | `app/probes/api.py`, included in `app/main.py`, tested in `tests/test_probes.py` |
| a migration | `db/migrations/20261115160000_probes.sql` |
| a SPA section | `web/src/sections/machines/Machines.tsx` + its `i18n.ts`, routed in `web/src/shell.ts` |
| a Learn mission | `web/src/quantum/missions.ts` + `missions.i18n.ts`, checked by `missions.test.ts` |

## Conventions

- Python: ruff (lint and format) and mypy as configured in `pyproject.toml`; type every new function.
  Heavy libraries (qiskit, psycopg, sentry) are imported lazily where a process may not need them.
- Web: TypeScript `strict` with `noUncheckedIndexedAccess`, oxlint with jsx-a11y; no new runtime dependency
  without a reason. The entry chunk has a gzip budget in `vite.config.ts`: raise it with a reason, never drop it.
- UI strings live in `web/src/i18n.ts` (shell) and `web/src/sections/<id>/i18n.ts`, with every key in `en`, `uk`
  and `ru`. Cyrillic belongs only there.
- `web/src/quantum/` is the one in-browser engine (Qiskit bit order, up to 8 qubits): sections import it and never
  reimplement gates or bit order.
- Comments say why, not what changed or where a decision was discussed.
- Tests name the behaviour they prove. Never weaken a test to get green.

## Security invariants

Visitors send OpenQASM, and the web service is public. These hold, and each is enforced in one place:

- **Visitor circuits are never parsed or run in the app process.** `app/lab/runner.py` hands the raw source to a
  forkserver child, which parses, checks, transpiles and simulates it (`app/lab/child.py`) under `RLIMIT_CPU` (15 s),
  an address-space ceiling (Linux) and a 30 s wall clock, and is killed on overrun. Routes and extras call
  `runner.run(runner.lab_request(...))`, never `sim.prepare` themselves. A fork of the app is not an option: after Aer
  ran, its OpenMP pool makes a forked child hang. The child pins numpy's, OpenMP's and qiskit's thread pools to one
  thread, so an exhausted ceiling fails as a memory overrun rather than an abort.
- **Inputs are bounded before work starts** (`app/lab/sim.py`): source length, qubits and classical bits counted
  from the `qreg`/`creg` text (comments stripped, as the parser reads them as whitespace) before the parser
  allocates them, gates after inlining custom gates (nested gates
  blow up exponentially), no control flow, no opaque gates, a density-matrix cost cap, shots 1–10000. Includes
  are refused beyond the built-in `qelib1.inc` (`include_path=()`).
- **Request bodies are capped** at 64 KiB by `app/bodylimit.py`, before any route parses them.
- **One simulation at a time** for the whole process: every visitor-triggered simulation takes
  `app.circuits.SIM_LOCK` with `acquire(blocking=False)` and answers 429 when busy. Never block on it, never add a
  second lock. (The readiness probe's 16-shot Bell run is the one exception, cached for 30 s.)
- **The IBM token stays out of the web service and out of every output.** Only the collector and the probe/SQD
  scripts read `IBM_QUANTUM_TOKEN`; the compose files blank it for `web`. `app/redact.py` masks it, and the
  database password, in log lines, stored `error` columns and Sentry events. Public APIs never return a stored
  `error` text.
- **No QPU time from the web.** The web app never submits jobs; the collector reads calibration only. QPU time is
  spent only by `python -m app.probes.run --live` and `scripts/`, run by hand.
- **Paths from requests are matched first.** `/api/results/{id}` checks `RESULT_ID` before opening a file;
  device names and metrics are matched against patterns and whitelists; SQL takes values only as parameters.
- **API docs are off** unless `API_DOCS=1` (for development): the schema would list every route, extras included.
- `EXTRA_ROUTERS_DIR` and `SITE_SCRIPTS` are operator configuration, never visitor input: extras run with the
  app's privileges, and configured scripts land on every page.

## What not to break

- Mount order in `app/main.py`: API routers and extras first, the SPA last, so API paths win; a miss under
  `/api`, `/run` or `/health` stays a JSON 404.
- `/health/live` stays cheap and dependency-free; `/health/ready` checks Aer only, never the database.
- Without `DATABASE_URL` the app starts and `/api/observatory/*` and `/api/probes/*` answer 503.
- `app.observatory.devices.backend(name)` / `list_devices()` is the one device seam: latest stored calibration,
  else the snapshots shipped in `qiskit-ibm-runtime`. The lab reads only `.target`.
- `/api/results` drops `sqd_history`; the detail route returns it.
- The collector stores a snapshot only when a device's calibration timestamp changes; re-running is safe.
- Browser storage keys keep their current prefix: renaming them drops visitors' settings and progress.
- Migrations are additive; a destructive one needs its own plan.
