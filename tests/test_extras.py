"""Deployment-specific routers from EXTRA_ROUTERS_DIR."""

import importlib
import logging
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.extras import ExtraError, mount_extras

ROUTER = """
from fastapi import APIRouter

router = APIRouter()


@router.get("/internal/{name}")
def hello() -> dict:
    return {{"from": "{name}"}}
"""


def write(directory: Path, name: str, body: str) -> None:
    (directory / f"{name}.py").write_text(body)


def test_a_module_with_a_router_is_mounted(tmp_path: Path) -> None:
    write(tmp_path, "hello", ROUTER.format(name="hello"))
    app = FastAPI()
    assert mount_extras(app, str(tmp_path)) == ["hello"]
    assert TestClient(app).get("/internal/hello").json() == {"from": "hello"}


def test_enabled_false_keeps_it_out(tmp_path: Path) -> None:
    write(tmp_path, "off", ROUTER.format(name="off") + "\n\ndef enabled() -> bool:\n    return False\n")
    app = FastAPI()
    assert mount_extras(app, str(tmp_path)) == []
    assert TestClient(app).get("/internal/off").status_code == 404


def test_tests_and_private_files_are_not_imported(tmp_path: Path) -> None:
    write(tmp_path, "test_hello", "raise RuntimeError('a test module must not be imported')")
    write(tmp_path, "_helper", "raise RuntimeError('a private module must not be imported')")
    assert mount_extras(FastAPI(), str(tmp_path)) == []


def test_unset_means_no_extras(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("EXTRA_ROUTERS_DIR", raising=False)
    assert mount_extras(FastAPI()) == []


def test_a_missing_directory_warns_and_starts(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING, logger="app.extras"):
        assert mount_extras(FastAPI(), str(tmp_path / "nope")) == []
    assert "not a directory" in caplog.text


def test_a_module_without_a_router_stops_the_start(tmp_path: Path) -> None:
    write(tmp_path, "broken", "x = 1\n")
    with pytest.raises(ExtraError, match=r"broken\.py: defines no `router`"):
        mount_extras(FastAPI(), str(tmp_path))


def test_the_app_mounts_extras_from_the_environment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import app.main

    write(tmp_path, "ping", ROUTER.format(name="ping"))
    monkeypatch.setenv("EXTRA_ROUTERS_DIR", str(tmp_path))
    try:
        main = importlib.reload(app.main)
        assert TestClient(main.app).get("/internal/ping").json() == {"from": "ping"}
    finally:
        monkeypatch.delenv("EXTRA_ROUTERS_DIR")
        importlib.reload(app.main)
