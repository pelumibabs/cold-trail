"""Fit the built-in detectors and write coldtrail/weights.py and docs/weights.js.

Training months use seeds 1000 and up. They never overlap with the leaderboard seeds.
Run: python tools/train.py
"""

import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from coldtrail import Detector  # noqa: E402
from coldtrail.bank import run  # noqa: E402
from coldtrail.detectors import scorecard, spike  # noqa: E402
from coldtrail.ledger import SIGNALS  # noqa: E402
from coldtrail.score import SEEDS, evaluate  # noqa: E402

TRAIN = tuple(range(1000, 1006))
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


def fit_spike(steps=900):
    rng = random.Random(1)
    cur = {"bias": -0.6, "tau": 14.0, "carry": 0.4, "w": dict(size=0.8, drain=0.4, rush=0.5, relay=0.4, stranger=0.3, newborn=0.2, night=0.2)}
    spike.SPIKE = cur
    best = evaluate(spike.Spike, TRAIN).score
    for i in range(steps):
        heat = 0.35 * (1 - i / steps) + 0.05
        c = {
            "bias": round(min(0, cur["bias"] + rng.gauss(0, 0.3 * heat)), 3),
            "tau": round(min(60, max(4, cur["tau"] * math.exp(rng.gauss(0, heat)))), 2),
            "carry": round(min(1, max(0, cur["carry"] + rng.gauss(0, 0.5 * heat))), 3),
            "w": {k: round(max(0, v + (rng.random() < 0.5) * rng.gauss(0, 0.6 * heat)), 3) for k, v in cur["w"].items()},
        }
        spike.SPIKE = c
        s = evaluate(spike.Spike, TRAIN).score
        if s > best:
            best, cur = s, c
    print("spike", best, cur)
    return cur


if __name__ == "__main__":
    sc, sp = fit_scorecard(), fit_spike()
    head = "Written by tools/train.py. Do not edit by hand."
    (ROOT / "coldtrail/weights.py").write_text(f'"""{head}"""\n\nSCORECARD = {json.dumps(sc)}\nSPIKE = {json.dumps(sp)}\n')
    (ROOT / "docs/weights.js").write_text(f"// {head}\nglobalThis.COLD_TRAIL_WEIGHTS = {json.dumps({'scorecard': sc, 'spike': sp})};\n")
