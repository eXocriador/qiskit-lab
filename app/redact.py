"""Keep secrets out of logs, stored error text and error reports.

The IBM token and the database password live only in the environment of the processes that need them (the
collector and the probe runner; compose blanks the token for the web service). An exception from a client
library can still quote a URL or a header, so every text that leaves the process through a log line, an
`error` column or a Sentry event passes `redact` first.
"""

import contextlib
import logging
import os
from typing import Any
from urllib.parse import urlsplit

MASK = "[redacted]"
# Shorter values are not secrets worth masking, and masking them would shred ordinary text.
MIN_LENGTH = 8


def secrets(env: dict[str, str] | None = None) -> list[str]:
    env = dict(os.environ) if env is None else env
    found = [env.get("IBM_QUANTUM_TOKEN", "").strip()]
    url = env.get("DATABASE_URL", "").strip()
    if url:
        with contextlib.suppress(ValueError):
            found.append(urlsplit(url).password or "")
    return sorted({s for s in found if len(s) >= MIN_LENGTH}, key=len, reverse=True)


def redact(text: str, env: dict[str, str] | None = None) -> str:
    for secret in secrets(env):
        text = text.replace(secret, MASK)
    return text


def redact_event(value: Any) -> Any:
    """Every string inside a JSON-like structure (a Sentry event), redacted."""
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, dict):
        return {k: redact_event(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [redact_event(v) for v in value]
    return value


class RedactFilter(logging.Filter):
    """A handler filter: the formatted message and traceback of every record, redacted."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # noqa: BLE001 — a malformed log call must not raise into the code that logged
            message = f"{record.msg} {record.args!r}"
        record.msg = redact(message)
        record.args = None
        if record.exc_info:
            record.exc_text = redact(logging.Formatter().formatException(record.exc_info))
        return True


def install() -> None:
    """Attach the filter to every handler of the root logger (call after `logging.basicConfig`)."""
    for handler in logging.getLogger().handlers:
        if not any(isinstance(f, RedactFilter) for f in handler.filters):
            handler.addFilter(RedactFilter())
