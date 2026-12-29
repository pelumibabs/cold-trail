import ast
import inspect
import math

import pytest

from coldtrail import Detector
from coldtrail.__main__ import month
from coldtrail.bank import TACTICS, run
from coldtrail.detector import DetectorError, ask, load_all
from coldtrail.ledger import SIGNALS, Account, Ledger
from coldtrail.score import SEEDS, evaluate, fresh_months


class Open(Detector):
    name = "Open"

    def score(self, tx):
        return 0.0


class Shut(Open):
    name = "Shut"

    def score(self, tx):
        return 1.0


def test_signals_use_only_the_past():
    ledger = Ledger()
    ledger.add(Account("A", 90, 100, 1000))
    ledger.add(Account("B", 900, 100, 0))
    s = ledger.describe(10, "A", "B", 400)["signals"]
    assert s == {"size": 0.5, "drain": 0.4, "rush": 0, "relay": 0, "stranger": 1, "newborn": 0.5, "night": 0}
    ledger.apply(10, "A", "B", 400)
    assert ledger.accounts["A"].balance == 600 and ledger.accounts["B"].balance == 400
    after = ledger.describe(11, "A", "B", 60)["signals"]
    assert after["rush"] == pytest.approx(0.25) and after["stranger"] == pytest.approx(0.5)
    assert ledger.describe(11, "B", "X", 400)["signals"]["relay"] == 1
    assert ledger.describe(17, "B", "X", 400)["signals"]["relay"] == 0
    assert ledger.describe(26, "B", "X", 400)["signals"]["night"] == 1


def test_overdraft_is_refused():
    ledger = Ledger()
    ledger.add(Account("A", 90, 100, 50))
    with pytest.raises(ValueError):
        ledger.apply(1, "A", "B", 51)


def test_same_seed_same_month():
    a, b = run(Open(), 3), run(Open(), 3)
    assert a.log == b.log
    assert run(Open(), 4).log != a.log


def test_open_door_loses_everything_and_shut_door_saves_it():
    lost = run(Open(), 3)
    assert all(math.isclose(c.stolen, c.loot, abs_tol=1e-6) for c in lost.campaigns)
    assert {c.tactic for c in lost.campaigns} == set(TACTICS)
    safe = run(Shut(), 3)
    assert sum(c.stolen for c in safe.campaigns) == 0 and safe.blocked_legit == safe.legit
    assert evaluate(Open, SEEDS[:1]).score == 0
    assert evaluate(Shut, SEEDS[:1]).score == -900


def test_detector_never_sees_the_answer_before_the_delay():
    class Nosy(Open):
        def __init__(self):
            self.now, self.seen = 0, 0

        def score(self, tx):
            assert set(tx) == {"hour", "sender", "payee", "amount", "balance", "usual", "age_days", "signals"}
            assert tuple(tx["signals"]) == SIGNALS and all(0 <= v <= 1 for v in tx["signals"].values())
            self.now = tx["hour"]
            tx["signals"].clear()  # must not reach the bank's own copy
            return 0.0

        def learn(self, tx, is_fraud):
            assert self.now >= tx["hour"] and tx["signals"]
            self.seen += 1

    d = Nosy()
    r = run(d, 3)
    assert 0 < d.seen < len(r.log)


@pytest.mark.parametrize("bad", [float("nan"), 1.2, -0.1, None, "0.4", True])
def test_bad_scores_are_named_errors(bad):
    d = Open()
    d.score = lambda tx: bad
    with pytest.raises(DetectorError, match="Open returned"):
        ask(d, {"signals": {}})


def test_crash_is_a_named_error():
    d = Open()
    d.score = lambda tx: 1 / 0
    with pytest.raises(DetectorError, match="Open crashed"):
        ask(d, {"signals": {}})


@pytest.mark.parametrize("key", load_all())
def test_every_detector_plays_a_full_month(key):
    cls = load_all()[key]
    assert cls.name != "Unnamed" and cls.author != "anonymous" and cls.__doc__
    assert run(cls(), 7).legit > 1000


def test_the_month_chart_holds_every_transfer():
    cls = load_all()["spike"]
    packed, log = month(cls), run(cls(), SEEDS[0]).log
    marks = [ord(c) - 35 for c in packed["dots"]]
    assert [m >= 28 for m in marks[1::2]] == [s >= 0.5 for _, _, s in log]
    assert sum(marks[::2]) == int(log[-1][0]["hour"] * 4)
    assert len(packed["fraud"]) == sum(is_fraud for _, is_fraud, _ in log)


def test_payee_history_alone_does_not_win():
    """This five-line trick scored 92 before honest people paid plumbers and thieves used shops."""
    class Trick(Open):
        def __init__(self):
            self.payers = {}

        def score(self, tx):
            before = self.payers.setdefault(tx["payee"], set()) - {tx["sender"]}
            self.payers[tx["payee"]].add(tx["sender"])
            return 0.9 if not before and tx["signals"]["stranger"] >= 0.2 and tx["signals"]["size"] >= 0.1 else 0.1

    assert evaluate(Trick, SEEDS[:3]).score < 30


