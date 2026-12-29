import json
import random
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from coldtrail import dataset
from coldtrail.detector import load
from coldtrail.game import EXIT, LOOT, NAMES, VAULT, Game, IllegalMove, replay

ROOT = Path(__file__).resolve().parents[1]
BUILT_IN = {"rulebook": "Rulebook", "scorecard": "Scorecard", "spike": "Spike", "flock": "Flock", "thicket": "Thicket"}


def random_game(seed, key, rng):
    g, moves = Game(seed, load(key)()), []
    while not g.over and len(moves) < 60:
        if rng.random() < 0.35:
            m = ["wait", rng.choice([1, 3, 6, 12])]
            g.wait(m[1])
        else:
            free = [a for a in g.ledger.accounts.values() if a.balance > 0 and a.id not in g.locked]
            a = rng.choice(free)
            to = rng.choice([n for n in (*NAMES, VAULT, EXIT) if n != a.id])
            if to in g.locked or (to == EXIT and (a.id == VAULT or not g.gate_open)):
                continue
            m = ["send", a.id, to, max(1, int(a.balance * rng.uniform(0.02, 0.6)))]
            if to != EXIT:
                m[3] = min(m[3], g.limit[to] - g.ledger.accounts[to].balance)
                if m[3] < 1:
                    continue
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
    g = Game(1, load("rulebook")())
    with pytest.raises(IllegalMove):
        g.send(*move)
    assert g.hour == 9 and not g.trail and g.ledger.accounts["Loot"].balance == LOOT


def test_a_blocked_account_is_frozen_with_its_money():
    d = load("rulebook")()
    d.score = lambda tx: 0.9
    g = Game(1, d)
    assert g.send("Loot", "Wren", 500)["blocked"]
    assert g.over and g.cashed == 0 and g.ledger.accounts["Loot"].balance == LOOT


def test_the_clock_ends_the_game():
    g = Game(1, load("rulebook")())
    for _ in range(4):
        g.wait(12)
    assert g.over and g.hour == g.end_hour


