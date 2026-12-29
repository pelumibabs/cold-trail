"""Runs a detector in a process of its own, so nothing it does can reach the simulator that knows the answers.

The booth gets one line of JSON for each transfer and answers with a number. It never sees the seed,
the campaigns or the other months, and every month gets a new booth. The detector's file is not even
imported on this side: one that swapped `random.Random` for its own dice once scored 99.9. Another went
through `functools` to Python's internals and read the simulator's memory, so the booth is locked as well,
before the detector's first line runs: no files, no programs, no network and no other process. On Linux the
kernel holds that lock. Elsewhere only Python does, which stops an accident but not somebody determined.
"""

from __future__ import annotations

import importlib
import json
import os
import re
import subprocess
import sys
import threading
from pathlib import Path

try:
    import resource
except ImportError:  # Windows
    resource = None

from .detector import Detector, DetectorError, ask, load, read
from .seal import seal


# A detector may import these. They are loaded before the door shuts, because nothing can be read after that.
PYTHON = ("bisect", "collections", "dataclasses", "functools", "heapq", "itertools", "math", "random", "statistics")
HELPERS = ("detector", "ledger", "neurons", "trees", "weights")  # the website needs these too
PATIENCE = 180  # seconds for one month. The slowest detector so far needs about two
MEMORY = 2 * 10**9  # bytes
KEEP = {"PATH", "HOME", "LANG", "LC_ALL", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "LD_LIBRARY_PATH", "PYTHONHOME"}  # a detector has no use for the rest
SHUT = ("os.", "subprocess.", "socket.", "ctypes.", "shutil.", "mmap.", "fcntl.", "signal.", "winreg.", "_winapi.", "sqlite3.", "urllib.", "http.", "pty.", "syslog.", "tempfile.", "glob.", "pathlib.")


def lock() -> None:
    """Shut this process in as far as Python can. It names what was tried, and the kernel's seal is what holds."""
    root = Path(__file__).resolve().parent
    homes = tuple({str(Path(p).resolve()) + os.sep for p in (sys.prefix, sys.base_prefix, sys.exec_prefix, os.path.dirname(os.__file__), root)})
    real, writing = os.path.realpath, os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC

    def hook(event, args):
        if event == "open":  # reading Python's own modules is how imports work, and nothing else may be opened
            path, _, flags = args
            if isinstance(path, str) and not (flags or 0) & writing and path.endswith((".py", ".pyc", ".so", ".pyd", ".dylib", ".dll")) and real(path).startswith(homes):
                return
        elif not event.startswith(SHUT) or event in ("os.listdir", "os.scandir"):
            return
        raise PermissionError(f"a detector may not use {event}")

    def refuse(*_):
        raise PermissionError("a detector may not use other programs")

    for name in ("_posixsubprocess", "_winapi"):  # the one way to start a program that no hook hears about
        if name in sys.modules:
            for start in {"fork_exec", "CreateProcess"} & {*dir(sys.modules[name])}:
                setattr(sys.modules[name], start, refuse)
    subprocess._fork_exec = refuse
    sys.addaudithook(hook)


class Booth(Detector):
    """Stands in for a detector and passes everything on to the process that holds the real one."""

    def __init__(self, key: str) -> None:
        self.name, self.late = key, False
        root = str(Path(__file__).resolve().parents[1])
        self.process = subprocess.Popen(
            [sys.executable, "-c", "from coldtrail.booth import serve; serve()", key], cwd=root,
            env={k: v for k, v in os.environ.items() if k in KEEP} | {"PYTHONPATH": root}, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.clock = threading.Timer(PATIENCE, self._give_up)
        self.clock.daemon = True
        self.clock.start()

    def _give_up(self) -> None:
        self.late = True
        self.process.kill()

    def _stopped(self) -> DetectorError:
        return DetectorError(f"{self.name} took more than {PATIENCE} seconds for one month" if self.late else f"{self.name} stopped in the middle of a month")

    def _say(self, *message) -> None:
        try:
            self.process.stdin.write(json.dumps(message) + "\n")
            self.process.stdin.flush()
        except OSError as e:
            raise self._stopped() from e

    def _hear(self):
        try:
            answer = json.loads(self.process.stdout.readline(2000))
        except ValueError as e:
            raise self._stopped() from e
        if isinstance(answer, str):
            raise DetectorError(answer)
        return answer

    def card(self) -> dict[str, str]:
        """The detector's name, author and first line of its docstring."""
        self._say("card", None)
        try:
            name, author, about = self._hear()
        except (TypeError, ValueError) as e:
            raise DetectorError(f"{self.name} has no proper name, author and docstring") from e
        # These go into the README's table and a link, so they can't hold markup.
        for what, text, shape in (("name", name, r"[\w .,'+-]{1,30}"), ("author", author, r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})"), ("docstring", about, r"[^<>|\[\]`]{0,200}")):
            if not isinstance(text, str) or not re.fullmatch(shape, text):
                raise DetectorError(f"{self.name}: this {what} can't be shown on the leaderboard: {str(text)[:60]!r}")
        return {"name": name, "author": author, "about": about}

    def score(self, tx: dict) -> float:
        self._say("score", tx)
        return self._hear()

    def learn(self, tx: dict, is_fraud: bool) -> None:
        self._say("learn", tx, is_fraud)

    def __enter__(self) -> Booth:
        return self

    def __exit__(self, *_) -> None:
        self.clock.cancel()
        self.process.kill()
        self.process.communicate()


def serve() -> None:
    """The other side: load one detector and answer until the line goes quiet."""
    out, sys.stdout = sys.stdout, sys.stderr  # a detector that prints must not talk over the answers
    say = lambda x: print(json.dumps(x), file=out, flush=True)
    try:
        key = sys.argv[1]
        for name in (*PYTHON, *(f"coldtrail.{name}" for name in HELPERS)):
            importlib.import_module(name)
        found = read(key)
        if resource:
            resource.setrlimit(resource.RLIMIT_AS, (MEMORY, resource.getrlimit(resource.RLIMIT_AS)[1]))
        seal()
        lock()
        cls = load(key, found)
        detector = cls()
        for line in sys.stdin:
            kind, tx, *truth = json.loads(line)
            if kind == "learn":
                detector.learn(tx, *truth)
            elif kind == "card":
                say([cls.name, cls.author, (cls.__doc__ or "").strip().split("\n")[0]])
            else:
                say(ask(detector, tx))
    except (PermissionError, ImportError) as e:
        say(f"{sys.argv[1]} reached for something a detector may not use ({e}). It can compute, remember, and import {', '.join(PYTHON)} and coldtrail.ledger.")
    except Exception as e:  # the message goes to the arena, which stops the month
        say((str(e) if isinstance(e, DetectorError) else f"{sys.argv[1]} crashed: {e!r}")[:400])
