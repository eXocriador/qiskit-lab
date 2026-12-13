import os
from typing import Any

from app.redact import redact_event


def _scrub(event: Any, _hint: Any) -> Any:
    return redact_event(event)


def init_sentry() -> bool:
    dsn = os.environ.get("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    import sentry_sdk

    # Errors only: no traces, no request data.
    sentry_sdk.init(
        dsn=dsn,
        release=os.environ.get("APP_VERSION") or None,
        traces_sample_rate=0,
        max_breadcrumbs=0,
        # Every category defaults to on in SDK 3, so each is named. Frame locals would carry DATABASE_URL and
        # IBM_QUANTUM_TOKEN out of the collector; bodies, cookies, headers and query strings carry credentials.
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "database_query_data": False,
            "queues": False,
            "stack_frame_variables": False,
            "graphql": {"document": False, "variables": False},
            "gen_ai": {"inputs": False, "outputs": False},
            "mcp": {"inputs": False, "outputs": False},
        },
        # Exception messages from a client library can still quote a URL or a header.
        before_send=_scrub,
    )
    return True
