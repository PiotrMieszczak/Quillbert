from datetime import UTC, datetime, timedelta

import pytest
from app.application.connections import RateLimit
from app.domain.shared import RateLimited


class StepClock:
    def __init__(self) -> None:
        self.instant = datetime(2026, 11, 29, tzinfo=UTC)

    def now(self) -> datetime:
        return self.instant


def test_hits_count_per_key_and_free_up_after_the_window() -> None:
    clock = StepClock()
    limit = RateLimit(clock, limit=2, window_s=60)
    limit.hit("gm")
    limit.hit("gm")
    limit.hit("rival")
    with pytest.raises(RateLimited):
        limit.hit("gm")

    clock.instant += timedelta(seconds=59)
    with pytest.raises(RateLimited):
        limit.hit("gm")
    clock.instant += timedelta(seconds=1)
    limit.hit("gm")  # the first two are 60 s old now
