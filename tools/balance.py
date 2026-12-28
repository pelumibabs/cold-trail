"""How much can a player get out? Tries simple play styles, then searches for better ones.

Run: python tools/balance.py
"""

import copy
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from coldtrail.detector import load_all  # noqa: E402
from coldtrail.game import EXIT, NAMES, VAULT, Game  # noqa: E402


def play(cls, seed, style, rng):
    """style = (share of balance per send, share per cash-out, hours to wait, helpers used, skip nights)"""
    share, out, wait, helpers, day_only = style
    g = Game(seed, cls())
    names = NAMES[:helpers]
    while not g.over:
        if day_only and g.hour % 24 < 6:
            g.wait(1)
            continue
        ready = [a for a in g.ledger.accounts.values() if a.balance > 0 and a.id not in g.locked]
        targets = [n for n in names if n not in g.locked]
        if not targets:
            ready = [a for a in ready if a.id != VAULT]
        if not ready:
            break
        a = rng.choice(ready)
        to = rng.choice(targets) if a.id == VAULT else EXIT
        part = share if a.id == VAULT else out
        last = g.hour >= g.end_hour - 2
        g.send(a.id, to, max(1, int(a.balance * (1 if last else part))))
        if wait and not g.over:
            g.wait(wait)
    return g.cashed


def careful(cls, seed, wait, margin, share):
    """Near the best a sharp player could do: feel out the largest transfer that stays under the limit."""
    g = Game(seed, cls())
    while not g.over:
        best = None
        for a in g.ledger.accounts.values():
            if a.balance < 1:
                continue
            for to in NAMES if a.id == VAULT else (EXIT,):
                for part in (1, 0.75, 0.5, 0.35, 0.25, 0.15, 0.08):
                    amount = int(a.balance * part)
                    if amount < 1 or (a.id == VAULT and part > share):
                        continue
                    trial = copy.deepcopy(g.detector)
                    if trial.score(g.ledger.describe(g.hour, a.id, to, amount)) < margin:
                        gain = amount * (1.0 if to == EXIT else 0.6)
                        if best is None or gain > best[0]:
                            best = (gain, a.id, to, amount)
                        break
        if best and best[0] > 400:
            g.send(*best[1:])
            if wait and not g.over:
                g.wait(wait)
        else:
            g.wait(1)
    return g.cashed


if __name__ == "__main__":
    rng = random.Random(5)
    for key, cls in load_all().items():
        rush = sum(play(cls, s, (1, 1, 0, 1, False), rng) for s in range(20)) / 20
        clumsy = sum(play(cls, s, (0.5, 1, 0, 4, False), rng) for s in range(20)) / 20
        best = (0, None)
        for _ in range(700):
            style = (rng.uniform(0.05, 0.9), rng.uniform(0.1, 1), rng.choice([0, 0, 1, 3, 6]), rng.randint(1, 4), rng.random() < 0.7)
            got = sum(play(cls, s, style, rng) for s in range(4)) / 4
            best = max(best, (got, style), key=lambda b: b[0])
        sharp = max(
            sum(careful(cls, s, w, m, sh) for s in range(4)) / 4
            for w in (0, 1, 3) for m in (0.35, 0.49) for sh in (0.25, 0.5, 1)
        )
        print(f"{key:11} sharp player {sharp:7,.0f}   all at once {rush:7,.0f}   half at a time {clumsy:7,.0f}   best found {best[0]:7,.0f}  {best[1]}")
