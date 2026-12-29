"""Turn a simulated month into one number."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from random import SystemRandom
from statistics import mean, stdev

from .bank import TACTICS, run
from .detector import Detector

SEEDS = (11, 22, 33, 44, 55, 66, 77, 88)
FRESH = 20  # how many new months to draw, to catch detectors tuned to the eight public ones
FRICTION = 1000  # blocking 1% of good transfers costs 10 points


@dataclass
class Score:
    score: float
    spread: float
    saved: float
    false_blocks: float
    by_tactic: dict[str, float]

    def as_dict(self) -> dict:
        return asdict(self)


def _month(detector: Detector, seed: int) -> dict:
    r = run(detector, seed)
    def saved(cs):
        return max(0.0, 1 - sum(c.stolen for c in cs) / sum(c.loot for c in cs))
    # Average over tactics, so a week with bigger victims does not drown out the others.
    by = {t: saved([c for c in r.campaigns if c.tactic == t]) for t in TACTICS}
    s, f = mean(by.values()), r.blocked_legit / r.legit
    return {"score": 100 * s - FRICTION * f, "saved": s, "false": f, **by}


def fresh_months() -> list[int]:
    """Seeds nobody can have trained on, because they are drawn now."""
    return SystemRandom().sample(range(10**6, 10**9), FRESH)


def evaluate(cls: type[Detector], seeds=SEEDS) -> Score:
    """A fresh detector for every month, averaged over the seeds."""
    months = [_month(cls(), s) for s in seeds]
    avg = lambda k: mean(m[k] for m in months)
    return Score(
        score=round(avg("score"), 1),
        spread=round(stdev(m["score"] for m in months), 1) if len(months) > 1 else 0.0,
        saved=round(avg("saved"), 4),
        false_blocks=round(avg("false"), 4),
        by_tactic={t: round(avg(t), 4) for t in TACTICS},
    )
