"""Timing spike for #200: how long do 1,000 fights of 4 PCs against 6 goblins and a
goblin boss take? Prints the median and p95 over repeated forecasts.

    .venv/bin/python scripts/crucible_spike.py [repeats]
"""

import os
import platform
import statistics
import sys
import time

from app.domain.combat import Posture, run
from app.domain.combat.samples import spike_setup


def main(repeats: int) -> None:
    times = []
    for posture in Posture:
        for i in range(repeats):
            start = time.perf_counter()
            f = run(spike_setup(posture), base_seed=1000 + i)
            times.append(time.perf_counter() - start)
        print(
            f"{posture.value:9} wins {f.wins} deaths {f.deaths}"
            f" median rounds {f.median_rounds}"
        )
    times.sort()
    p95 = times[min(len(times) - 1, int(len(times) * 0.95))]
    print(
        f"python {platform.python_version()} · {platform.machine()}"
        f" · {os.cpu_count()} CPUs"
    )
    print(
        f"{len(times)} forecasts of 1,000 fights:"
        f" median {statistics.median(times):.2f}s, p95 {p95:.2f}s"
    )


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 5)
