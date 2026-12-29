"""Do the spiking neurons help, or only the memory inside them?

Trains three versions of Flock the same way, six times each, and scores them on 40 months nobody
trained on. Every run draws 40 random sets of weights, keeps the best one and improves it:

  spiking      charge builds up, leaks away, fires at 1 and resets
  memory       the same leaking charge, but it never fires: a blocked transfer leaves it as it was
  no memory    each transfer is judged alone

Run: python tools/neurons.py   (about twenty minutes on four cores)
"""

import json
import math
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from statistics import mean, stdev

sys.path[:0] = [str(Path(__file__).resolve().parents[1]), str(Path(__file__).resolve().parent)]

from train import LIMITS, TRAIN, evolve  # noqa: E402

from coldtrail.detectors import flock  # noqa: E402
from coldtrail.score import SEEDS, evaluate  # noqa: E402

UNSEEN, STARTS, STEPS = range(9100, 9140), range(1, 7), 70
assert not set(UNSEEN) & {*SEEDS, *TRAIN}


class Memory(flock.Flock):
    def score(self, tx):
        ends = tx["sender"], tx["payee"]
        before = [self.charge.get(a) for a in ends]
        s = super().score(tx)
        if s >= 0.5:
            for a, charge in zip(ends, before):
                self.charge.pop(a, None)
                if charge:
                    self.charge[a] = charge
        return s


class NoMemory(flock.Flock):
    def level(self, account, hour):
        return 0.0


KINDS = {"spiking": flock.Flock, "memory": Memory, "no memory": NoMemory}


def rate(kind, weights, seed):
    flock.FLOCK = weights
    return evaluate(KINDS[kind], (seed,)).score


def attempt(job):
    """One training run from a random start, then forty new months."""
    kind, start = job
    rng = random.Random(start)  # the three kinds get the same 40 draws
    around = lambda x: round(x * math.exp(rng.gauss(0, 0.6)), 3)
    draw = lambda: {"bias": -around(0.5), "tau": around(24), "carry": min(3, around(0.5)), "jolt": around(0.2), "lonely": around(0.4), "fear": around(0.6), "memory": min(700, around(300)),
                    "w": {"size": around(0.4), "drain": around(0.4), "rush": around(0.8), "relay": around(0.1), "stranger": around(0.4), "newborn": 0, "night": around(0.4)}}
    trained = lambda many: [mean(rate(kind, w, s) for s in TRAIN) for w in many]
    draws = [draw() for _ in range(40)]
    scores = trained(draws)
    best = evolve(trained, kind, draws[scores.index(max(scores))], LIMITS, STEPS, start)
    return kind, start, best, [rate(kind, best, s) for s in UNSEEN]


if __name__ == "__main__":
    with ProcessPoolExecutor() as pool:
        got = list(pool.map(attempt, [(k, s) for s in STARTS for k in KINDS]))
    for kind in KINDS:
        runs = sorted(mean(m) for k, _, _, m in got if k == kind)
        print(f"{kind:10} mean {mean(runs):.1f}   runs", " ".join(f"{r:.1f}" for r in runs))
    # The same forty months for everyone, so compare month by month.
    by = {k: [mean(m[i] for kk, _, _, m in got if kk == k) for i in range(len(UNSEEN))] for k in KINDS}
    for a, b in (("spiking", "memory"), ("memory", "no memory")):
        gap = [x - y for x, y in zip(by[a], by[b])]
        print(f"{a} minus {b}: {mean(gap):+.1f} ± {stdev(gap) / len(gap) ** 0.5:.1f}, better in {sum(g > 0 for g in gap)} of {len(gap)} months")
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(got))
