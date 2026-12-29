"""Runs a detector in a process of its own, so nothing it does can reach the simulator that knows the answers.

The booth gets one line of JSON for each transfer and answers with a number. It never sees the seed,
the campaigns or the other months, and every month gets a new booth. The detector's file is not even
imported on this side: one that swapped `random.Random` for its own dice once scored 99.9.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from .detector import Detector, DetectorError, ask, load


class Booth(Detector):
    """Stands in for a detector and passes everything on to the process that holds the real one."""

    def __init__(self, key: str) -> None:
        self.name = key
        root = str(Path(__file__).resolve().parents[1])
        self.process = subprocess.Popen(
            [sys.executable, "-c", "from coldtrail.booth import serve; serve()", key], cwd=root,
            env={**os.environ, "PYTHONPATH": root}, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")

    def _say(self, *message) -> None:
        try:
            self.process.stdin.write(json.dumps(message) + "\n")
            self.process.stdin.flush()
        except (BrokenPipeError, OSError) as e:
            raise DetectorError(f"{self.name} stopped in the middle of a month") from e

    def _hear(self):
        try:
            answer = json.loads(self.process.stdout.readline())
        except json.JSONDecodeError as e:
            raise DetectorError(f"{self.name} stopped in the middle of a month") from e
        if isinstance(answer, str):
            raise DetectorError(answer)
        return answer

    def card(self) -> dict[str, str]:
        """The detector's name, author and first line of its docstring."""
        self._say("card", None)
        name, author, about = self._hear()
        return {"name": name, "author": author, "about": about}

    def score(self, tx: dict) -> float:
        self._say("score", tx)
        return self._hear()

    def learn(self, tx: dict, is_fraud: bool) -> None:
        self._say("learn", tx, is_fraud)

    def __enter__(self) -> Booth:
        return self

    def __exit__(self, *_) -> None:
        self.process.kill()
        self.process.communicate()


def serve() -> None:
    """The other side: load one detector and answer until the line goes quiet."""
    out, sys.stdout = sys.stdout, sys.stderr  # a detector that prints must not talk over the answers
    say = lambda x: print(json.dumps(x), file=out, flush=True)
    try:
        cls = load(sys.argv[1])
        detector = cls()
        for line in sys.stdin:
            kind, tx, *truth = json.loads(line)
            if kind == "learn":
                detector.learn(tx, *truth)
            elif kind == "card":
                say([str(cls.name), str(cls.author), (cls.__doc__ or "").strip().split("\n")[0]])
            else:
                say(ask(detector, tx))
    except Exception as e:  # the message goes to the arena, which stops the month
        say(str(e) if isinstance(e, DetectorError) else f"{sys.argv[1]} crashed: {e!r}")
