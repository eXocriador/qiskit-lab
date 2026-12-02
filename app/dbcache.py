"""A small read-through cache over the observatory Postgres for the public read APIs.

Reads change only when the collector stores something, so a short in-process cache holds them; a bounded
semaphore keeps a flood from taking the database's connections. No database → 503.
"""

import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Any

from fastapi import HTTPException

from app.observatory import store


class DbCache:
    def __init__(self, *, ttl: float, size: int, connections: int, name: str) -> None:
        self.ttl, self.size, self.name = ttl, size, name
        self._items: OrderedDict[tuple, tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()
        self._connections = threading.BoundedSemaphore(connections)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()

    def read(self, key: tuple, fn: Callable[[Any], Any]) -> Any:
        import psycopg

        now = time.monotonic()
        with self._lock:
            hit = self._items.get(key)
            if hit and now - hit[0] < self.ttl:
                return hit[1]
        if not self._connections.acquire(timeout=5):
            raise HTTPException(503, f"{self.name} busy, try again")
        try:
            with store.connect() as conn:
                value = fn(conn)
        except (store.Unavailable, psycopg.Error):
            raise HTTPException(503, f"{self.name} database unavailable") from None
        finally:
            self._connections.release()
        with self._lock:
            self._items[key] = (now, value)
            self._items.move_to_end(key)
            while len(self._items) > self.size:
                self._items.popitem(last=False)
        return value
