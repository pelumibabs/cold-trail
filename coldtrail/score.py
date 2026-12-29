"""Turn a simulated month into one number."""

from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict, dataclass
from math import sqrt
from random import SystemRandom
from statistics import mean, stdev

from .bank import TACTICS, run
from .booth import Booth
from .detector import BLOCK_AT, Detector

SEEDS = (11, 22, 33, 44, 55, 66, 77, 88)
FRESH = 40  # how many new months the ranking is played on
RARE = range(7_000, 7_020)  # months with one campaign a week in place of eight
FRICTION = 1000  # blocking 1% of good transfers costs 10 points


@dataclass
class Score:
    score: float
    error: float  # the standard error of the score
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
    """Seeds nobody can have trained on, because they are drawn now, and too many to try them all."""
    return [SystemRandom().getrandbits(128) for _ in range(FRESH)]


def _summary(months: list[dict]) -> Score:
    avg = lambda k: mean(m[k] for m in months)
    return Score(
        score=round(avg("score"), 1),
        error=round(stdev(m["score"] for m in months) / sqrt(len(months)), 1) if len(months) > 1 else 0.0,
        saved=round(avg("saved"), 4),
        false_blocks=round(avg("false"), 4),
        by_tactic={t: round(avg(t), 4) for t in TACTICS},
    )


def evaluate(make, seeds=SEEDS) -> Score:
    """A new detector for every month, averaged over the seeds. Quick, for training: nothing is kept apart."""
    return _summary([_month(make(), s) for s in seeds])


def _official(job: tuple) -> dict:
    key, seed, rare = job
    with Booth(key) as booth:
        if not rare:
            return _month(booth, seed)
        blocks = [is_fraud for _, is_fraud, s in run(booth, seed, per_week=1).log if s >= BLOCK_AT]
        return {"blocks": len(blocks), "right": sum(blocks)}


def referee(key: str, fresh: list[int]) -> dict:
    """The scores that count, on months nobody had seen. Every month gets a process of its own, away from the simulator."""
    jobs = [(key, s, False) for s in (*SEEDS, *fresh)] + [(key, s, True) for s in RARE]
    with ProcessPoolExecutor() as pool:
        got = list(pool.map(_official, jobs))
    public, new, rare = got[:len(SEEDS)], got[len(SEEDS):-len(RARE)], got[-len(RARE):]
    return {**_summary(new).as_dict(), "public": _summary(public).score,
            "right_when_rare": round(sum(m["right"] for m in rare) / max(1, sum(m["blocks"] for m in rare)), 4)}
