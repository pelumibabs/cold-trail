"""The one class you extend to compete."""

from __future__ import annotations

import importlib
import math
import pkgutil

BLOCK_AT = 0.5


class Detector:
    """Return a suspicion from 0 to 1 for each transfer. 0.5 or more blocks it."""

    name = "Unnamed"
    author = "anonymous"

    def score(self, tx: dict) -> float:
        raise NotImplementedError

    def learn(self, tx: dict, is_fraud: bool) -> None:
        """Called one to three days after each transfer, once the truth is known. Optional."""


class DetectorError(Exception):
    pass


def ask(detector: Detector, tx: dict) -> float:
    """Score a copy of the transfer and refuse anything that isn't a number from 0 to 1."""
    try:
        s = detector.score({**tx, "signals": dict(tx["signals"])})
    except Exception as e:
        raise DetectorError(f"{detector.name} crashed on a transfer: {e!r}") from e
    if isinstance(s, bool) or not isinstance(s, (int, float)) or math.isnan(s) or not 0 <= s <= 1:
        raise DetectorError(f"{detector.name} returned {s!r}; score() must return a number from 0 to 1")
    return float(s)


def load_all() -> dict[str, type[Detector]]:
    """Every detector in coldtrail/detectors, keyed by file name."""
    from . import detectors

    found = {}
    for m in sorted(pkgutil.iter_modules(detectors.__path__), key=lambda m: m.name):
        module = importlib.import_module(f"{detectors.__name__}.{m.name}")
        own = [
            c for c in vars(module).values()
            if isinstance(c, type) and issubclass(c, Detector) and c.__module__ == module.__name__
        ]
        if len(own) != 1:
            raise DetectorError(f"detectors/{m.name}.py must define exactly one Detector, found {len(own)}")
        found[m.name] = own[0]
    return found
