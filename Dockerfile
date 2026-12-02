# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Python service on uv (FastAPI) with the SPA built in its own Node stage.
#
# Targets:
#   runtime   the app image, nothing else: `docker compose up --build` builds this one.
#   release   (last, the default) the same image, built only after every gate passed: the web typecheck, lint and
#             tests (`web-check`) and the Python lint, type check and tests (`test`). CI and deployments build this.
#
# Every base image is pinned by digest; the tag next to it says what it is and is what Dependabot bumps. The tags name
# the Debian codename (trixie): a bare `python:3.14-slim` would move to the next Debian release on its own.

# Tool images, as named stages so Dependabot sees and bumps them like any base image.
FROM ghcr.io/astral-sh/uv:0.13.12@sha256:9a080616fc96583cc7014041433121eec66b0e00d255a25b4d9ba81397716fbb AS uv
FROM ghcr.io/amacneil/dbmate:2.38.2@sha256:fb4fe7cabfe98cf864d63ce083867f3c303a8c1a022fcd69081439425706e909 AS dbmate

# ── frontend (SPA) ──────────────────────────────────────────────────────────
# A separate package in web/ with its own lock: Node lives only in these stages, the runtime takes dist/.
FROM node:25-trixie-slim@sha256:aabbe39553d15ede8a97cc60c9e1a97034ff772afcf696ea42b94e7f5f2ec71b AS web-deps
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM web-deps AS web
COPY web/ .
# The build fails when the entry JS is over its budget (vite.config.ts).
RUN npm run build \
 && node scripts/notices.mjs . dist/third-party-licenses.txt --title "Quantum Lab: third-party software notices" \
      --extra public/fonts/OFL-geist.txt

FROM web-deps AS web-check
COPY web/ .
RUN npm run typecheck && npm run lint && npm test && touch /tmp/web-checked

# ── shared base: user, dependencies from the lock ──────────────────────────
FROM python:3.15-slim-trixie@sha256:08a4c22c92b79ec821a7ad49768480039ee5b7accac3955228e75366e30abc8e AS base
# UV_COMPILE_BYTECODE=1 matters for non-root: the process cannot write `.pyc` into site-packages, so the modules are
# compiled at build time instead of in memory on every start.
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH="/app/.venv/bin:$PATH"

RUN useradd --uid 1000 --create-home --shell /usr/sbin/nologin app

WORKDIR /app
# Exactly the lock (`--frozen`), never "the latest". The project itself is not installed; the code comes from the
# working dir. uv and its cache are mounts, so neither ends up in a layer.
COPY pyproject.toml uv.lock ./
RUN --mount=from=uv,source=/uv,target=/usr/local/bin/uv \
    --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project --no-dev
COPY app ./app
COPY db ./db
# Experiment results, served by /api/results.
COPY results ./results

# ── gate: lint, types and tests on the same base ───────────────────────────
FROM base AS test
RUN --mount=from=uv,source=/uv,target=/usr/local/bin/uv \
    --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-project
COPY chem ./chem
COPY scripts ./scripts
COPY tests ./tests
# As non-root, like the runtime: root bypasses file permissions.
USER app
RUN ruff check --no-cache . && ruff format --no-cache --check . && mypy --cache-dir=/dev/null \
 && python -m pytest -q -p no:cacheprovider && touch /tmp/tests-passed

# ── runtime ────────────────────────────────────────────────────────────────
FROM base AS runtime
# Debian fixes newer than the base image.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
# SPA: app/main.py mounts web/dist on `/` if the dir exists.
COPY --from=web /web/dist ./web/dist
# Database migrations run with dbmate from this image (`dbmate up`, working directory /app).
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
# The base image's pip is not needed at runtime and only adds scanner findings. The path is absolute: `python` on
# PATH is the .venv, which has no pip.
RUN /usr/local/bin/python -m pip uninstall -y -q pip

# ARG in the last app stage: it changes with every commit and must not invalidate the install above.
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
USER app
EXPOSE 8000
# Neither wget nor curl is in the slim image, python is.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s --retries=5 \
  CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=4).status == 200 else 1)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

# ── release: the runtime image, only after every gate passed ───────────────
# BuildKit builds only the stages the target needs; these two copies make `test` and `web-check` part of it.
FROM runtime AS release
COPY --from=web-check /tmp/web-checked /tmp/gates/web-checked
COPY --from=test /tmp/tests-passed /tmp/gates/tests-passed
