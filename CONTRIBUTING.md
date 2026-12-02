# Contributing

Thanks for helping. Small, focused pull requests are easiest to review.

## Before you start

- For anything larger than a fix, open an issue first and say what you want to change and why.
- Security problems go through the private report in [SECURITY.md](SECURITY.md), never an issue.

## Set up

You need Python 3.14 with [uv](https://docs.astral.sh/uv/) and Node 24. The Python side runs on Linux and macOS
(on Windows use Docker or WSL).

```bash
uv sync
cd web && npm ci
```

`AGENTS.md` has the code map, the conventions and the invariants a change must keep. Read the section you touch.

## Checks

A pull request is ready when these pass locally; CI runs the same:

```bash
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest -q
cd web && npm run typecheck && npm run lint && npm test && npm run build
```

For changes to `app/observatory/store.py`, `app/probes/store.py` or `db/migrations/`, also run the Postgres tests
against a throwaway database: `TEST_DATABASE_URL=postgres://… uv run pytest -q`. They drop and recreate tables.

## Guidelines

- Add or change tests with the behaviour. A test name says what it proves.
- UI text goes into the `i18n.ts` dictionaries in all three languages (English, Ukrainian, Russian). If you cannot
  write one of them, leave the English text there and say so in the pull request.
- No new dependency without a reason in the pull request; a runtime one for the web app also has to fit the entry
  budget in `web/vite.config.ts`.
- Keep the security invariants in `AGENTS.md`. A change to the lab's limits, the sandbox or token handling needs
  a test that shows the limit holding.
- Commit messages: one line in the imperative, in English.

By contributing you agree that your work is licensed under the MIT license of this repository.
