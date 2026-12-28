"""python -m coldtrail <command>

  score NAME        score one detector
  leaderboard       score them all, update README.md and the website
  add-game FILE     check a donated game and add it to the dataset
"""

from __future__ import annotations

import argparse
import inspect
import json
import sys
from pathlib import Path

from . import dataset
from .bank import TACTICS
from .detector import DetectorError, load_all
from .game import IllegalMove
from .score import evaluate

ROOT = Path(__file__).resolve().parents[1]
START, END = "<!-- leaderboard -->", "<!-- /leaderboard -->"
IN_JAVASCRIPT = ("rulebook", "scorecard", "spike")

pct = lambda x, d=0: f"{100 * x:.{d}f}%"


def table(rows: list[dict]) -> str:
    out = ["| # | Detector | Score | Money saved | Honest transfers blocked | " + " | ".join(t.title() for t in TACTICS) + " | By |",
           "|--:|---|--:|--:|--:|" + "--:|" * len(TACTICS) + "---|"]
    for i, r in enumerate(rows, 1):
        tactics = " | ".join(pct(r["by_tactic"][t]) for t in TACTICS)
        out.append(f"| {i} | [{r['name']}](coldtrail/detectors/{r['key']}.py) | **{r['score']}** ± {r['spread']} | "
                   f"{pct(r['saved'])} | {pct(r['false_blocks'], 2)} | {tactics} | [@{r['author']}](https://github.com/{r['author']}) |")
    return "\n".join(out)


def leaderboard() -> None:
    rows, sources = [], {}
    for key, cls in load_all().items():
        rows.append({"key": key, "name": cls.name, "author": cls.author, "about": (cls.__doc__ or "").strip().split("\n")[0], **evaluate(cls).as_dict()})
        if key not in IN_JAVASCRIPT:
            sources[key] = Path(inspect.getfile(cls)).read_text()
    rows.sort(key=lambda r: -r["score"])
    text = table(rows)
    print(text)
    # The page reads this file directly, so it also works without a server.
    lib = {n: (ROOT / "coldtrail" / n).read_text() for n in ("detector.py", "weights.py")}
    payload = {"rows": rows, "sources": sources, "lib": lib}
    (ROOT / "docs/leaderboard.js").write_text(
        "// Written by python -m coldtrail leaderboard\nglobalThis.COLD_TRAIL_BOARD = " + json.dumps(payload) + ";\n")
    readme = ROOT / "README.md"
    if readme.exists():
        t = readme.read_text()
        a, b = t.index(START) + len(START), t.index(END)
        readme.write_text(t[:a] + "\n" + text + "\n" + t[b:])


def main() -> int:
    p = argparse.ArgumentParser(prog="coldtrail", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("score").add_argument("name")
    sub.add_parser("leaderboard")
    sub.add_parser("add-game").add_argument("file", type=Path)
    a = p.parse_args()
    try:
        if a.cmd == "leaderboard":
            leaderboard()
        elif a.cmd == "score":
            known = load_all()
            if a.name not in known:
                print(f"No detector called {a.name}. Known: {', '.join(known)}", file=sys.stderr)
                return 1
            cls = known[a.name]
            print(table([{"key": a.name, "name": cls.name, "author": cls.author, **evaluate(cls).as_dict()}]))
        else:
            print("Added." if dataset.add(a.file.read_text()) else "Already in the dataset.")
    except (DetectorError, IllegalMove, OSError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
