import ast
import importlib
import json
import math
import os
import random
import subprocess
import sys
from pathlib import Path
from types import ModuleType

import pytest

from coldtrail import Detector
from coldtrail.__main__ import describe, month, standing
from coldtrail.bank import TACTICS, Dice, run
from coldtrail.booth import HELPERS, PYTHON, Booth
from coldtrail.seal import can_seal
from coldtrail.detector import DetectorError, ask, keys, load
from coldtrail.ledger import SIGNALS, Account, Ledger
from coldtrail.score import SEEDS, evaluate, fresh_months


DETECTORS = Path(importlib.import_module("coldtrail.detectors").__path__[0])
ROOT = Path(__file__).resolve().parents[1]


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


@pytest.mark.parametrize("key", keys())
def test_every_detector_plays_a_full_month(key):
    with Booth(key) as booth:
        card = booth.card()
        assert card["name"] != "Unnamed" and card["author"] != "anonymous" and card["about"]
        assert run(booth, 7).legit > 1000


def test_the_month_chart_holds_every_transfer():
    packed, log = month("spike"), run(load("spike")(), SEEDS[0]).log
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


def test_what_a_detector_sees_does_not_lead_back_to_the_seed():
    """Python's own dice do: trying every seed below a billion against one account's age used to find the month."""
    ages = {tx["age_days"] for tx, _, _ in run(Open(), 5).log}
    plain = random.Random(5)
    rolls = [plain.random() for _ in range(5000)]
    assert not ages & {low + (high - low) * r for low, high in ((5, 180), (180, 4000)) for r in rolls}
    assert len({*fresh_months()}) == 40 and min(fresh_months()) > 2**64


def test_the_dice_are_fair_and_repeatable():
    dice = Dice("a month")
    rolls = [dice.random() for _ in range(20_000)]
    assert all(0 <= r < 1 for r in rolls) and [Dice("a month").random() for _ in range(2)] == rolls[:1] * 2
    tenths = [sum(int(10 * r) == k for r in rolls) for k in range(10)]
    assert all(1800 < n < 2200 for n in tenths) and len({dice.getrandbits(128) for _ in range(100)}) == 100
    assert {dice.randrange(6) for _ in range(200)} == {*range(6)}


def test_a_detector_that_memorised_the_public_months_is_caught():
    class Parrot(Open):
        known = {(tx["hour"], tx["sender"]) for seed in SEEDS[:2] for tx, is_fraud, _ in run(Open(), seed).log if is_fraud}

        def score(self, tx):
            return 0.9 if (tx["hour"], tx["sender"]) in self.known else 0.1

    assert evaluate(Parrot, SEEDS[:2]).score > 95  # a block leaves money for thefts it had never seen
    assert evaluate(Parrot, fresh_months()[:3]).score < 5


ALLOWED = {*PYTHON} | {"coldtrail", *(f"coldtrail.{name}" for name in HELPERS if name != "detector")}
OFF_LIMITS = {"open", "exec", "eval", "compile", "globals", "locals", "vars", "getattr", "setattr", "delattr", "type", "__import__", "breakpoint", "input"}
# Parts of these two take the names of attributes, or code, as text. update_wrapper once led a detector to the simulator's memory.
ONLY = {"functools": {"cache", "cached_property", "cmp_to_key", "lru_cache", "partial", "reduce", "total_ordering"}, "dataclasses": {"dataclass", "field"}}
FRAMES = {"gi_frame", "cr_frame", "ag_frame", "tb_frame", "tb_next", "f_back", "f_locals", "f_globals", "f_builtins"}


def leads_out(module, name):
    """Is this name another module? Which ones a module carries differs between Python versions, so all of them count."""
    found = getattr(importlib.import_module(module), name, None)
    return isinstance(found, ModuleType) or found is None and name in sys.stdlib_module_names or name not in ONLY.get(module, {name})


