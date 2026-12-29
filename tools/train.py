"""Fit the built-in detectors and write coldtrail/weights.py and docs/weights.js.

Training months use seeds 1000 and up. They never overlap with the leaderboard seeds.
Run: python tools/train.py
"""

import json
import math
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from coldtrail import Detector  # noqa: E402
from coldtrail.bank import run  # noqa: E402
from coldtrail.detectors import flock, scorecard, spike  # noqa: E402
from coldtrail.ledger import SIGNALS  # noqa: E402
from coldtrail.score import SEEDS, evaluate  # noqa: E402

TRAIN = tuple(range(1000, 1012))
assert not set(TRAIN) & set(SEEDS)


class Watch(Detector):
    name = "Watch"

    def score(self, tx):
        return 0.0


def fit_scorecard():
    rows = [([tx["signals"][k] for k in SIGNALS], y) for s in TRAIN for tx, y, _ in run(Watch(), s).log]
    pos = sum(y for _, y in rows)
    up = (len(rows) - pos) / pos / 4
    w, b = [0.0] * len(SIGNALS), 0.0
    rng = random.Random(0)
    for epoch in range(12):
        rng.shuffle(rows)
        lr = 0.1 / (1 + epoch)
        for x, y in rows:
            p = 1 / (1 + math.exp(-max(-30, min(30, b + sum(a * c for a, c in zip(w, x))))))
            g = lr * (y - p) * (up if y else 1)
            b += g
            w = [a + g * c - lr * 1e-4 * a for a, c in zip(w, x)]
    best = None
    for shift in [i * 0.25 for i in range(-16, 9)]:
        cand = {"bias": round(b + shift, 3), "w": {k: round(v, 3) for k, v in zip(SIGNALS, w)}}
        scorecard.SCORECARD = cand
        s = evaluate(scorecard.Scorecard, TRAIN).score
        if best is None or s > best[0]:
            best = (s, cand)
    print("scorecard", best)
    return best[1]


def _try(job):
    """Score one set of weights on one training month. Runs in a worker process."""
    name, weights, seed = job
    module = {"spike": spike, "flock": flock}[name]
    setattr(module, name.upper(), weights)
    return evaluate(getattr(module, name.title()), (seed,)).score


def in_parallel(pool, name):
    """Rate many sets of weights at once: the mean score over the training months."""
    def rate(many):
        got = list(pool.map(_try, [(name, w, s) for w in many for s in TRAIN], chunksize=3))
        return [sum(got[i * len(TRAIN):(i + 1) * len(TRAIN)]) / len(TRAIN) for i in range(len(many))]
    return rate


def evolve(rate, name, start, limits, steps, seed=1):
    """Change a few weights at random, keep the change if the training months go better."""
    rng, width = random.Random(seed), 4
    cur, best = start, rate([start])[0]
    for i in range(steps):
        heat = 0.4 * (1 - i / steps) + 0.04

        def nudge(k, v):
            if rng.random() < 0.55:
                return v
            low, high = limits.get(k, (0, 3))
            v = v * math.exp(rng.gauss(0, heat)) if low > 0 else v + rng.gauss(0, 0.5 * heat)
            return round(min(high, max(low, v)), 3)

        many = [{k: {s: nudge(s, x) for s, x in v.items()} if k == "w" else nudge(k, v) for k, v in cur.items()} for _ in range(width)]
        for score, w in zip(rate(many), many):
            if score > best:
                best, cur = score, w
    print(name, round(best, 1), cur, flush=True)
    return cur


SPIKE_START = {"bias": -0.444, "tau": 11.16, "carry": 0.935, "w": {"size": 0.574, "drain": 0.578, "rush": 1.244, "relay": 0, "stranger": 0.506, "newborn": 0, "night": 0.477}}
FLOCK_START = {"bias": -0.453, "tau": 21.109, "carry": 0.898, "jolt": 0.01, "lonely": 0.468, "fear": 0.821, "memory": 669.744, "w": {"size": 0.265, "drain": 0.816, "rush": 0.895, "relay": 0.017, "stranger": 0.177, "newborn": 0, "night": 0.508}}
LIMITS = {"bias": (-3, 0), "tau": (2, 200), "memory": (50, 700)}


if __name__ == "__main__":
    # The processes are started first, so every worker has its own copy of the detectors.
    with ProcessPoolExecutor() as pool:
        sc = fit_scorecard()
        sp = evolve(in_parallel(pool, "spike"), "spike", SPIKE_START, LIMITS, 45)
        fl = evolve(in_parallel(pool, "flock"), "flock", FLOCK_START, LIMITS, 70)
    head = "Written by tools/train.py. Do not edit by hand."
    (ROOT / "coldtrail/weights.py").write_text(f'"""{head}"""\n\nSCORECARD = {json.dumps(sc)}\nSPIKE = {json.dumps(sp)}\nFLOCK = {json.dumps(fl)}\n')
    (ROOT / "docs/weights.js").write_text(f"// {head}\nglobalThis.COLD_TRAIL_WEIGHTS = {json.dumps({'scorecard': sc, 'spike': sp, 'flock': fl})};\n")
