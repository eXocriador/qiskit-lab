"""Optional routers from outside the code tree, for deployment-specific routes (a chat-bot gateway, a webhook).

`EXTRA_ROUTERS_DIR` names a directory. Every `*.py` file in it, except `_*.py` and `test_*.py`, is imported as
`extra_routers.<name>` and must define `router` (a FastAPI `APIRouter`); an optional `enabled()` function can switch
it off, for example when its key is not configured. The modules run with the app's privileges: mount only code you
trust, read-only.

A missing directory is logged and skipped, so the image still starts without the mount (a smoke test of a fresh
image runs without volumes). A module without `router` stops the start.
"""

import importlib.util
import logging
import os
import sys
from pathlib import Path

from fastapi import APIRouter, FastAPI

log = logging.getLogger(__name__)
PACKAGE = "extra_routers"


class ExtraError(RuntimeError):
    pass


def modules(directory: Path) -> list[Path]:
    return sorted(p for p in directory.glob("*.py") if p.is_file() and not p.name.startswith(("_", "test_")))


def load(path: Path) -> object:
    name = f"{PACKAGE}.{path.stem}"
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise ExtraError(f"{path}: cannot be imported")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def mount_extras(app: FastAPI, directory: str | None = None) -> list[str]:
    """Mount the routers of `directory` (default: `EXTRA_ROUTERS_DIR`); returns the names mounted."""
    raw = os.environ.get("EXTRA_ROUTERS_DIR", "") if directory is None else directory
    if not raw.strip():
        return []
    root = Path(raw.strip())
    if not root.is_dir():
        log.warning("EXTRA_ROUTERS_DIR %s is not a directory; no extra routers mounted", root)
        return []
    mounted = []
    for path in modules(root):
        module = load(path)
        router = getattr(module, "router", None)
        if not isinstance(router, APIRouter):
            raise ExtraError(f"{path}: defines no `router` (a fastapi.APIRouter)")
        enabled = getattr(module, "enabled", None)
        if callable(enabled) and not enabled():
            log.info("extra router %s is disabled", path.stem)
            continue
        app.include_router(router)
        mounted.append(path.stem)
    if mounted:
        log.info("extra routers mounted: %s", ", ".join(mounted))
    return mounted
