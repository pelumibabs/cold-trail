"""The rules of the browser game, so donated games can be replayed and checked.

docs/engine.js holds the same rules. tests/test_parity.py keeps the two in step.
"""

from __future__ import annotations

from .detector import BLOCK_AT, Detector, ask
from .ledger import Account, Ledger

LOOT = 50_000
START_HOUR = 9
HOURS = 48
WAITS = (1, 3, 6, 12)
NAMES = ("Magpie", "Heron", "Wren", "Kite")
EXIT = "Exit"
VAULT = "Loot"
DAY = 24


def _rng(seed: int):
    """mulberry32: small, and gives the same numbers in Python and JavaScript."""
    state = seed & 0xFFFFFFFF
    mul = lambda x, y: (x * y) & 0xFFFFFFFF

    def next_() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = mul(state ^ (state >> 15), 1 | state)
        t = ((t + mul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return (t ^ (t >> 14)) / 4294967296

    return next_


class IllegalMove(ValueError):
    pass


class Game:
    def __init__(self, seed: int, detector: Detector) -> None:
        self.detector = detector
        self.ledger = Ledger()
        self.hour = START_HOUR
        self.cashed = 0
        self.locked: set[str] = set()
        self.trail: list[dict] = []
        r = _rng(seed)
        self.ledger.add(Account(VAULT, 900, 1500, LOOT))
        self.limit = {VAULT: LOOT}  # the most a bird can hold
        for name in NAMES:
            age = 15 + int(r() * 1200)
            usual = 400 + 50 * int(r() * 45)
            self.ledger.add(Account(name, age, usual, 0))
            self.limit[name] = 2000 + 500 * int(r() * 25)
        self.ledger.accounts[VAULT].usual = 600 + 100 * int(r() * 25)
        self.shuts, self.shut_for = int(r() * DAY), 6 + int(r() * 7)

    @property
    def end_hour(self) -> int:
        return START_HOUR + HOURS

    @property
    def over(self) -> bool:
        movable = any(a.balance > 0 for a in self.ledger.accounts.values() if a.id not in self.locked)
        return self.hour >= self.end_hour or not movable

    @property
    def gate_open(self) -> bool:
        """The gate shuts at the same time every day, for the same number of hours."""
        return (self.hour - self.shuts) % DAY >= self.shut_for

    def wait(self, hours: int) -> None:
        if self.over:
            raise IllegalMove("The game is over.")
        if type(hours) is not int or hours not in WAITS:
            raise IllegalMove("You can only wait 1, 3, 6 or 12 hours.")
        self.hour = min(self.hour + hours, self.end_hour)

    def send(self, sender: str, payee: str, amount: int) -> dict:
        if self.over:
            raise IllegalMove("The game is over.")
        if not isinstance(sender, str) or not isinstance(payee, str):
            raise IllegalMove("No such account.")
        if sender not in self.ledger.accounts or (payee != EXIT and payee not in self.ledger.accounts):
            raise IllegalMove("No such account.")
        if sender == payee:
            raise IllegalMove("Pick two different accounts.")
        if sender == VAULT and payee == EXIT:
            raise IllegalMove("The exit is watched. Go through another account first.")
        if sender in self.locked or payee in self.locked:
            raise IllegalMove("That account is frozen.")
        if isinstance(amount, bool) or not isinstance(amount, int) or not 0 < amount <= self.ledger.accounts[sender].balance:
            raise IllegalMove("Send a whole amount, up to the balance.")
        if payee == EXIT and not self.gate_open:
            raise IllegalMove("The gate is shut.")
        if payee != EXIT and self.ledger.accounts[payee].balance + amount > self.limit[payee]:
            raise IllegalMove(f"{payee} can't carry that much.")
        tx = self.ledger.describe(self.hour, sender, payee, amount)
        s = ask(self.detector, tx)
        blocked = s >= BLOCK_AT
        if blocked:
            self.locked.add(sender)
        else:
            self.ledger.apply(self.hour, sender, payee, amount)
            if payee == EXIT:
                self.cashed += amount
        self.trail.append({**tx, "score": s, "blocked": blocked})
        self.hour += 1
        return self.trail[-1]


def replay(seed: int, moves: list, detector: Detector) -> Game:
    """Play a recorded game again. Raises IllegalMove if any move breaks the rules."""
    g = Game(seed, detector)
    for m in moves:
        if isinstance(m, list) and len(m) == 2 and m[0] == "wait":
            g.wait(m[1])
        elif isinstance(m, list) and len(m) == 4 and m[0] == "send":
            g.send(*m[1:])
        else:
            raise IllegalMove(f"Unknown move: {m!r}")
    return g
