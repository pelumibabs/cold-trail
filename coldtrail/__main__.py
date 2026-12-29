"""python -m coldtrail <command>

  score NAME        score one detector on 40 new months, and on the eight public ones
  leaderboard       score them all, update README.md and the website
  add-game FILE     check a posted game and add it to the dataset
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import dataset
from .bank import TACTICS, run
from .booth import HELPERS, Booth
from .seal import can_seal
from .detector import DetectorError, keys
from .game import IllegalMove
from .score import SEEDS, fresh_months, referee

ROOT = Path(__file__).resolve().parents[1]
START, END = "<!-- leaderboard -->", "<!-- /leaderboard -->"
IN_JAVASCRIPT = ("rulebook", "scorecard", "spike", "flock", "thicket")

pct = lambda x, d=0: f"{100 * x:.{d}f}%"


def table(rows: list[dict]) -> str:
    """What the README shows."""
    out = ["| # | Detector | Score | Money saved | Honest transfers blocked | Right when fraud is rare | By |", "|--:|---|--:|--:|--:|--:|---|"]
    for i, r in enumerate(rows, 1):
        out.append(f"| {i} | [{r['name']}](coldtrail/detectors/{r['key']}.py) | **{r['score']}** ± {r['error']} | {pct(r['saved'])} | "
                   f"{pct(r['false_blocks'], 2)} | {pct(r['right_when_rare'])} | [@{r['author']}](https://github.com/{r['author']}) |")
    return "\n".join(out)


def report(r: dict) -> str:
    """What `score` prints: the row for the README, and what it leaves out."""
    tactics = ", ".join(f"{t} {pct(r['by_tactic'][t])}" for t in TACTICS)
    return f"{table([r]).replace('| 1 |', '| new |')}\n\nMoney saved by tactic: {tactics}.\nScore on the eight public months: {r['public']}."


def standing(r: dict) -> str:
    """Where a new score would land among the detectors on the site."""
    file = ROOT / "docs/leaderboard.js"
    if not file.exists():
        return ""
    others = [o for o in json.loads(file.read_text(encoding="utf-8").split("=", 1)[1].strip().rstrip(";"))["rows"] if o["key"] != r["key"]]
    ahead = [o for o in others if o["score"] > r["score"]]
    return f"That would be number {len(ahead) + 1} of {len(others) + 1}" + (f", behind {ahead[-1]['name']} at {ahead[-1]['score']}." if ahead else ". Nobody is ahead of you.")


def month(key: str) -> dict:
    """Every transfer of the first leaderboard month, packed small for the chart on the website.

    Two characters each: quarter hours since the last transfer, and the score in steps of 1/56,
    so 28 and up is blocked. `fraud` holds the gaps between the positions of the fraud, and `order`
    says which tactic each week starts.
    """
    with Booth(key) as booth:
        played = run(booth, SEEDS[0])
    log = played.log
    quarter = [int(tx["hour"] * 4) for tx, _, _ in log]
    fraud = [i for i, (_, is_fraud, _) in enumerate(log) if is_fraud]
    gaps = [b - a for a, b in zip([0, *quarter], quarter)]
    return {
        "dots": "".join(chr(35 + min(g, 56)) + chr(35 + int(s * 56)) for g, (_, _, s) in zip(gaps, log)),
        "fraud": [b - a for a, b in zip([0, *fraud], fraud)],
        "order": played.order,
    }


def describe(key: str, fresh: list[int]) -> dict:
    with Booth(key) as booth:
        card = booth.card()
    return {"key": key, **card, **referee(key, fresh)}


def leaderboard() -> None:
    rows, sources, months, new = [], {}, {}, fresh_months()
    for key in keys():
        rows.append(describe(key, new))
        months[key] = month(key)
        if key not in IN_JAVASCRIPT:
            sources[key] = (ROOT / f"coldtrail/detectors/{key}.py").read_text()
    rows.sort(key=lambda r: -r["score"])
    text = table(rows)
    print(text)
    # The page reads this file directly, so it also works without a server.
    lib = {f"{n}.py": (ROOT / "coldtrail" / f"{n}.py").read_text() for n in HELPERS}
    (ROOT / "docs/leaderboard.js").write_text(
        "// Written by python -m coldtrail leaderboard\nglobalThis.COLD_TRAIL_BOARD = " + json.dumps({"rows": rows}) + ";\n")
    (ROOT / "docs/python.js").write_text(
        "// Written by python -m coldtrail leaderboard. Only fetched to play against a detector without a JavaScript version.\nglobalThis.COLD_TRAIL_PYTHON = " + json.dumps({"lib": lib, "sources": sources}) + ";\n")
    (ROOT / "docs/months.js").write_text(
        "// Written by python -m coldtrail leaderboard\nglobalThis.COLD_TRAIL_MONTHS = " + json.dumps(months, separators=(",", ":")) + ";\n")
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
    if a.cmd != "add-game" and not can_seal():
        print("Only Linux can fully lock a detector in. On this computer, run only detectors whose code you have read.", file=sys.stderr)
    try:
        if a.cmd == "leaderboard":
            leaderboard()
        elif a.cmd == "score":
            if a.name not in keys():
                print(f"No detector called {a.name}. Known: {', '.join(keys())}", file=sys.stderr)
                return 1
            row = describe(a.name, fresh_months())
            print(report(row))
            print(standing(row))
            if row["public"] - row["score"] > max(8, 7.5 * row["error"]):  # three standard errors, with only eight public months
                print("It does much better on the public months than on new ones. It may be tuned to them.")
        else:
            print("Added." if dataset.add(a.file.read_text()) else "Already in the dataset.")
    except (DetectorError, IllegalMove, OSError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