def test_account_names_give_nothing_away():
    log = run(Open(), 3).log
    names = {n for tx, _, _ in log for n in (tx["sender"], tx["payee"])}
    assert all(n[0] == "A" and n[1:].isdigit() and len(n) == 6 for n in names)


def test_fraud_is_reported_only_after_money_is_missing():
    seen = {}

    class Listener(Open):
        def __init__(self):
            self.now = 0

        def score(self, tx):
            self.now = tx["hour"]
            return 0.0

        def learn(self, tx, is_fraud):
            seen[tx["hour"], tx["sender"]] = self.now, is_fraud

    r = run(Listener(), 3)
    truth = {(tx["hour"], tx["sender"]): y for tx, y, _ in r.log}
    assert all(truth[k] == y and now - k[0] >= 20 for k, (now, y) in seen.items())  # now is the last transfer, up to a few hours earlier


def test_no_single_number_gives_the_fraud_away():
    """Earlier versions leaked: one tactic paid on the exact hour, another had 14 decimals in `usual`.

    Tries every one-line rule on a list of numbers that say nothing about fraud, or shouldn't say this much.
    """
    rows, fraud = [], []
    for seed in range(3, 7):
        first, last, came = {}, {}, {}
        for tx, is_fraud, _ in run(Open(), seed).log:
            hour, sender, payee, amount = tx["hour"], tx["sender"], tx["payee"], tx["amount"]
            before, pair = last.get((sender, payee), -999), (sender, payee)
            rows.append({
                "exact hour": float(hour).is_integer(), "exact gap": round(float(hour - before), 6).is_integer() and before > -999,
                "decimals in usual": len(repr(tx["usual"]).split(".")[1]) > 2, "decimals in amount": len(repr(amount).split(".")[1]) > 2,
                "whole amount": float(amount).is_integer(), "passed on to the cent": came.get(sender) == amount,
                "balance is the usual": round(tx["balance"] - tx["usual"], 2) in (0, came.get(sender)),
                "shows up late": hour - first.get(sender, hour) < 24 and hour > 200,
            })
            fraud.append(is_fraud)
            first.setdefault(sender, hour)
            last[pair], came[payee] = hour, amount
    for name in rows[0]:
        hits = [y for r, y in zip(rows, fraud) if r[name]]
        assert sum(hits) <= 0.03 * sum(fraud), f"{name} points at {sum(hits)} of {sum(fraud)} fraudulent transfers"


def test_the_date_gives_nothing_away():
    """Every month used to have the same nine days without fraud. Now every day has its share."""
    everyone, thieves = [0] * 28, [0] * 28
    for seed in range(200, 240):
        for tx, is_fraud, _ in run(Open(), seed).log:
            everyone[int(tx["hour"] // 24)] += 1
            thieves[int(tx["hour"] // 24)] += is_fraud
    usual = sum(thieves) / sum(everyone)
    assert all(0.4 * usual < t / n < 1.8 * usual for t, n in zip(thieves, everyone))


def test_the_tactics_come_in_a_new_order_every_month():
    orders = [run(Open(), seed).order for seed in range(200, 212)]
    assert all(sorted(o) == sorted(TACTICS) for o in orders) and len({*map(tuple, orders)}) > 5


def test_a_detector_that_memorised_the_public_months_is_caught():
    class Parrot(Open):
        known = {(tx["hour"], tx["sender"]) for seed in SEEDS[:2] for tx, is_fraud, _ in run(Open(), seed).log if is_fraud}

        def score(self, tx):
            return 0.9 if (tx["hour"], tx["sender"]) in self.known else 0.1

    assert evaluate(Parrot, SEEDS[:2]).score == 100
    assert evaluate(Parrot, fresh_months()[:3]).score < 5


ALLOWED = {"bisect", "collections", "coldtrail", "coldtrail.ledger", "coldtrail.trees", "coldtrail.weights", "dataclasses", "functools", "heapq", "itertools", "math", "random", "statistics"}
OFF_LIMITS = {"open", "exec", "eval", "compile", "globals", "vars", "getattr", "__import__", "breakpoint", "input"}


def peeks(source):
    """What a detector's code reaches for that it shouldn't: files, the network, or the simulator holding the answers."""
    found = []
    for n in ast.walk(ast.parse(source)):
        if isinstance(n, ast.Import):
            found += [a.name for a in n.names if a.name not in ALLOWED]
        elif isinstance(n, ast.ImportFrom) and (n.level or n.module not in ALLOWED or n.module == "coldtrail" and {a.name for a in n.names} != {"Detector"}):
            found.append(n.module or "a relative import")
        elif isinstance(n, ast.Name) and n.id in OFF_LIMITS:
            found.append(n.id)
        elif isinstance(n, ast.Attribute) and n.attr.startswith("__") and n.attr != "__init__":
            found.append(n.attr)
    return found


@pytest.mark.parametrize("key", load_all())
def test_detectors_only_use_what_they_are_given(key):
    assert not peeks(inspect.getsource(inspect.getmodule(load_all()[key])))


@pytest.mark.parametrize("trick", ["import sys", "from coldtrail.bank import run", "from coldtrail import bank", "from . import thicket", "open('x')", "f.__globals__"])
def test_a_detector_that_peeks_is_refused(trick):
    assert peeks(trick)
