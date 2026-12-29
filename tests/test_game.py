import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest

from coldtrail import dataset
from coldtrail.detector import load_all
from coldtrail.game import EXIT, LOOT, NAMES, VAULT, Game, IllegalMove, replay

ROOT = Path(__file__).resolve().parents[1]
BUILT_IN = {"rulebook": "Rulebook", "scorecard": "Scorecard", "spike": "Spike", "flock": "Flock"}


def random_game(seed, key, rng):
    g, moves = Game(seed, load_all()[key]()), []
    while not g.over and len(moves) < 60:
        if rng.random() < 0.35:
            m = ["wait", rng.choice([1, 3, 6, 12])]
            g.wait(m[1])
        else:
            free = [a for a in g.ledger.accounts.values() if a.balance > 0 and a.id not in g.locked]
            a = rng.choice(free)
            to = rng.choice([n for n in (*NAMES, VAULT, EXIT) if n != a.id])
            if to in g.locked or (a.id == VAULT and to == EXIT):
                continue
            m = ["send", a.id, to, max(1, int(a.balance * rng.uniform(0.02, 0.6)))]
            g.send(*m[1:])
        moves.append(m)
    return {"seed": seed, "detector": key, "moves": moves, "cashed": g.cashed}, g


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_browser_and_python_play_the_same_game():
    rng = random.Random(0)
    games = [random_game(rng.randrange(2**32), k, rng) for k in BUILT_IN for _ in range(60)]
    script = """
      const E = require(process.argv[1]), names = JSON.parse(process.argv[2]);
      const games = JSON.parse(require("fs").readFileSync(0, "utf8"));
      console.log(JSON.stringify(games.map((g) => {
        const x = new E.Game(g.seed, new E[names[g.detector]]());
        for (const [kind, ...a] of g.moves) x[kind](...a);
        return { hour: x.hour, over: x.over, cashed: x.cashed, moves: x.moves,
          accounts: Object.values(x.accounts).map((a) => [a.id, a.age, a.usual, a.balance]),
          trail: x.trail.map((t) => [t.score, t.blocked, ...Object.values(t.signals)]) };
      })));"""
    out = subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js"), json.dumps(BUILT_IN)],
                         input=json.dumps([g for g, _ in games]), capture_output=True, text=True, check=True)
    results = json.loads(out.stdout)
    assert sum(any(t["blocked"] for t in p.trail) for _, p in games) > 20
    for (g, py), js in zip(games, results, strict=True):
        assert (js["hour"], js["over"], js["cashed"], js["moves"]) == (py.hour, py.over, py.cashed, g["moves"])
        assert js["accounts"] == [[a.id, a.age_days, a.usual, a.balance] for a in py.ledger.accounts.values()]
        for a, b in zip(js["trail"], py.trail, strict=True):
            assert a == pytest.approx([b["score"], b["blocked"], *b["signals"].values()], abs=1e-9)


@pytest.mark.parametrize("move", [
    ("Loot", "Loot", 5), ("Loot", "Exit", 5), ("Loot", "Wren", 0), ("Loot", "Wren", -5), ("Loot", "Wren", LOOT + 1),
    ("Loot", "Wren", 2.5), ("Wren", "Exit", 1), ("Loot", "Nobody", 5), ("Nobody", "Wren", 5),
])
def test_illegal_transfers_change_nothing(move):
    g = Game(1, load_all()["rulebook"]())
    with pytest.raises(IllegalMove):
        g.send(*move)
    assert g.hour == 9 and not g.trail and g.ledger.accounts["Loot"].balance == LOOT


def test_a_blocked_account_is_frozen_with_its_money():
    g = Game(1, load_all()["rulebook"]())
    assert g.send("Loot", "Wren", LOOT)["blocked"]
    assert g.over and g.cashed == 0 and g.ledger.accounts["Loot"].balance == LOOT


def test_the_clock_ends_the_game():
    g = Game(1, load_all()["rulebook"]())
    for _ in range(4):
        g.wait(12)
    assert g.over and g.hour == g.end_hour


def test_donated_games_are_replayed(tmp_path):
    game, _ = random_game(9, "spike", random.Random(2))
    f = tmp_path / "games.jsonl"
    issue = "Here is my game\n```json\n" + json.dumps({**game, "player": "someone"}) + "\n```\nthanks"
    assert dataset.add(issue, f) and not dataset.add(json.dumps(game), f)
    assert json.loads(f.read_text()) == game
    for bad in ({**game, "cashed": game["cashed"] + 1}, {**game, "detector": "nope"}, {**game, "moves": [["send"]]},
                {**game, "moves": [["wait", 2]]}, {"seed": 1}, [], {**game, "seed": -1},
                {**game, "moves": [["send", ["x"], "Wren", 5]]}, {**game, "detector": ["spike"]}):
        with pytest.raises(IllegalMove):
            dataset.add(json.dumps(bad), f)
    with pytest.raises(IllegalMove):
        dataset.add("not json", f)
    assert len(f.read_text().splitlines()) == 1


def test_replay_matches():
    game, g = random_game(12, "scorecard", random.Random(4))
    assert replay(12, game["moves"], load_all()["scorecard"]()).trail == g.trail


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_par_is_reachable_and_harder_owls_have_a_lower_par():
    script = """
      const E = require(process.argv[1]), out = {};
      for (const k of ["Rulebook", "Spike", "Scorecard", "Flock"]) {
        const pars = Array.from({ length: 40 }, (_, s) => E.par(s * 7919 + 1, () => new E[k]()));
        out[k] = [pars.reduce((a, b) => a + b) / 40, Math.min(...pars), Math.max(...pars)];
      }
      console.log(JSON.stringify(out));"""
    out = json.loads(subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js")], capture_output=True, text=True, check=True).stdout)
    assert all(0 < low and high <= LOOT for _, low, high in out.values())
    assert out["Rulebook"][0] > 2 * out["Spike"][0] and out["Flock"][0] == min(v[0] for v in out.values())


def test_the_recorded_heist_plays_out_as_shown():
    text = (ROOT / "docs/app.js").read_text(encoding="utf-8")
    heist = json.loads(text.split("const HEIST = ")[1].split(";\n")[0])
    g = replay(heist["seed"], heist["moves"], load_all()[heist["detector"]]())
    assert g.cashed == heist["cashed"] and g.trail[-1]["blocked"]
