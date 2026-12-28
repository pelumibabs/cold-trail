"""Four simulated weeks at a bank. The fraud changes tactics every week.

Week 1  smash   empty a stolen account in a few big transfers
Week 2  drip    many small payments, each one close to normal
Week 3  relay   pass the money through other accounts before it leaves
Week 4  mimic   make friends with the payee first, then copy the customer's habits
"""

from __future__ import annotations

import heapq
import random
from dataclasses import dataclass, field

from .detector import BLOCK_AT, Detector, ask
from .ledger import Account, Ledger

CUSTOMERS = 160
DAYS = 28
CAMPAIGNS_PER_WEEK = 8
TACTICS = ("smash", "drip", "relay", "mimic")
LABEL_DELAY = 24


@dataclass
class Campaign:
    tactic: str
    loot: float = 0.0
    stolen: float = 0.0
    dead: bool = False


@dataclass
class Result:
    legit: int = 0
    blocked_legit: int = 0
    campaigns: list[Campaign] = field(default_factory=list)
    log: list[tuple[dict, bool, float]] = field(default_factory=list)  # transfer, is_fraud, score


def _legit(rng: random.Random, ledger: Ledger, events: list) -> None:
    for i in range(CUSTOMERS):
        usual = round(80 * rng.lognormvariate(0, 0.7), 2)
        a = ledger.add(Account(f"C{i}", rng.choice([rng.uniform(5, 180), rng.uniform(180, 4000)]), usual, usual * 40))
        shops = [f"M{rng.randrange(60)}" for _ in range(rng.randint(3, 7))]
        friends = [f"C{rng.randrange(CUSTOMERS)}" for _ in range(2)]
        known = [p for p in shops + friends if p != a.id]
        for p in known:
            if rng.random() < 0.8:
                a.payees[p] = rng.randint(1, 20)
        night_owl = rng.random() < 0.08
        per_day = rng.uniform(0.3, 1.8)
        payday = rng.randrange(14)
        for day in range(DAYS):
            if day % 14 == payday:
                hour = day * 24 + 8 + rng.random()
                events.append((hour, "pay", None, a.id, usual * 25))
                # Rent goes out soon after pay arrives: honest behaviour that looks like a relay.
                events.append((hour + rng.uniform(1, 5), "legit", None, a.id, ("LANDLORD", usual * rng.uniform(5, 9))))
            for _ in range(int(per_day) + (rng.random() < per_day % 1)):
                hour = day * 24 + (rng.uniform(0, 24) if night_owl else rng.triangular(6, 24, 14))
                payee = rng.choice(known) if rng.random() < 0.88 else f"M{rng.randrange(60)}"
                amount = usual * rng.lognormvariate(-0.1, 0.55)
                if rng.random() < 0.02:  # a holiday, a sofa, a new laptop
                    amount = usual * rng.uniform(4, 14)
                events.append((hour, "legit", None, a.id, (payee, amount)))


def _campaign(rng: random.Random, ledger: Ledger, tactic: str, start: float, n: int, events: list) -> Campaign:
    c = Campaign(tactic)
    victim = ledger.accounts[f"C{rng.randrange(CUSTOMERS)}"]
    usual = victim.usual
    outside = [f"X{n}_{j}" for j in range(4)]
    t = start + rng.uniform(0, 30)

    def step(hour, sender, payee, amount, cash):
        c.loot += cash
        events.append((hour, "fraud", c, sender, (payee, amount, cash)))

    if tactic == "smash":
        for j in range(rng.randint(2, 4)):
            amount = usual * rng.uniform(7, 14)
            step(t + j * rng.uniform(0.2, 1), victim.id, outside[j], amount, amount)
    elif tactic == "drip":
        for j in range(rng.randint(14, 22)):
            amount = usual * rng.uniform(0.8, 2)
            step(t + j * rng.uniform(2.5, 4), victim.id, rng.choice(outside), amount, amount)
    elif tactic == "relay":
        hops = [ledger.add(Account(f"H{n}_{j}", rng.uniform(20, 900), usual * rng.uniform(1, 4), usual)) for j in range(2)]
        for j in range(3):
            amount = usual * rng.uniform(3, 7)
            h = t + j * 20
            step(h, victim.id, hops[0].id, amount, 0)
            step(h + rng.uniform(1, 3), hops[0].id, hops[1].id, amount, 0)
            step(h + rng.uniform(4, 6), hops[1].id, "EXIT", amount, amount)
    else:
        day = start
        for j in range(3):  # tiny, friendly payments first
            step(day + 10 + j * 5, victim.id, outside[0], usual * rng.uniform(0.2, 0.6), 0)
        for j in range(8):
            amount = usual * rng.uniform(1.5, 3.2)
            step(day + 24 * (1 + j // 2) + 10 + (j % 2) * 7 + rng.random(), victim.id, outside[0], amount, amount)
    return c


def run(detector: Detector, seed: int) -> Result:
    """Play one month against one detector."""
    rng = random.Random(seed)
    ledger, events, result = Ledger(), [], Result()
    _legit(rng, ledger, events)
    for week, tactic in enumerate(TACTICS):
        for i in range(CAMPAIGNS_PER_WEEK):
            start = (week * 7 + rng.randrange(2)) * 24
            result.campaigns.append(_campaign(rng, ledger, tactic, start, week * CAMPAIGNS_PER_WEEK + i, events))

    events.sort(key=lambda e: e[0])
    truths: list = []
    for i, (hour, kind, campaign, sender, detail) in enumerate(events):
        while truths and truths[0][0] <= hour:
            _, _, old, label = heapq.heappop(truths)
            detector.learn(old, label)
        account = ledger.accounts[sender]
        if kind == "pay":
            account.balance += detail
            account.ins.append((hour, detail))
            continue
        payee, amount = detail[0], round(detail[1], 2)
        if campaign and campaign.dead:
            continue
        if not 0 < amount <= account.balance:
            if campaign:  # the victim ran dry, so this money was never at risk
                campaign.loot -= detail[2]
            continue
        tx = ledger.describe(hour, sender, payee, amount)
        s = ask(detector, tx)
        is_fraud = campaign is not None
        result.log.append((tx, is_fraud, s))
        heapq.heappush(truths, (hour + LABEL_DELAY, i, tx, is_fraud))
        blocked = s >= BLOCK_AT
        if is_fraud:
            if blocked:
                campaign.dead = True
            else:
                ledger.apply(hour, sender, payee, amount)
                campaign.stolen += detail[2]
        else:
            result.legit += 1
            result.blocked_legit += blocked
            if not blocked:
                ledger.apply(hour, sender, payee, amount)
    return result
