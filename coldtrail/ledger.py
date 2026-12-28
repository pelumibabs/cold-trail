"""Accounts, balances and the seven signals every detector sees.

`docs/engine.js` holds the same rules for the browser. Change one, change both:
tests/test_parity.py fails if they drift apart.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

SIGNALS = ("size", "drain", "rush", "relay", "stranger", "newborn", "night")
WINDOW_HOURS = 6
MATURE_DAYS = 180


def clamp(x: float) -> float:
    return 0.0 if x < 0 else 1.0 if x > 1 else x


@dataclass
class Account:
    id: str
    age_days: float
    usual: float
    balance: float
    payees: dict[str, int] = field(default_factory=dict)
    outs: list[float] = field(default_factory=list)
    ins: list[tuple[float, float]] = field(default_factory=list)


class Ledger:
    def __init__(self) -> None:
        self.accounts: dict[str, Account] = {}

    def add(self, account: Account) -> Account:
        self.accounts[account.id] = account
        return account

    def describe(self, hour: float, sender: str, payee: str, amount: float) -> dict:
        """Build the transfer a detector sees. Uses only what happened before it."""
        a = self.accounts[sender]
        recent_outs = sum(1 for h in a.outs if hour - h <= WINDOW_HOURS)
        recent_in = sum(m for h, m in a.ins if hour - h <= WINDOW_HOURS)
        return {
            "hour": hour,
            "sender": sender,
            "payee": payee,
            "amount": amount,
            "balance": a.balance,
            "usual": a.usual,
            "age_days": a.age_days,
            "signals": {
                "size": clamp(math.log2(max(amount / a.usual, 1.0)) / 4),
                "drain": clamp(amount / a.balance),
                "rush": clamp(recent_outs / 4),
                "relay": clamp(recent_in / amount),
                "stranger": 1 / (1 + a.payees.get(payee, 0)),
                "newborn": clamp(1 - a.age_days / MATURE_DAYS),
                "night": 1.0 if hour % 24 < 6 else 0.0,
            },
        }

    def apply(self, hour: float, sender: str, payee: str, amount: float) -> None:
        """Move the money. Payees outside the bank simply receive it."""
        a = self.accounts[sender]
        if not 0 < amount <= a.balance:
            raise ValueError(f"{sender} cannot send {amount}")
        a.balance -= amount
        a.outs = [h for h in a.outs if hour - h <= WINDOW_HOURS] + [hour]
        a.payees[payee] = a.payees.get(payee, 0) + 1
        if payee in self.accounts:
            b = self.accounts[payee]
            b.balance += amount
            b.ins = [x for x in b.ins if hour - x[0] <= WINDOW_HOURS] + [(hour, amount)]
