"""Site tags at runtime, the request-body cap, and secrets kept out of logs, stored errors, reports and answers."""

import json
import logging
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app import redact
from app.bodylimit import MAX_BODY, BodyLimit
from app.main import app
from app.web import SiteConfigError, mount_web, site_html

SHELL = '<!doctype html><html lang="en"><head><title>t</title></head><body><div id="root"></div></body></html>'
TOKEN = "ibm-token-0123456789abcdef"


def site(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, **env: str) -> TestClient:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text(SHELL)
    for key in ("SITE_URL", "SITE_SCRIPTS"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    api = FastAPI()
    mount_web(api, dist)
    return TestClient(api)


def test_without_config_the_shell_is_the_built_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert site(tmp_path, monkeypatch).get("/").text == SHELL


def test_site_url_and_scripts_reach_the_shell_and_the_404(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    scripts = [{"src": "https://widget.example/w.js", "data-x": 'a"><script>', "async": True, "defer": False}]
    client = site(tmp_path, monkeypatch, SITE_URL="https://lab.example/", SITE_SCRIPTS=json.dumps(scripts))
    for response in (client.get("/"), client.get("/index.html"), client.get("/no-such-page")):
        html = response.text
        assert '<meta property="og:url" content="https://lab.example/" /></head>' in html
        assert (
            '<script src="https://widget.example/w.js" data-x="a&quot;&gt;&lt;script&gt;" async></script></body>'
            in html
        )
        assert "defer" not in html
    assert client.get("/no-such-page").status_code == 404


@pytest.mark.parametrize(
    "scripts",
    ["{not json", '{"src": "x"}', '["a string"]', "[{}]", '[{"on load": "x"}]', '[{"a": 1}]'],
)
def test_malformed_scripts_fail_the_start(scripts: str) -> None:
    with pytest.raises(SiteConfigError):
        site_html({"SITE_SCRIPTS": scripts})


def test_a_site_url_that_is_not_http_fails() -> None:
    with pytest.raises(SiteConfigError):
        site_html({"SITE_URL": "javascript:alert(1)"})
    assert (
        site_html({"SITE_URL": "https://lab.example"})[0] == '<meta property="og:url" content="https://lab.example/" />'
    )


def test_the_shell_revalidates_by_etag(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    client = site(tmp_path, monkeypatch, SITE_URL="https://lab.example")
    first = client.get("/")
    assert first.headers["cache-control"] == "no-cache"
    assert client.get("/", headers={"if-none-match": first.headers["etag"]}).status_code == 304
    assert client.post("/").status_code == 405


def test_an_oversized_body_is_413_before_parsing() -> None:
    client = TestClient(app)
    big = {"qasm": "x" * (MAX_BODY + 1), "device": "ibm_kingston"}
    response = client.post("/api/lab/run", json=big)
    assert response.status_code == 413
    assert response.json() == {"detail": "request body too large"}


def test_a_chunked_body_is_cut_when_it_runs_over() -> None:
    seen: list[int] = []
    inner = FastAPI()

    @inner.post("/echo")
    async def echo(request: Request) -> dict:
        body = await request.body()
        seen.append(len(body))
        return {"n": len(body)}

    client = TestClient(BodyLimit(inner, max_body=100))

    def chunks():  # no Content-Length: the client sends it chunked
        yield b"x" * 60
        yield b"x" * 60

    response = client.post("/echo", content=chunks())
    assert response.status_code == 413
    assert seen == []
    assert client.post("/echo", content=b"x" * 100).json() == {"n": 100}
    assert client.post("/echo", headers={"content-length": "abc"}, content=b"x").status_code == 413


def test_redact_masks_the_token_and_the_database_password() -> None:
    env = {"IBM_QUANTUM_TOKEN": TOKEN, "DATABASE_URL": "postgres://lab:s3cret-password@db:5432/lab"}
    text = f"401 for token={TOKEN} at postgres://lab:s3cret-password@db"
    out = redact.redact(text, env)
    assert TOKEN not in out and "s3cret-password" not in out
    assert out.count(redact.MASK) == 2
    assert redact.redact("short", {"IBM_QUANTUM_TOKEN": "abc"}) == "short"


def test_log_lines_and_tracebacks_are_redacted(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", TOKEN)
    caplog.handler.addFilter(redact.RedactFilter())
    log = logging.getLogger("test.redact")
    try:
        raise RuntimeError(f"bad key {TOKEN}")
    except RuntimeError:
        log.exception("collect failed with %s", TOKEN)
    assert TOKEN not in caplog.text
    assert redact.MASK in caplog.text


def test_stored_errors_are_redacted(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.observatory import store

    monkeypatch.setenv("IBM_QUANTUM_TOKEN", TOKEN)
    executed: list[tuple] = []

    class Conn:
        def transaction(self) -> object:
            from contextlib import nullcontext

            return nullcontext()

        def execute(self, query: str, params: tuple) -> None:
            executed.append(params)

    store.finish_run(Conn(), 1, 0, 0, f"Unauthorized: {TOKEN}")  # type: ignore[arg-type]
    assert TOKEN not in str(executed)


def test_sentry_events_are_redacted(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.observability import _scrub

    monkeypatch.setenv("IBM_QUANTUM_TOKEN", TOKEN)
    event = {"exception": {"values": [{"value": f"401 {TOKEN}"}]}, "extra": [TOKEN, 3]}
    assert TOKEN not in json.dumps(_scrub(event, None))


def test_a_malformed_log_call_does_not_raise_through_the_filter(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", TOKEN)
    caplog.handler.addFilter(redact.RedactFilter())
    logging.getLogger("test.redact").warning("%s and %s", TOKEN)  # noqa: PLE1206 — one argument short on purpose
    assert TOKEN not in caplog.text
    assert redact.MASK in caplog.text


def test_probe_store_errors_are_redacted(monkeypatch: pytest.MonkeyPatch) -> None:
    from contextlib import nullcontext

    from app.probes import store as probe_store

    monkeypatch.setenv("IBM_QUANTUM_TOKEN", TOKEN)
    executed: list[tuple] = []

    class Cursor:
        def __enter__(self) -> "Cursor":
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

        def execute(self, query: str, params: tuple) -> None:
            executed.append(params)

    class Conn:
        def transaction(self) -> object:
            return nullcontext()

        def cursor(self) -> Cursor:
            return Cursor()

    probe_store.finish_run(Conn(), 1, None, error=f"job failed: {TOKEN}")  # type: ignore[arg-type]
    assert executed and TOKEN not in str(executed)


def test_probe_cli_prints_a_failure_without_the_token(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from app.probes import run

    monkeypatch.setenv("IBM_QUANTUM_TOKEN", TOKEN)

    def broken(*_args: object, **_kwargs: object) -> object:
        raise RuntimeError(f"401 Unauthorized for token {TOKEN}")

    monkeypatch.setattr(run, "_main", broken)
    assert run.main(["--collect", "1"]) == 1
    err = capsys.readouterr().err
    assert "RuntimeError" in err and TOKEN not in err


def test_readiness_does_not_return_the_simulator_error(monkeypatch: pytest.MonkeyPatch) -> None:
    from app import main

    def broken(*_args: object, **_kwargs: object) -> dict[str, int]:
        raise RuntimeError(f"aer exploded near {TOKEN}")

    monkeypatch.setattr(main, "run_local", broken)
    monkeypatch.setitem(main._ready, "until", 0.0)
    response = TestClient(main.app).get("/health/ready")
    assert response.status_code == 503
    assert "exploded" not in response.text and TOKEN not in response.text
