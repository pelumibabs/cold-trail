"""Grow the boosted trees behind Thicket and write coldtrail/trees.py and docs/trees.js.

It trains on simulated months 5000 to 5029 and picks its cut-off on months 1000 to 1011.
Neither overlaps with the leaderboard seeds. This is the only file that needs scikit-learn.
Run: pip install scikit-learn && python tools/grow.py
"""

import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
if not (ROOT / "coldtrail/trees.py").exists():
    (ROOT / "coldtrail/trees.py").write_text("THICKET = {}\n")

from coldtrail.bank import run  # noqa: E402
from coldtrail.detectors import thicket  # noqa: E402
from coldtrail.score import SEEDS, evaluate  # noqa: E402

GROW, CUT, UNSEEN = range(5000, 5030), range(1000, 1012), range(9100, 9140)
assert not {*GROW, *CUT} & {*SEEDS, *UNSEEN}
RATE, FRAUD_COUNTS = 0.12, 15


class Watch(thicket.Thicket):
    """Lets everything through and writes down what it saw."""

    def __init__(self):
        super().__init__()
        self.rows = []

    def score(self, tx):
        self.rows.append(self.look(tx))
        self.remember(tx)
        return 0.0


def month(seed):
    d = Watch()
    return d.rows, [int(y) for _, y, _ in run(d, seed).log]


def try_cut(job):
    trees, seed = job
    thicket.THICKET = trees
    return evaluate(thicket.Thicket, (seed,)).score


def pack(t, leaf, n=0):
    if t.children_left[n] < 0:
        return leaf(t.value[n][0])
    return [int(t.feature[n]), float(f"{t.threshold[n]:.4g}"), pack(t, leaf, t.children_left[n]), pack(t, leaf, t.children_right[n])]


if __name__ == "__main__":
    from sklearn.ensemble import GradientBoostingClassifier
    from sklearn.tree import DecisionTreeClassifier

    with ProcessPoolExecutor() as pool:
        months = list(pool.map(month, GROW))
        x = [r for rows, _ in months for r in rows]
        y = [v for _, ys in months for v in ys]
        w = [FRAUD_COUNTS if v else 1 for v in y]
        model = GradientBoostingClassifier(n_estimators=100, max_depth=4, learning_rate=RATE, subsample=0.4, min_samples_leaf=30, random_state=0)
        model.fit(x, y, sample_weight=w)
        p = sum(a for a, v in zip(w, y) if v) / sum(w)
        trees = [pack(e.tree_, lambda v: round(RATE * float(v[0]), 3)) for e in model.estimators_[:, 0]]
        tries = [{"start": round(math.log(p / (1 - p)) - cut, 3), "trees": trees} for cut in (-1, 0, 0.7, 1.4, 2.1, 2.8)]
        got = list(pool.map(try_cut, [(t, s) for t in tries for s in CUT], chunksize=3))
    means = [sum(got[i * len(CUT):(i + 1) * len(CUT)]) / len(CUT) for i in range(len(tries))]
    best = tries[means.index(max(means))]
    print("thicket", [round(m, 1) for m in means])
    # A yardstick: what one flowchart of four questions gets from the same numbers.
    charts = []
    for weight in (1, 2, 3, 5, 8):
        flow = DecisionTreeClassifier(max_depth=4, min_samples_leaf=40, class_weight={0: 1, 1: weight}, random_state=0).fit(x, y)
        charts.append({"start": 0, "trees": [pack(flow.tree_, lambda v: 5 if v[1] > v[0] else -5)]})
    chart = max(charts, key=lambda c: sum(try_cut((c, s)) for s in CUT))
    print("one flowchart", round(sum(try_cut((chart, s)) for s in UNSEEN) / len(UNSEEN), 1), "against", round(sum(try_cut((best, s)) for s in UNSEEN) / len(UNSEEN), 1), "for all hundred;", chart["trees"][0])
    text, head = json.dumps(best, separators=(",", ":")), "Written by tools/grow.py. Do not edit by hand."
    (ROOT / "coldtrail/trees.py").write_text(f'"""{head}"""\n\nTHICKET = {text}\n')
    (ROOT / "docs/trees.js").write_text(f"// {head}\nglobalThis.COLD_TRAIL_TREES = {text};\n")
