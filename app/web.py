"""The SPA mount: the shell for `/`, a real 404 page for any other page path, JSON for the API and for files.

Deployment-specific bits of the shell come from the environment at start, so one image serves any site:
- `SITE_URL` adds `<meta property="og:url">`;
- `SITE_SCRIPTS` is a JSON array of attribute objects, `[{"src": "https://…/widget.js", "async": true}]`; each
  becomes a `<script>` before `</body>` (`true` → a bare attribute, `false` → left out). Your CSP must allow them.
A malformed value stops the start.
"""

import hashlib
import json
import os
from collections.abc import Mapping
from html import escape
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.types import Scope

# Paths that belong to the API: a miss there is a JSON 404, never a page.
API_PREFIXES = ("api", "run", "health")

# Vite names every file under assets/ by its content hash: cache it for a year. Everything else (the shell,
# icons, robots, licences) revalidates by ETag; never no-store, which blocks bfcache.
IMMUTABLE = "public, max-age=31536000, immutable"


SHELL_PATHS = {"", ".", "index.html"}


class SiteConfigError(ValueError):
    pass


def _attrs(attrs: object) -> str:
    if not isinstance(attrs, dict) or not attrs:
        raise SiteConfigError("SITE_SCRIPTS: each entry is a non-empty object of attributes")
    out = []
    for name, value in attrs.items():
        if not isinstance(name, str) or not name.replace("-", "").isalnum():
            raise SiteConfigError(f"SITE_SCRIPTS: bad attribute name {name!r}")
        if value is True:
            out.append(name)
        elif isinstance(value, str):
            out.append(f'{name}="{escape(value, quote=True)}"')
        elif value is not False:
            raise SiteConfigError(f"SITE_SCRIPTS: attribute {name} must be a string or a boolean")
    return " ".join(out)


def site_html(env: Mapping[str, str] | None = None) -> tuple[str, str]:
    """(tags for `<head>`, tags for the end of `<body>`) from `SITE_URL` and `SITE_SCRIPTS`."""
    env = os.environ if env is None else env
    site_url = env.get("SITE_URL", "").strip().rstrip("/")
    if site_url and not site_url.startswith(("https://", "http://")):
        raise SiteConfigError("SITE_URL must start with https:// or http://")
    scripts: object = []
    if raw := env.get("SITE_SCRIPTS", "").strip():
        try:
            scripts = json.loads(raw)
        except ValueError as e:
            raise SiteConfigError(f"SITE_SCRIPTS is not JSON: {e}") from None
    if not isinstance(scripts, list):
        raise SiteConfigError("SITE_SCRIPTS must be a JSON array")
    head = f'<meta property="og:url" content="{escape(site_url, quote=True)}/" />' if site_url else ""
    body = "".join(f"<script {_attrs(a)}></script>" for a in scripts)
    return head, body


def render_shell(shell: str, head: str, body: str) -> str:
    if head:
        shell = shell.replace("</head>", f"{head}</head>", 1)
    if body:
        shell = shell.replace("</body>", f"{body}</body>", 1)
    return shell


class Web(StaticFiles):
    """Static files plus the shell with this site's tags, and the not-found face: the same shell marked
    `data-status="404"`, which the SPA draws as a page."""

    def __init__(self, directory: Path) -> None:
        super().__init__(directory=directory, html=True)
        built = (Path(directory) / "index.html").read_text(encoding="utf-8")
        self._shell = render_shell(built, *site_html())
        self._etag = '"' + hashlib.sha256(self._shell.encode()).hexdigest()[:20] + '"'
        self._missing = self._shell.replace("<html", '<html data-status="404"', 1)

    async def get_response(self, path: str, scope: Scope) -> Response:
        if path in SHELL_PATHS and scope["method"] in ("GET", "HEAD"):
            headers = {"cache-control": "no-cache", "etag": self._etag}
            if_none_match = dict(scope["headers"]).get(b"if-none-match", b"").decode("latin-1")
            if self._etag in if_none_match:
                return Response(status_code=304, headers=headers)
            return HTMLResponse(self._shell, headers=headers)
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
            # A missing file (it has an extension) or an API path stays a JSON 404.
            if path.split("/", 1)[0] in API_PREFIXES or "." in path.rsplit("/", 1)[-1]:
                raise
            return HTMLResponse(self._missing, status_code=404, headers={"cache-control": "no-cache"})
        hashed = path.startswith("assets/") and response.status_code in (200, 304)
        response.headers["cache-control"] = IMMUTABLE if hashed else "no-cache"
        return response


def mount_web(app: FastAPI, dist: Path) -> None:
    """Mount the built SPA on `/`, last, so the API routes win."""
    icon = dist / "icon.svg"
    if icon.is_file():
        # Browsers still ask for /favicon.ico: the answer is the icon itself, never the shell.
        @app.get("/favicon.ico", include_in_schema=False)
        def favicon() -> FileResponse:
            return FileResponse(icon, media_type="image/svg+xml", headers={"cache-control": "no-cache"})

    app.mount("/", Web(dist), name="web")
