"""The one class you extend to compete."""

from __future__ import annotations

import importlib.util
import math
import pkgutil
import sys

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
    except (DetectorError, PermissionError, ImportError):  # the booth explains the last two
        raise
    except Exception as e:
        raise DetectorError(f"{detector.name} crashed on a transfer: {e!r}") from e
    if isinstance(s, bool) or not isinstance(s, (int, float)) or math.isnan(s) or not 0 <= s <= 1:
        raise DetectorError(f"{detector.name} returned {s!r}; score() must return a number from 0 to 1")
    return float(s)


def keys() -> list[str]:
    """The file name of every detector in coldtrail/detectors."""
    from . import detectors

    return sorted(m.name for m in pkgutil.iter_modules(detectors.__path__))


def read(key: str) -> tuple:
    """A detector's file, compiled but not run yet."""
    from . import detectors  # noqa: F401  the package has to exist before anything in it does

    spec = importlib.util.find_spec(f"{__package__}.detectors.{key}")
    if spec is None:
        raise DetectorError(f"there is no detectors/{key}.py")
    return spec, spec.loader.get_code(spec.name)


def load(key: str, found: tuple | None = None) -> type[Detector]:
    """One detector, by file name. Nothing else is imported, so a broken neighbour can't get in the way."""
    spec, code = found or read(key)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses look their own module up
    exec(code, module.__dict__)
    own = [
        c for c in vars(module).values()
        if isinstance(c, type) and issubclass(c, Detector) and c.__module__ == module.__name__
    ]
    if len(own) != 1:
        raise DetectorError(f"detectors/{key}.py must define exactly one Detector, found {len(own)}")
    return own[0]
