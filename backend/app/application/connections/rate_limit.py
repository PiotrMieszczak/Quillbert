import threading
from collections import defaultdict, deque

from app.domain.shared import RateLimited
from app.ports.clock import Clock


class RateLimit:
    """At most `limit` hits per key in any `window_s` seconds.

    shortcut: counts in this process only, so each worker allows its own `limit`;
    move the count to Postgres if the API ever runs more than one process.
    """

    def __init__(self, clock: Clock, *, limit: int, window_s: float) -> None:
        self._clock = clock
        self._limit = limit
        self._window_s = window_s
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        # Sync routes run in a threadpool: without it, parallel hits pass the check.
        self._lock = threading.Lock()

    def hit(self, key: str) -> None:
        """Count one hit, or raise RateLimited without counting it."""
        with self._lock:
            now = self._clock.now().timestamp()
            hits = self._hits[key]
            while hits and now - hits[0] >= self._window_s:
                hits.popleft()
            if len(hits) >= self._limit:
                raise RateLimited("too many tries; wait a minute")
            hits.append(now)