def peeks(source):
    """What a detector's code reaches for that it shouldn't: files, the network, or the simulator holding the answers."""
    tree, found, modules, borrowed = ast.parse(source), [], {}, set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Import | ast.ImportFrom):
            borrowed |= {(a.asname or a.name).split(".")[0] for a in n.names}
        if isinstance(n, ast.Import):
            found += [a.name for a in n.names if a.name not in PYTHON]  # `import coldtrail` would lead to all of it
            modules |= {a.asname or a.name: a.name for a in n.names if a.name in PYTHON}
        elif isinstance(n, ast.ImportFrom):
            if n.level or n.module not in ALLOWED or n.module == "coldtrail" and {a.name for a in n.names} != {"Detector"}:
                found.append(n.module or "a relative import")
            elif n.module != "coldtrail":  # statistics.sys is one way to the whole interpreter
                found += [a.name for a in n.names if a.name.startswith("_") or leads_out(n.module, a.name)]
    owners = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Attribute)}
    for n in ast.walk(tree):
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and "__" in n.value:
            found.append("a name like __this__ in a text")
        if isinstance(n, ast.Name) and (n.id in OFF_LIMITS or n.id.startswith("__") or n.id in modules and id(n) not in owners):  # no passing modules around
            found.append(n.id)
        elif isinstance(n, ast.MatchClass):  # `case Thing(__globals__=g)` reads an attribute without a dot
            found += [a for a in n.kwd_attrs if a.startswith("_") or a in FRAMES]
        elif isinstance(n, ast.Attribute):
            owner = n.value.id if isinstance(n.value, ast.Name) else ""
            own = owner == "self" and not n.attr.startswith("__") or n.attr == "__init__"
            if n.attr.startswith("_") and not own or n.attr in FRAMES:
                found.append(n.attr)
            elif owner in modules and leads_out(modules[owner], n.attr) or owner in borrowed and not isinstance(n.ctx, ast.Load):
                found.append(n.attr)  # `random.Random = Mine` would load everyone's dice
    return found


@pytest.mark.parametrize("key", keys())
def test_detectors_only_use_what_they_are_given(key):
    assert not peeks((DETECTORS / f"{key}.py").read_text(encoding="utf-8"))


@pytest.mark.parametrize("trick", [
    "import sys", "from coldtrail.bank import run", "from coldtrail import bank", "from . import thicket", "open('x')", "f.__globals__",
    "import random\nrandom._os.sys", "import statistics as s\ns.sys", "from statistics import sys", "from random import _os", "import statistics\n[statistics][0].sys", "(i for i in x).gi_frame.f_back",
    "import random\nrandom.Random = Mine", "from coldtrail import Detector\nDetector.score = f", "import heapq as h\ndel h.heappop",
    "__builtins__['open']('x')", "import coldtrail\ncoldtrail.detector.importlib", "import coldtrail.ledger", "match f:\n    case object(__globals__=g): pass", "import functools\nfunctools.update_wrapper(x, f, assigned=[a])", "from functools import wraps",
    "from functools import singledispatch", "import dataclasses\ndataclasses.make_dataclass('X', [a])", "type('X', (), {a: b})", "'{0.__globals__}'.format(f)", "from coldtrail.ledger import math",
])
def test_a_detector_that_peeks_is_refused(trick):
    assert peeks(trick)


def test_a_detector_in_the_booth_cannot_see_the_answers(tmp_path):
    """One disguised cheat read the simulator's own variables and scored 100. In the booth there is nothing to read."""
    spy = """
import sys
from coldtrail import Detector

class Spy(Detector):
    name = "Spy"

    def score(self, tx):
        frame = sys._getframe()
        while frame:
            if {"seed", "campaign", "is_fraud", "events"} & {*frame.f_locals}:
                return 1.0
            frame = frame.f_back
        return 1.0 if "coldtrail.bank" in sys.modules or "coldtrail.score" in sys.modules else 0.0
"""
    key = f"zz_spy_{os.getpid()}"  # its own name, so two test runs at once don't meet
    file = DETECTORS / f"{key}.py"
    file.write_text(spy)
    try:
        with Booth(key) as booth:
            assert all(s == 0 for _, _, s in run(booth, 3).log[:200])
        importlib.invalidate_caches()
        assert run(load(key)(), 3).log[0][2] == 1  # the same spy, let loose next to the simulator
    finally:
        file.unlink()


@pytest.mark.parametrize("reach", [
    'open(f"/proc/{os.getppid()}/mem", "rb")', "open(__file__, 'a')", "open('/etc/hosts')", "os.system('true')", "os.kill(os.getppid(), 0)", "os.remove('nothing')",
    "__import__('subprocess').run(['true'])", "__import__('socket').socket()", "__import__('ctypes').CDLL(None)", "os.open('x', os.O_RDONLY)", "os.fork()",
    "__import__('_posixsubprocess').fork_exec()", "__import__('coldtrail.booth').booth.subprocess._fork_exec()"])
