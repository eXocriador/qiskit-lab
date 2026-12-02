# Quantum Lab

[![CI](https://github.com/eXocriador/qiskit-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/eXocriador/qiskit-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Python 3.14](https://img.shields.io/badge/python-3.14-blue.svg)
![Node 24](https://img.shields.io/badge/node-24-green.svg)

A small web lab around real IBM quantum hardware: how good today's chips are by their own calibration numbers,
and what that noise does to a circuit you build yourself. Not affiliated with IBM.

![The Machines page: IBM chips ranked by health score, from the calibration snapshots that ship with qiskit-ibm-runtime](docs/screenshot.png)

- **Calibration observatory.** A collector stores a device's published calibration (readout error, two-qubit gate
  error, T1/T2, broken qubits and couplers) in Postgres every few hours, scores the chips, shows the drift over
  time and finds the best n-qubit chain on a device. It reads calibration only and never spends QPU time. With an
  IBM token the data is live and builds a history; without one it is the calibration snapshots that ship with
  `qiskit-ibm-runtime`: one fixed point in the past, no drift.
- **Is the forecast honest?** The probe sets (`app/probes/`) check the calibration's own prediction. For a chain
  of qubits and a family of circuits (Bell, GHZ and mirror circuits), the predicted success probability is the
  product of `(1 - error)` over every gate and readout of the transpiled circuit, from the stored calibration;
  idling, crosstalk and leakage are ignored. The measured side is, by default, an Aer density-matrix simulation
  with that same calibration's noise, stored as simulated, so it tests the model against its own inputs. Only an
  explicit `--live` run (below) puts a real QPU result next to the forecast.
- **Noisy-vs-ideal lab.** Build a circuit in the browser (gates, steps, the state of every qubit) or paste
  OpenQASM 2, then run it twice on the Aer simulator: noise-free, and with the error model of a chosen chip and
  its physical layout. The noise comes from Aer's `NoiseModel.from_backend`: independent error channels per gate
  and a symmetric readout error. Crosstalk, leakage and drift during a run are not modelled, so the noisy counts
  are a rough estimate of what the chip would return, not a prediction.
- **Learn.** Ten short missions that explain superposition, entanglement, interference and measurement with the
  same composer, plus a library of classic circuits (Bell, GHZ, teleportation, Grover, QFT, ...).
- **SQD chemistry.** An N2 ground-state energy experiment with sample-based quantum diagonalization (PySCF →
  LUCJ circuit → samples → `qiskit-addon-sqd`). Committed in `results/`: random-sample and ideal (noise-free
  statevector) runs at two bond lengths, one run per source, so there is no spread to read. The real-QPU variant
  (`--source ibm`) is scripted but has no committed result. The Research page shows what is committed.

The UI speaks English, Ukrainian and Russian.

## Why another one

[IBM Quantum Composer](https://quantum.cloud.ibm.com/composer) runs your circuit on real hardware but needs an
account and a queue; [Quirk](https://algassert.com/quirk) is a superb instant simulator but knows nothing about
real devices. This lab sits between them: instant and account-free, and the noise it applies comes from the
calibration of a real chip, so you can see how far a circuit drifts from the ideal under hardware-like errors.
Without a token those chips are the shipped snapshots, so the numbers are one fixed past calibration, not today's.

## Quick start

With Docker (the web app, the collector and Postgres):

```bash
cp .env.example .env                                     # an IBM token is optional, see "IBM Quantum"
echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" >> .env  # the local database's password
docker compose up --build                                # http://localhost:8000
```

Compose builds the `runtime` target: the app image without the test gates. `docker build .` builds the last stage,
which runs the Python lint, type check and tests and the web typecheck, lint and tests first. Needs Docker with
BuildKit. The Python side runs on Linux and macOS only (the lab's child process sets resource limits with the
`resource` module; its memory ceiling works on Linux only, so deploy in a Linux container); on Windows use Docker
or WSL.

Without Docker, for development (Python 3.14 with [uv](https://docs.astral.sh/uv/), Node 24):

```bash
uv sync
API_DOCS=1 uv run uvicorn app.main:app --reload    # API on :8000, docs at /docs

cd web && npm ci && npm run dev         # the SPA with hot reload; proxies /api, /run, /health to :8000
```

`npm run build` writes `web/dist`, which the API serves on `/` when present. Without `DATABASE_URL` the app
still runs; only `/api/observatory/*` answers 503. Point it at any Postgres and apply `db/migrations` with
[dbmate](https://github.com/amacneil/dbmate) (`dbmate up`), as the compose file does.

## IBM Quantum

- **Not affiliated with IBM.** IBM and the device names belong to IBM.
- **Nothing needs an IBM account.** Without a token the observatory and the lab use the calibration snapshots
  of the fake backends that ship with `qiskit-ibm-runtime` (Apache-2.0). Those snapshots are the only IBM
  data this repository redistributes.
- **Your own token, your own terms.** With `IBM_QUANTUM_TOKEN` (an IBM Quantum Platform API key; the Open Plan
  is free) the collector reads live calibration of the devices your account can see. You use it under IBM's
  terms for your account. A public deployment with a token republishes that live calibration data through the
  public API and the pages: check IBM's terms before exposing one, or leave the token out.
- **Real hardware only from local scripts.** The web app never submits jobs. QPU time is spent only when you
  run one of these yourself:

```bash
set -a; . ./.env; set +a
uv run scripts/bell_ibm.py                                   # a Bell pair on the least busy device
uv run python -m app.probes.run --device ibm_kingston --live # the probe set, one job within a time budget (needs DATABASE_URL)
uv sync --group chem
uv run --group chem python -m scripts.sqd_n2 --source ibm --bond 2.2 --dry-run  # no quota used
```

## Layout

| path | role |
|---|---|
| `app/` | FastAPI service: Aer runner (`circuits.py`), routes and the SPA mount (`main.py`, `web.py`), the extras hook (`extras.py`), body cap and secret redaction |
| `app/lab/` | circuit lab: untrusted OpenQASM 2 run ideal and with a device's noise, in a child process with CPU, wall and memory limits |
| `app/observatory/` | calibration collector, Postgres store, API, health score, best-chain search; `devices.py` is the one device seam |
| `app/probes/` | probe circuits that check a device's calibration forecast against what it measures |
| `db/migrations/` | dbmate migrations |
| `chem/`, `scripts/` | the SQD pipeline for N2 and the IBM hardware scripts |
| `results/` | committed SQD runs (`*.json`), served by `/api/results` |
| `web/` | the SPA: Vite, React 19, Tailwind 4; `src/quantum/` is a dependency-free in-browser simulator (up to 8 qubits) |
| `tests/` | pytest for `app/` and `chem/` |

## Health score

The 0-100 score on the Machines page is `100 · (1 - median readout error)^10 · (1 - median two-qubit error)^20
· share of working qubits · share of working couplers` (`app/observatory/health.py`). The exponents stand for a
small circuit's worth of readouts and two-qubit gates; 75 and up is "good", 50 and up "fair". It ranks the
chips against each other; it is a heuristic, not a benchmark.

## Endpoints

| method | path | what |
|---|---|---|
| GET | `/health/live`, `/health/ready` | health (`ready` runs a 16-shot Bell circuit, cached 30 s) |
| POST | `/run/bell?shots=1024`, `/run/ghz?qubits=3&shots=1024` | Bell and GHZ (2–24 qubits) on Aer |
| GET | `/api/results`, `/api/results/{id}` | SQD runs, newest first; the detail includes the full history |
| GET | `/api/lab/devices` | devices the lab can imitate, and its limits |
| POST | `/api/lab/run` | OpenQASM 2 → ideal and noisy counts, transpiled depth, physical qubits |
| GET | `/api/observatory/devices[/{name}[/summary\|/history\|/chain?n=]]` | calibration, drift, best chain |
| GET | `/api/probes/devices`, `/api/probes/devices/{name}/runs\|latest`, `/api/probes/runs/{id}` | probe sets: predicted vs measured |

## Security model

The service has no accounts and stores nothing a visitor sends. Every simulation is bounded: `shots` 1–10000,
the lab caps qubits, gates and estimated cost, runs one simulation at a time (a busy simulator answers 429,
never queues) and parses and executes lab circuits in a separate process with CPU, wall-clock and memory ceilings.
Request bodies over 64 KiB are refused before parsing. OpenQASM includes beyond the built-in `qelib1.inc` are
refused. Result ids are matched against a strict pattern before any file is opened. The IBM token never reaches
the web service, and secrets are masked in logs and error reports. API docs (`/docs`, `/openapi.json`) are on
only with `API_DOCS=1`. Put a per-IP rate limit in front of `/run/*`
and `/api/lab/run` if you expose it publicly. The threat model and how to report a vulnerability:
[SECURITY.md](SECURITY.md).

## Configuration

All optional; see `.env.example`. `IBM_QUANTUM_TOKEN`, `IBM_QUANTUM_INSTANCE`, `DATABASE_URL`, `SENTRY_DSN`
(errors only, no traces or request data), `OBSERVATORY_PING_URL` (pinged after each collect), `RESULTS_DIR`,
`API_DOCS`, `PROBES_BUDGET_SECONDS`, `PROBES_MONTHLY_SECONDS`.

A deployment can add its own bits without changing the code; all three are read at start:

- `SITE_URL` sets `og:url` on the page.
- `SITE_SCRIPTS` is a JSON array of attribute objects, `[{"src": "https://…/widget.js", "async": true}]`: each
  becomes a `<script>` with those attributes on every page. Your CSP must allow them.
- `EXTRA_ROUTERS_DIR` names a directory of Python modules; each one that defines a FastAPI `router` is mounted,
  unless its optional `enabled()` returns false (files named `_*.py` and `test_*.py` are skipped). They run with
  the app's privileges: mount trusted code only, read-only.

## Tests

```bash
uv run pytest -q                                          # chem tests run only after `uv sync --group chem`
cd web && npm run typecheck && npm run lint && npm test

TEST_DATABASE_URL=postgres://user:password@localhost:5432/lab_test uv run pytest -q   # also the Postgres tests
```

`TEST_DATABASE_URL` must point at a throwaway database: the tests drop and recreate the `obs_*` and `probe_*`
tables in it. Without it the `*_db` modules are skipped. Never point it at a real one.

`docker build .` runs the same checks (without the Postgres tests) and fails on any of them. CI runs them on
every push, with `pip-audit` and `npm audit` on the locked dependencies.

```bash
uv run ruff check . && uv run ruff format --check . && uv run mypy   # lint, format and types
```

Contributions: [CONTRIBUTING.md](CONTRIBUTING.md). Notes for coding agents (and humans): [AGENTS.md](AGENTS.md).

## License

MIT, see [LICENSE](LICENSE). Third-party notices for the web bundle are generated at build time and served at
`/third-party-licenses.txt`; the Geist fonts are under the SIL Open Font License (`web/public/fonts/`).
