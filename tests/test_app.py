from fastapi.testclient import TestClient

from app.circuits import SIM_LOCK, bell, ghz, run_local
from app.main import app

client = TestClient(app)


def test_bell_only_correlated_outcomes():
    counts = run_local(bell(), shots=512)
    assert set(counts) <= {"00", "11"}
    assert sum(counts.values()) == 512


def test_ghz_only_all_zeros_or_ones():
    counts = run_local(ghz(4), shots=256)
    assert set(counts) <= {"0000", "1111"}


def test_health():
    assert client.get("/health/live").json()["status"] == "ok"
    r = client.get("/health/ready")
    assert r.status_code == 200 and r.json()["checks"]["aer"] == "ok"


def test_run_endpoints():
    r = client.post("/run/ghz", params={"qubits": 3, "shots": 100})
    assert r.status_code == 200
    assert sum(r.json()["counts"].values()) == 100
    assert client.post("/run/ghz", params={"qubits": 99}).status_code == 422


def test_results_api(tmp_path, monkeypatch):
    import json

    import app.main as m

    run = {"molecule": "N2", "source": "ideal", "sqd_history": [1.0], "error_mha": {"sqd": 5.0}}
    (tmp_path / "20261016T170718Z-ideal.json").write_text(json.dumps(run))
    monkeypatch.setattr(m, "RESULTS", tmp_path)

    runs = client.get("/api/results").json()
    assert [r["id"] for r in runs] == ["20261016T170718Z-ideal"]
    assert "sqd_history" not in runs[0]

    one = client.get("/api/results/20261016T170718Z-ideal").json()
    assert one["sqd_history"] == [1.0]
    assert client.get("/api/results/20261016T000000Z-nope").status_code == 404
    assert client.get("/api/results/..%2Fpyproject").status_code == 404


def test_busy_simulator_answers_429():

    with SIM_LOCK:
        assert client.post("/run/bell").status_code == 429
    assert client.post("/run/bell").status_code == 200
    assert client.post("/run/bell", params={"shots": 100_000}).status_code == 422


def test_sentry_off_without_dsn(monkeypatch):
    from app.observability import init_sentry

    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert init_sentry() is False


def _site(tmp_path):
    """A throwaway app with the SPA mounted over a fake build, an API route and an API miss."""
    from fastapi import FastAPI

    from app.web import mount_web

    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-Ab12Cd34.js").write_text("export {};")
    (tmp_path / "index.html").write_text(
        '<!doctype html><html lang="en"><head><title>t</title></head><body></body></html>'
    )
    (tmp_path / "icon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"/>')
    (tmp_path / "robots.txt").write_text("User-agent: *\nDisallow: /\n")
    api = FastAPI()
    mount_web(api, tmp_path)
    return TestClient(api)


def test_site_root_is_the_shell(tmp_path):
    response = _site(tmp_path).get("/")
    assert response.status_code == 200
    assert "data-status" not in response.text


def test_unknown_page_is_an_html_404(tmp_path):
    response = _site(tmp_path).get("/q-zz91x")
    assert response.status_code == 404
    assert response.headers["content-type"].startswith("text/html")
    assert '<html data-status="404"' in response.text


def test_missing_file_and_api_miss_stay_json_404(tmp_path):
    site = _site(tmp_path)
    for url in ("/assets/old-1234.js", "/api/nope", "/run/nope", "/health/nope"):
        response = site.get(url)
        assert response.status_code == 404, url
        assert response.headers["content-type"].startswith("application/json"), url


def test_robots_is_text_and_favicon_is_an_image(tmp_path):
    site = _site(tmp_path)
    robots = site.get("/robots.txt")
    assert robots.status_code == 200
    assert robots.headers["content-type"].startswith("text/plain")
    icon = site.get("/favicon.ico")
    assert icon.status_code == 200
    assert icon.headers["content-type"].startswith("image/svg+xml")


def test_hashed_assets_are_immutable_and_the_rest_revalidates(tmp_path):
    site = _site(tmp_path)
    asset = site.get("/assets/index-Ab12Cd34.js")
    assert asset.status_code == 200
    assert asset.headers["cache-control"] == "public, max-age=31536000, immutable"
    for url in ("/", "/index.html", "/robots.txt", "/icon.svg", "/favicon.ico"):
        assert site.get(url).headers["cache-control"] == "no-cache", url
    shell404 = site.get("/q-zz91x")
    assert shell404.headers["cache-control"] == "no-cache"
    gone = site.get("/assets/old.js")
    assert gone.status_code == 404
    assert gone.headers["content-type"].startswith("application/json")
    assert gone.json() == {"detail": "Not Found"}
    assert "immutable" not in gone.headers.get("cache-control", "")


def _main_with(monkeypatch, **env):
    import importlib

    for key in ("API_DOCS", "APP_VERSION"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    import app.main

    return importlib.reload(app.main)


def test_api_docs_are_off_by_default(monkeypatch):
    for env in ({}, {"APP_VERSION": "abc1234"}, {"API_DOCS": "0"}):
        try:
            client = TestClient(_main_with(monkeypatch, **env).app)
            for url in ("/docs", "/redoc", "/openapi.json"):
                assert client.get(url).status_code == 404, (env, url)
        finally:
            _main_with(monkeypatch)


def test_api_docs_on_with_the_flag(monkeypatch):
    try:
        flagged = _main_with(monkeypatch, APP_VERSION="abc1234", API_DOCS="1")
        assert TestClient(flagged.app).get("/docs").status_code == 200
        assert TestClient(flagged.app).get("/openapi.json").status_code == 200
    finally:
        _main_with(monkeypatch)
