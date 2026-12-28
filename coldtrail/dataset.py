"""Check donated games and add them to data/games.jsonl. Names and dates are never stored."""

from __future__ import annotations

import json
from pathlib import Path

from .detector import load_all
from .game import Game, IllegalMove, replay

FILE = Path(__file__).resolve().parents[1] / "data" / "games.jsonl"
MAX_MOVES = 200


def check(text: str) -> dict:
    """Read a donated game from JSON, or from an issue body with a ```json block."""
    if "```" in text:
        text = text.split("```")[1].removeprefix("json")
    try:
        g = json.loads(text)
    except json.JSONDecodeError as e:
        raise IllegalMove(f"Not valid JSON: {e}") from e
    if not isinstance(g, dict) or not {"seed", "detector", "moves", "cashed"} <= g.keys():
        raise IllegalMove("A game needs seed, detector, moves and cashed.")
    seed, name, moves = g["seed"], g["detector"], g["moves"]
    if type(seed) is not int or not 0 <= seed < 2**32 or not isinstance(moves, list) or len(moves) > MAX_MOVES:
        raise IllegalMove("Seed or moves are out of range.")
    known = load_all()
    if not isinstance(name, str) or name not in known:
        raise IllegalMove(f"Unknown detector: {name!r}")
    played: Game = replay(seed, moves, known[name]())
    if played.cashed != g["cashed"]:
        raise IllegalMove(f"Replay cashed {played.cashed}, the file says {g['cashed']!r}.")
    return {"seed": seed, "detector": name, "moves": moves, "cashed": played.cashed}


def add(text: str, file: Path = FILE) -> bool:
    """Returns False if this exact game is already in the dataset."""
    line = json.dumps(check(text), separators=(",", ":"))
    old = file.read_text().splitlines() if file.exists() else []
    if line in old:
        return False
    file.parent.mkdir(exist_ok=True)
    with file.open("a") as f:
        f.write(line + "\n")
    return True