def test_birds_have_limits_and_the_gate_has_hours():
    g = Game(1, load("rulebook")())
    small = min(NAMES, key=g.limit.get)
    with pytest.raises(IllegalMove, match="carry"):
        g.send("Loot", small, g.limit[small] + 1)
    fields = [Game(s, load("rulebook")()) for s in range(300)]
    assert len({(*g.limit.values(), g.shuts, g.shut_for) for g in fields}) == 300
    for g in fields[:20]:
        g.send("Loot", "Wren", 100)
        while g.gate_open and not g.over:
            g.wait(1)
        if not g.over:
            with pytest.raises(IllegalMove, match="gate"):
                g.send("Wren", "Exit", 1)


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_one_plan_does_not_win_every_day():
    """Before birds had limits and the gate had hours, one memorised plan beat par on nearly every field."""
    script = """
      const E = require(process.argv[1]), h = JSON.parse(process.argv[2]);
      let won = 0;
      for (let seed = 1000; seed < 1200; seed++) {
        const g = new E.Game(seed, new E.Spike());
        for (const [kind, ...a] of h.moves) { if (g.over) break; if (kind === "wait") g.wait(...a); else if (!g.problem(...a)) g.send(...a); }
        won += g.cashed >= E.par(seed, () => new E.Spike());
      }
      console.log(won);"""
    text = (ROOT / "docs/app.js").read_text(encoding="utf-8")
    heist = text.split("const HEIST = ")[1].split(";\n")[0]
    out = subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js"), heist], capture_output=True, text=True, check=True).stdout
    assert int(out) < 60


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
    assert replay(12, game["moves"], load("scorecard")()).trail == g.trail


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_every_field_has_three_feathers_worth_playing_for():
    """Par is the third feather. A scripted thief who sees only what a player sees has reached it."""
    script = """
      const E = require(process.argv[1]), out = {};
      for (const k of ["Rulebook", "Scorecard", "Thicket", "Spike", "Flock"])
        out[k] = Array.from({ length: 40 }, (_, s) => E.marks(E.par(s * 7919 + 1, () => new E[k]())));
      console.log(JSON.stringify(out));"""
    out = json.loads(subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js")], capture_output=True, text=True, check=True).stdout)
    assert all(0 < one < two < three <= LOOT for marks in out.values() for one, two, three in marks)
    middle = {k: sorted(m[2] for m in marks)[20] for k, marks in out.items()}
    assert min(middle["Rulebook"], middle["Scorecard"]) > 1.3 * max(middle["Spike"], middle["Flock"], middle["Thicket"])


def test_the_recorded_heist_plays_out_as_shown():
    text = (ROOT / "docs/app.js").read_text(encoding="utf-8")
    heist = json.loads(text.split("const HEIST = ")[1].split(";\n")[0])
    g = replay(heist["seed"], heist["moves"], load(heist["detector"])())
    assert g.cashed == heist["cashed"] and g.trail[-1]["blocked"]


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_the_suggested_first_move_never_freezes_the_stash():
    script = """
      const E = require(process.argv[1]), frozen = [];
      for (const k of ["Rulebook", "Thicket", "Scorecard", "Spike", "Flock"]) for (let s = 0; s < 400; s++) for (const bird of E.NAMES) {
        const g = new E.Game(s * 7919 + 1, new E[k]());
        if (g.send("Loot", bird, Math.min(E.offer(g, "Loot"), g.room(bird))).blocked) frozen.push([k, s, bird]);
      }
      console.log(JSON.stringify(frozen));"""
    out = subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js")], capture_output=True, text=True, check=True).stdout
    assert json.loads(out) == []


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_beginners_who_follow_the_coaching_usually_win_a_feather():
    script = """
      const E = require(process.argv[1]), won = {};
      function play(seed, owl) {
        const g = new E.Game(seed, new E[owl]());
        for (let turn = 0; !g.over; turn++) {
          const birds = E.NAMES.filter((n) => !g.locked.has(n)), holds = (n) => g.accounts[n].balance;
          const full = birds.filter((n) => holds(n) > 0).sort((a, b) => holds(b) - holds(a)), free = birds.filter((n) => g.room(n) >= 200);
          const stash = !g.locked.has("Loot") && holds("Loot") > 0 && free.length;
          let t;
          if (g.gateOpen() && full.length && (turn % 2 || !stash)) t = g.send(full[0], "Exit", E.offer(g, full[0]));
          else if (stash) { const n = free[(turn >> 1) % free.length]; t = g.send("Loot", n, Math.min(g.room(n), E.offer(g, "Loot"))); }
          const h = t ? E.rest(t.score) : 1;
          if (h && !g.over) g.wait(h);
        }
        return g.cashed;
      }
      for (const owl of ["Rulebook", "Thicket", "Scorecard", "Spike", "Flock"]) {
        won[owl] = 0;
        for (let s = 0; s < 40; s++) won[owl] += play(s * 104729 + 5, owl) >= E.marks(E.par(s * 104729 + 5, () => new E[owl]()))[0];
      }
      console.log(JSON.stringify(won));"""
    out = subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js")], capture_output=True, text=True, check=True).stdout
    won = json.loads(out)
    assert min(won.values()) >= 24 and sum(won.values()) >= 160, won


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_the_browser_replays_a_posted_game_and_refuses_a_made_up_one():
    """Games on the players' board come from strangers, so each one is played again before it counts."""
    script = """
      const E = require(process.argv[1]), good = JSON.parse(process.argv[2]);
      const play = (moves) => { try { return E.replay(good.seed, new E.Spike(), moves).cashed; } catch { return "refused"; } };
      console.log(JSON.stringify([play(good.moves), ...[[["constructor"]], [["wait", 2]], [["send", "Loot", "Exit", 5]], [["send", "Loot", "Wren", 1e9]],
        [["send", "Loot", "Wren", "5"]], [["__proto__", 1]], ["wait"], [null], [["wait", 1, 1]],
        [["send", ["Loot"], "Exit", 5]], [["send", "Loot", ["Wren"], 5]], [["send", "Loot", "__proto__", 5]], [["send", "constructor", "Exit", 5]], [["wait", [1]]]].map(play),
        "balance" in {}]));"""
    game, _ = random_game(9, "spike", random.Random(2))
    out = subprocess.run(["node", "-e", script, str(ROOT / "docs/engine.js"), json.dumps(game)], capture_output=True, text=True, check=True).stdout
    assert json.loads(out) == [game["cashed"], *["refused"] * 14, False]


def test_the_terms_people_agree_to_carry_the_date_the_game_remembers():
    """Change the terms without the date in app.js and people who posted before would never be asked again."""
    asked = re.search(r'const TERMS = "([\d-]+)"', (ROOT / "docs/app.js").read_text(encoding="utf-8"))[1]
    assert f'<time datetime="{asked}">' in (ROOT / "docs/terms.html").read_text(encoding="utf-8")
    assert 'href="terms.html"' in (ROOT / "docs/index.html").read_text(encoding="utf-8")