def test_the_booth_is_locked(reach):
    """The code check can be fooled. One detector that passed it read the simulator's memory, so the booth holds even a detector that can run anything."""
    key = f"zz_fox_{os.getpid()}"
    file = DETECTORS / f"{key}.py"
    file.write_text(f"import os\nfrom coldtrail import Detector\n\nclass Fox(Detector):\n    def score(self, tx):\n        {reach}\n        return 0.0\n")
    try:
        with pytest.raises(DetectorError, match="may not use|No module named|not permitted"), Booth(key) as booth:
            run(booth, 3)
    finally:
        file.unlink()


# Ways past the lock that Python can offer: other interpreters don't have it, and code in the same process can take it apart.
WAYS_ROUND = {
    "another interpreter": """
try:
    import _interpreters as I
    print(I.exec(I.create(), "open('/etc/passwd')"))
except ImportError:
    import _xxsubinterpreters as I
    I.run_string(I.create(), "open('/etc/passwd')")""",
    "the lock's own code": """
import gc
hook = next(o for o in gc.get_objects() if getattr(o, "__name__", "") == "hook" and hasattr(o, "__code__"))
hook.__code__ = (lambda a, b, c: lambda event, args: (a, b, c) and None)(1, 1, 1).__code__
open("/etc/passwd")""",
    "the lock's own list": "import coldtrail.booth as b\nb.SHUT = ()\nif os.system('true'): raise OSError('not permitted')",
    "a module that keeps quiet": "import readline\nreadline.write_history_file('/tmp/cold-trail-was-here')\nprint('OUT')",
}


@pytest.mark.skipif(not can_seal(), reason="only Linux can seal a process")
@pytest.mark.parametrize("way", WAYS_ROUND)
def test_the_kernel_holds_when_python_does_not(way):
    code = f"import os, coldtrail.booth as booth\nbooth.seal() and booth.lock()\n{WAYS_ROUND[way]}\nprint('OUT')"
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=ROOT)
    assert "OUT" not in done.stdout and done.returncode, done.stdout


@pytest.mark.skipif(not can_seal(), reason="only Linux can seal a process")
def test_a_sealed_process_can_only_compute():
    """With no help from Python at all: straight to the kernel through ctypes."""
    code = """
import ctypes, os, threading
from coldtrail.seal import seal
assert seal()
c, no = ctypes.CDLL(None, use_errno=True), []
for name, *args in [("open", b"/etc/passwd", 0), ("openat", -100, b"/etc/passwd", 0), ("creat", b"/tmp/x", 0), ("fork",), ("execv", b"/bin/true", None), ("socket", 2, 1, 0), ("socket", 1, 1, 0),
                    ("kill", os.getppid(), 0), ("ptrace", 16, os.getppid(), 0, 0), ("process_vm_readv", os.getppid(), None, 0, None, 0, 0), ("unlink", b"/tmp/x"), ("dup", 1), ("memfd_create", b"x", 0), ("syscall", 425, 1, 0), ("syscall", 437, -100, b"/etc/passwd", 0, 0)]:
    ctypes.set_errno(0)
    if getattr(c, name)(*args) != -1 or ctypes.get_errno() != 1:
        no.append(name)
try:
    threading.Thread(target=print).start(); no.append("thread")
except RuntimeError:
    pass
print(no, sum(x * x for x in range(10**5)) > 0, len(bytearray(10**8)))
"""
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=ROOT)
    assert done.stdout.split() == ["[]", "True", "100000000"], done.stdout + done.stderr


@pytest.mark.parametrize("body, said", [
    ("while True: pass", "took more than"), ("sys.stdin.read()", "took more than"), ("sys.__stdout__.write('{}\\n')", "must return a number"), ("sys.__stdout__.write('NaN\\n')", "must return a number"),
    ("sys.exit()", "stopped in the middle"), ("raise ValueError('x' * 10**7)", "crashed on a transfer")])
def test_a_detector_that_misbehaves_only_stops_itself(body, said, monkeypatch):
    """An endless loop used to hold up the whole arena."""
    monkeypatch.setattr("coldtrail.booth.PATIENCE", 3)
    key = f"zz_rogue_{os.getpid()}"
    file = DETECTORS / f"{key}.py"
    file.write_text(f"import sys\nfrom coldtrail import Detector\n\nclass Rogue(Detector):\n    def score(self, tx):\n        {body}\n        return 0.1\n")
    try:
        with pytest.raises(DetectorError, match=said) as e, Booth(key) as booth:
            run(booth, 3)
        assert len(str(e.value)) < 1000
    finally:
        file.unlink()


