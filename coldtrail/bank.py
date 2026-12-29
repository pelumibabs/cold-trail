"""Four simulated weeks at a bank. The fraud changes tactics every week, in a new order every month.

smash   empty a stolen account in a few big transfers
drip    many small payments, each one close to normal
relay   pass the money through other accounts before it leaves
mimic   make friends with the payee first, then copy the customer's habits

A campaign can start on any day of its week and run into the next one. Some are already under way
when the month begins, and some are cut off when it ends. So the date gives nothing away.

Honest life is messy on purpose. People pay plumbers and private landlords nobody else pays,
and thieves use busy shops and mules with a normal-looking past. Account names are scrambled,
so nothing can be read from them.
"""

from __future__ import annotations

import hashlib
import heapq
import random
from dataclasses import dataclass, field

from .detector import BLOCK_AT, Detector, ask
from .ledger import Account, Ledger

CUSTOMERS = 160
DAYS = 28
CAMPAIGNS_PER_WEEK = 8
TACTICS = ("smash", "drip", "relay", "mimic")
MULES = 24
REPORTED = (24, 72)  # hours until the truth about a transfer comes out


class Dice(random.Random):
    """Dice nobody can predict: a hash of the month's seed and a counter.

    Python's own generator can be run backwards. The exact age of one account was enough to work out
    a month's seed, and with that a detector could have replayed the month and known every answer.
    """

    def seed(self, a=None, version=2):
        self.key, self.rolls, self.gauss_next = str(a).encode(), 0, None

    def getrandbits(self, k):
        out = b""
        while 8 * len(out) < k:
            out += hashlib.blake2b(self.rolls.to_bytes(8, "big"), key=hashlib.sha256(self.key).digest()).digest()
            self.rolls += 1
        return int.from_bytes(out, "big") >> 8 * len(out) - k

    def random(self):
        return self.getrandbits(53) * 2**-53


@dataclass
class Campaign:
    tactic: str
    loot: float = 0.0
    stolen: float = 0.0
    dead: bool = False
    quiet: list = field(default_factory=list)  # transfers nobody has complained about yet


@dataclass
class Result:
    legit: int = 0
    blocked_legit: int = 0
    campaigns: list[Campaign] = field(default_factory=list)
    log: list[tuple[dict, bool, float]] = field(default_factory=list)  # transfer, is_fraud, score
    cash: list[tuple[Campaign | None, float]] = field(default_factory=list)  # for each line of the log: whose theft, and how much it takes
    order: list[str] = field(default_factory=list)  # which tactic each week starts


def _legit(rng: random.Random, ledger: Ledger, events: list) -> None:
    for i in range(CUSTOMERS):
        usual = round(80 * rng.lognormvariate(0, 0.7), 2)
        a = ledger.add(Account(f"C{i}", rng.choice([rng.uniform(5, 180), rng.uniform(180, 4000)]), usual, usual * 40))
        shops = [f"M{rng.randrange(60)}" for _ in range(rng.randint(3, 7))]
        friends = [f"C{rng.randrange(CUSTOMERS)}" for _ in range(2)]
        landlord = "LANDLORD" if rng.random() < 0.5 else f"P{i}_rent"
        a.payees[landlord] = rng.randint(1, 20)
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
                events.append((hour + rng.uniform(1, 5), "legit", None, a.id, (landlord, usual * rng.uniform(5, 9))))
            for _ in range(int(per_day) + (rng.random() < per_day % 1)):
                hour = day * 24 + (rng.uniform(0, 24) if night_owl else rng.triangular(6, 24, 14))
                payee = rng.choice(known) if rng.random() < 0.88 else f"M{rng.randrange(60)}"
                amount = usual * rng.lognormvariate(-0.1, 0.55)
                if rng.random() < 0.02:  # a holiday, a sofa, a new laptop
                    amount = usual * rng.uniform(4, 14)
                events.append((hour, "legit", None, a.id, (payee, amount)))
            if rng.random() < 0.07:  # a plumber, a tutor, a second-hand bike: someone nobody else pays
                payee, price = f"P{i}_{day}", usual * rng.lognormvariate(0.6, 0.6)
                for visit in range(rng.choice([1, 1, 1, 2, 3, 6])):
                    hour = (day + visit * rng.uniform(0.4, 2)) * 24 + rng.uniform(8, 21)
                    if hour < DAYS * 24:
                        events.append((hour, "legit", None, a.id, (payee, price * rng.uniform(0.7, 1.3))))
    for m in range(MULES):  # mules are people too, and some of their payments are innocent
        for _ in range(rng.randint(0, 6)):
            events.append((rng.uniform(0, DAYS * 24), "legit", None, f"C{rng.randrange(CUSTOMERS)}", (f"X{m}", 80 * rng.lognormvariate(0, 0.7))))


