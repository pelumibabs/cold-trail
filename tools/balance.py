"""How much can a player get out, and does one good plan work every day?

A thief who may test every move before making it searches for the best plan on a few fields.
Each plan is then replayed, move for move, on other fields. Takes about a minute.
Run: python tools/balance.py
"""

import copy
import random
import statistics
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from coldtrail.detector import load_all  # noqa: E402
from coldtrail.game import EXIT, NAMES, VAULT, Game, IllegalMove  # noqa: E402

FIELDS, OTHERS, SECONDS = range(1, 7), range(100, 200), 8


def search(job):
    """Play random sensible games on one field, peeking at the score of every move, and keep the best."""
    key, seed = job
    cls, rng, best = load_all()[key], random.Random(seed), (0, [])
    stop = time.time() + SECONDS
    while time.time() < stop:
        g, moves = Game(seed, cls()), []
        limit, rest, big = rng.uniform(0.3, 0.48), rng.choice([1, 3, 6]), rng.uniform(0.05, 0.35)
        while not g.over:
            options = []
            for a in g.ledger.accounts.values():
                if a.balance < 1 or a.id in g.locked:
                    continue
                for to in NAMES if a.id == VAULT else (EXIT,):
                    if to in g.locked or (to == EXIT and not g.gate_open):
                        continue
                    amount = int(a.balance * (big * rng.uniform(0.6, 1.4) if a.id == VAULT else rng.choice([1, 0.6, 0.4, 0.25])))
                    if to != EXIT:
                        amount = min(amount, int(g.limit[to] - g.ledger.accounts[to].balance))
                    if amount >= 100 and copy.deepcopy(g.detector).score(g.ledger.describe(g.hour, a.id, to, amount)) < limit:
                        options.append((amount * (1 if to == EXIT else 0.55) * rng.uniform(0.5, 1.5), a.id, to, amount))
            move = ("send", *max(options)[1:]) if options else ("wait", rest)
            getattr(g, move[0])(*move[1:])
            moves.append(move)
        best = max(best, (g.cashed, moves), key=lambda b: b[0])
    return best


def copied(key, seed, moves):
    """What the same moves get on another field. Moves that don't fit there are skipped."""
    g = Game(seed, load_all()[key]())
    for name, *args in moves:
        try:
            getattr(g, name)(*args)
        except IllegalMove:
            pass
    return g.cashed


if __name__ == "__main__":
    detectors = list(load_all())
    with ProcessPoolExecutor() as pool:
        found = list(pool.map(search, [(k, s) for k in detectors for s in FIELDS]))
    for i, key in enumerate(detectors):
        plans = found[i * len(FIELDS):(i + 1) * len(FIELDS)]
        elsewhere = [copied(key, s, moves) for _, moves in plans for s in OTHERS]
        print(f"{key:11} best plans get {min(p[0] for p in plans):6,} to {max(p[0] for p in plans):6,} out.   Copied to another field: {statistics.median(elsewhere):6,.0f}")