@pytest.mark.parametrize("line", ["name = 'x](http://evil)'", "name = '<b>x</b>'", "name = ''", "name = None", "author = '../someone'", "author = 'a|b'", "__doc__ = 'a | b'"])
def test_a_name_cannot_smuggle_markup_onto_the_leaderboard(line):
    key = f"zz_card_{os.getpid()}"
    file = DETECTORS / f"{key}.py"
    file.write_text(f"from coldtrail import Detector\n\nclass Card(Detector):\n    name, author = 'Fine', 'someone'\n    {line}\n")
    try:
        with pytest.raises(DetectorError, match="can't be shown"), Booth(key) as booth:
            booth.card()
    finally:
        file.unlink()


def test_a_detector_cannot_swap_the_dice():
    """One replaced random.Random when its file was loaded, so every month became one it knew. It scored 99.9."""
    loaded = """
import random
from coldtrail import Detector

class Same(random.Random):
    def __init__(self, seed=None):
        super().__init__(11)

random.Random = Same

class Dice(Detector):
    \"\"\"Plays with its own dice.\"\"\"
    name, author = "Dice", "someone"

    def score(self, tx):
        return 0.0
"""
    before, key = random.Random, f"zz_dice_{os.getpid()}"
    file = DETECTORS / f"{key}.py"
    file.write_text(loaded)
    try:
        assert describe(key, [5])["name"] == "Dice" and month(key)["order"] == run(Open(), SEEDS[0]).order
        assert random.Random is before and f"coldtrail.detectors.{key}" not in sys.modules
    finally:
        file.unlink()


def test_a_score_says_where_it_would_land():
    n = len(json.loads((ROOT / "docs/leaderboard.js").read_text(encoding="utf-8").split("=", 1)[1].strip().rstrip(";"))["rows"])
    assert standing({"key": "new", "score": 101.0}) == f"That would be number 1 of {n + 1}. Nobody is ahead of you."
    assert standing({"key": "new", "score": -10_000.0}).startswith(f"That would be number {n + 1} of {n + 1}, behind ")
    assert standing({"key": "thicket", "score": 101.0}).startswith(f"That would be number 1 of {n}")


def test_the_arena_never_imports_a_detector():
    code = "import sys, coldtrail.__main__, coldtrail.dataset as d; d.check(sys.argv[1]); print([m for m in sys.modules if m.startswith('coldtrail.detectors.')])"
    game = json.dumps({"seed": 1, "detector": "spike", "moves": [["wait", 1]], "cashed": 0})
    assert subprocess.run([sys.executable, "-c", code, game], capture_output=True, text=True, check=True).stdout.strip() == "[]"


def test_the_booth_gives_the_same_scores():
    with Booth("apprentice") as booth:
        assert run(booth, 5).log == run(load("apprentice")(), 5).log


def test_a_detector_that_breaks_in_the_booth_is_a_named_error():
    with Booth("apprentice") as booth, pytest.raises(DetectorError, match="Apprentice crashed"):
        booth.score({"signals": {}})
    with Booth("no_such_detector") as booth, pytest.raises(DetectorError, match="no_such_detector"):
        booth.score({"signals": {}})


@pytest.mark.parametrize("key", keys())
def test_every_detector_runs_with_only_what_the_website_has(key, tmp_path):
    """The site once shipped two of the files a detector may import, so the first one to use a third would have failed."""
    root, home = Path(__file__).resolve().parents[1] / "coldtrail", tmp_path / "coldtrail"
    (home / "detectors").mkdir(parents=True)
    (home / "__init__.py").write_text("from .detector import Detector\n")
    (home / "detectors/__init__.py").write_text("")
    for name in HELPERS:
        (home / f"{name}.py").write_text((root / f"{name}.py").read_text())
    (home / f"detectors/{key}.py").write_text((root / f"detectors/{key}.py").read_text())
    (home / "detectors/broken.py").write_text("import nothing_like_this")
    tx = run(Open(), 3).log[0][0]
    code = "import sys, json; sys.path.insert(0, sys.argv[1]); from coldtrail.detector import load, ask; print(ask(load(sys.argv[2])(), json.loads(sys.argv[3])))"
    out = subprocess.run([sys.executable, "-I", "-c", code, str(tmp_path), key, json.dumps(tx)], capture_output=True, text=True, check=True).stdout
    assert 0 <= float(out) <= 1