def _campaign(rng: random.Random, ledger: Ledger, tactic: str, start: float, events: list) -> Campaign:
    c = Campaign(tactic)
    victim = ledger.accounts[f"C{rng.randrange(CUSTOMERS)}"]
    usual = victim.usual
    # Some of the money leaves as gift cards from a busy shop, the rest through mules.
    outside = [f"M{rng.randrange(60)}" if rng.random() < 0.3 else f"X{rng.randrange(MULES)}" for _ in range(4)]
    t = start + rng.uniform(0, 24)

    def step(hour, sender, payee, amount, cash):
        if not 0 <= hour < DAYS * 24:  # before the month began, or after it ended
            return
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
        # The helpers are stolen accounts too: real customers with a real past.
        hops = rng.sample([a for a in ledger.accounts.values() if a is not victim], 2)
        for j in range(3):
            amount = usual * rng.uniform(3, 7)
            h = t + j * 20 + rng.uniform(-5, 5)
            step(h, victim.id, hops[0].id, amount, 0)
            amount *= rng.uniform(0.8, 1)  # everyone on the way keeps a little
            step(h + rng.uniform(1, 3), hops[0].id, hops[1].id, amount, 0)
            amount *= rng.uniform(0.8, 1)
            step(h + rng.uniform(4, 6), hops[1].id, outside[j], amount, amount)
    else:
        day = start
        for j in range(3):  # tiny, friendly payments first
            step(day + 8 + j * 5 + rng.uniform(0, 4), victim.id, outside[0], usual * rng.uniform(0.2, 0.6), 0)
        for j in range(8):
            amount = usual * rng.uniform(1.5, 3.2)
            step(day + 24 * (1 + j // 2) + 8 + (j % 2) * 7 + rng.uniform(0, 6), victim.id, outside[0], amount, amount)
    return c


def _scramble(rng: random.Random, ledger: Ledger, events: list) -> list:
    """Swap every name for a number, so a detector can't tell a mule by what it is called."""
    names = sorted({*ledger.accounts, *(p for a in ledger.accounts.values() for p in a.payees), *(e[4][0] for e in events if e[1] != "pay")})
    alias = dict(zip(names, (f"A{n}" for n in rng.sample(range(10_000, 100_000), len(names)))))
    for a in ledger.accounts.values():
        a.id, a.payees = alias[a.id], {alias[p]: n for p, n in a.payees.items()}
    ledger.accounts = {a.id: a for a in ledger.accounts.values()}
    return [(h, kind, c, alias[who], d if kind == "pay" else (alias[d[0]], *d[1:])) for h, kind, c, who, d in events]


def run(detector: Detector, seed: int, per_week: int = CAMPAIGNS_PER_WEEK) -> Result:
    """Play one month against one detector."""
    rng, reports = Dice(seed), Dice(f"{seed} reports")
    ledger, events, result = Ledger(), [], Result()
    _legit(rng, ledger, events)
    result.order = rng.sample(TACTICS, len(TACTICS))
    for week, tactic in enumerate([rng.choice(TACTICS), *result.order], -1):  # week -1 is last month's end
        for _ in range(per_week):
            start = (week * 7 + rng.randrange(7)) * 24
            result.campaigns.append(_campaign(rng, ledger, tactic, start, events))

    events = _scramble(rng, ledger, events)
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
        result.cash.append((campaign, detail[2] if is_fraud else 0.0))
        blocked = s >= BLOCK_AT
        due = hour + reports.uniform(*REPORTED)
        if not is_fraud:
            heapq.heappush(truths, (due, i, tx, False))
        else:  # nobody reports a stolen account until money is missing or a transfer is stopped
            campaign.quiet.append((i, tx))
            if blocked or detail[2]:
                for j, old in campaign.quiet:
                    heapq.heappush(truths, (due, j, old, True))
                campaign.quiet.clear()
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
    result.campaigns = [c for c in result.campaigns if c.loot > 0]
    return result
