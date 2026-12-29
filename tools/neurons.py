"""Train the neurons behind Murmur, and test fairly whether spiking helps.

Three networks see the same numbers, have the same size and are trained the same way, straight on
the leaderboard's own score, with a surrogate gradient where a spike has no slope:

  spikes      a neuron fires at 1, sends a whole spike and loses 1 from its charge
  no spikes   the same leaking charge, but it sends a smooth signal all the time and never resets
  no memory   the smooth signal again, with the charge wiped after every transfer

Each kind first picks its own learning rate, on months kept for choosing (1000 to 1011). Then it is
trained six more times from new random starts and scored on 40 months nobody has used.

All of that happens twice. The first time the networks see everything Murmur sees, and several of those
numbers already count the past, like "transfers in the last 6 hours". The second time they see only the
transfer itself, so anything they know about the past has to be in their own charge.

Then six more spiking networks are trained for the game, with one extra lesson: a first small payment to
a stranger is no reason to freeze anyone. The game opens with one, and without the lesson some networks
end it there. The best of them, by the months kept for choosing, becomes coldtrail/neurons.py.

Run: pip install jax && python tools/neurons.py   (over an hour on four cores)
     python tools/neurons.py murmur               (only the last part, about ten minutes)
"""

import json
import math
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path
from statistics import mean, stdev

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("XLA_FLAGS", "--xla_cpu_multi_thread_eigen=false intra_op_parallelism_threads=1")

import numpy as np  # noqa: E402

from coldtrail.bank import TACTICS, run  # noqa: E402
from coldtrail.detectors import murmur  # noqa: E402
from coldtrail.score import SEEDS, evaluate  # noqa: E402

LEARN, CHOOSE, UNSEEN = range(6000, 6160), range(1000, 1012), range(9200, 9240)
assert not {*LEARN, *CHOOSE} & {*SEEDS, *UNSEEN}
RATES, TRIES, STARTS, GAME, STEPS = (0.05, 0.1, 0.2), (1, 2), range(11, 17), range(21, 27), 700
PAST = [2, 3, 4, 7, 8, 9]  # the inputs that count or remember earlier transfers: rush, relay, stranger, lonely and both fears
NEURONS, INPUTS, BATCH, QUIET = 24, 11, 6, 4  # QUIET months of a batch have no fraud reports, as in the game
EVENTS, CAMPAIGNS, LONGEST, SENDERS = 7000, 60, 26, 161


class NoSpikes(murmur.Murmur):
    def fire(self, charge):
        return [1 / (1 + math.exp(max(-60.0, min(60.0, -4 * (v - 1))))) for v in charge], charge


class NoMemory(NoSpikes):
    def recall(self, account, hour):
        return [0.0] * len(self.net["bias"]), 0.0


KINDS = {"spikes": murmur.Murmur, "no spikes": NoSpikes, "no memory": NoMemory}


class Watch(murmur.Murmur):
    """Lets everything through and writes down what the neurons would have been shown."""

    def __init__(self):
        super().__init__()
        self.rows = []

    def score(self, tx):
        self.rows.append((self.look(tx), tx["sender"], tx["payee"], tx["hour"]))
        self.crowd.setdefault(tx["payee"], set()).add(tx["sender"])
        return 0.0


def record(seed):
    """One month as arrays. `cash` is each theft's share of the leaderboard score."""
    d = Watch()
    r = run(d, seed)
    who = {a: i for i, a in enumerate(dict.fromkeys(row[1] for row in d.rows))}
    assert len(d.rows) <= EVENTS and len(who) < SENDERS
    m = {"x": np.zeros((EVENTS, INPUTS), "f4"), "sender": np.full(EVENTS, SENDERS - 1), "payee": np.full(EVENTS, SENDERS - 1),
         "rest": np.zeros(EVENTS, "f4"), "far": np.zeros(EVENTS, "f4"), "honest": np.zeros(EVENTS, "f4"),
         "where": np.zeros((CAMPAIGNS, LONGEST), int), "real": np.zeros((CAMPAIGNS, LONGEST), "f4"), "cash": np.zeros((CAMPAIGNS, LONGEST), "f4")}
    loot = {t: sum(c.loot for c in r.campaigns if c.tactic == t) for t in TACTICS}
    number, steps, last = {id(c): i for i, c in enumerate(r.campaigns)}, {}, {}
    for i, ((x, sender, payee, hour), (c, cash)) in enumerate(zip(d.rows, r.cash)):
        m["x"][i], m["sender"][i], m["payee"][i] = x, who[sender], who.get(payee, SENDERS - 1)
        m["rest"][i], last[sender] = hour - last.get(sender, hour), hour
        m["far"][i], last[payee] = hour - last.get(payee, hour), hour
        m["honest"][i] = c is None
        if c is not None and id(c) in number:
            k = number[id(c)]
            j = steps[k] = steps.get(k, -1) + 1
            m["where"][k, j], m["real"][k, j], m["cash"][k, j] = i, 1, cash / loot[c.tactic] / len(TACTICS)
    m["honest"] /= m["honest"].sum()
    return m


def first_payments(rng, n):
    """Calm payments to someone new, like the ones a game opens with. Half come from the stash and half from a bird."""
    x = np.zeros((n, INPUTS), "f4")
    x[:, [4, 7]] = 1  # nobody has paid this account before
    half = n // 2
    times = np.concatenate([rng.uniform(1000, 5000, half) / rng.uniform(600, 3000, half), rng.uniform(0.2, 1.2, n - half)])
    x[:half, 1] = rng.uniform(0.02, 0.12, half)
    x[half:, 1] = rng.uniform(0.1, 0.6, n - half)
    x[half:, 2] = rng.choice([0, 0.25], n - half)
    x[half:, 3] = 1  # the crumbs have just arrived
    x[half:, 5] = np.clip(1 - rng.uniform(15, 1215, n - half) / 180, 0, 1)
    x[:, 0], x[:, 10] = np.clip(np.log2(np.maximum(times, 1)) / 4, 0, 1), np.log1p(times) / 3
    return x


def train(kind, seed, rate, months, gentle=False):
    import jax
    import jax.numpy as jnp

    @jax.custom_vjp
    def spike(v):
        return (v >= 0).astype(v.dtype)

    spike.defvjp(lambda v: (spike(v), v), lambda v, g: (g / (1 + 4 * jnp.abs(v)) ** 2,))
    plus = jax.nn.softplus
    rng = np.random.default_rng(seed)
    arr = lambda x: jnp.asarray(x, "float32")
    p = {"w": arr(rng.normal(0.15, 0.5, (NEURONS, INPUTS))), "bias": arr(rng.normal(-0.1, 0.3, NEURONS)), "tau": arr(rng.uniform(0, math.log(60), NEURONS)),
         "ear": arr(math.log(3)), "carry": arr(rng.normal(-4, 0.3, NEURONS)), "out": arr(rng.normal(0.6, 0.6, NEURONS)), "start": arr(-5)}

    def listen(p, m):
        """The listener's verdict on every transfer of a month."""
        tau, ear, carry = jnp.exp(jnp.clip(p["tau"], 0, 6.5)), jnp.exp(jnp.clip(p["ear"], 0, 6)), plus(p["carry"])

        def transfer(state, e):
            charge, heard = state
            drive, s, r, rest, far = e
            v = drive if kind == "no memory" else charge[s] * jnp.exp(-rest / tau) + drive
            h = 0.0 if kind == "no memory" else heard[s] * jnp.exp(-rest / ear)
            z = spike(v - 1) if kind == "spikes" else jax.nn.sigmoid(4 * (v - 1))
            h = h + z @ p["out"]
            if kind != "no memory":
                charge = charge.at[s].set(v - z if kind == "spikes" else v)
                charge = charge.at[r].set(charge[r] * jnp.exp(-far / tau) + z * carry).at[-1].set(0.0)
                heard = heard.at[s].set(h).at[r].multiply(jnp.exp(-far / ear))
            return (charge, heard), h

        blank = jnp.zeros((SENDERS, NEURONS)), jnp.zeros(SENDERS)
        return jax.lax.scan(transfer, blank, (m["x"] @ p["w"].T + p["bias"], m["sender"], m["payee"], m["rest"], m["far"]))[1] + p["start"]

    def loss(p, batch, sharp, calm):
        def one(m):
            v = listen(p, m) * sharp
            free = jnp.cumsum(jax.nn.log_sigmoid(-v[m["where"]]) * m["real"], 1)  # is the campaign still running?
            score = 1 - (m["cash"] * jnp.exp(free)).sum() - 10 * (jax.nn.sigmoid(v) * m["honest"]).sum()
            guess = -(m["real"] * jax.nn.log_sigmoid(v[m["where"]])).sum() / m["real"].sum() + 8 * (plus(v) * m["honest"]).sum()
            return 0.1 * guess - score
        lesson = plus(2 * (spike(calm @ p["w"].T + p["bias"] - 1) @ p["out"] + p["start"] + 1.5)).mean() if gentle else 0.0
        return jax.vmap(one)(batch).mean() + 0.2 * lesson

    @jax.jit
    def update(p, m, v, t, batch, lr, sharp, calm):
        g = jax.grad(loss)(p, batch, sharp, calm)
        size = jnp.sqrt(sum((x ** 2).sum() for x in g.values()))
        g = {k: x * jnp.minimum(1, 1 / (size + 1e-9)) for k, x in g.items()}
        m = {k: 0.9 * m[k] + 0.1 * g[k] for k in g}
        v = {k: 0.99 * v[k] + 0.01 * g[k] ** 2 for k in g}
        return {k: p[k] - lr * m[k] / (1 - 0.9 ** t) / (jnp.sqrt(v[k] / (1 - 0.99 ** t)) + 1e-8) for k in p}, m, v

    m = v = {k: jnp.zeros_like(x) for k, x in p.items()}
    for t in range(1, STEPS + 1):
        pick = rng.choice(len(LEARN), BATCH, replace=False)
        batch = {k: x[pick] for k, x in months.items()}
        batch["x"][:QUIET, :, 8:10] = 0
        p, m, v = update(p, m, v, t, batch, rate / 2 * (1 + math.cos(math.pi * t / STEPS)) + 1e-4, 1 + t / STEPS, first_payments(rng, 128) if gentle else 0)
    flat = lambda x: np.round(np.asarray(x, float), 3).tolist()
    return {"w": flat(p["w"]), "bias": flat(p["bias"]), "tau": flat(np.exp(np.clip(p["tau"], 0, 6.5))), "ear": flat(np.exp(np.clip(p["ear"], 0, 6))),
            "carry": flat(np.log1p(np.exp(p["carry"]))), "out": flat(p["out"]), "start": flat(p["start"])}


def rate_on(kind, net, months):
    murmur.MURMUR = net
    return [evaluate(KINDS[kind], (s,)).score for s in months]


_months = None


def attempt(job):
    """Train one network, then set how loud it must get before a block, on the months kept for choosing."""
    global _months
    sight, kind, seed, rate, final = job  # sight is "full", "bare" or, for the game, "gentle"
    if _months is None:
        got = [record(s) for s in LEARN]
        _months = {k: np.stack([m[k] for m in got]) for k in got[0]}
    months = _months
    if sight == "bare":
        months = {**_months, "x": _months["x"].copy()}
        months["x"][:, :, PAST] = 0
    net = train(kind, seed, rate, months, sight == "gentle")
    if sight == "bare":
        net["w"] = [[0 if i in PAST else w for i, w in enumerate(row)] for row in net["w"]]
    levels = [{**net, "start": round(net["start"] + d, 3)} for d in (-1.5, -0.8, -0.4, 0, 0.4, 0.8, 1.5)]
    best = max(((mean(rate_on(kind, n, CHOOSE)), i) for i, n in enumerate(levels)))
    net = levels[best[1]]
    print(f"{sight} {kind:10} start {seed:2} rate {rate}: {best[0]:.1f}", flush=True)
    return kind, seed, rate, best[0], net, rate_on(kind, net, UNSEEN) if final else None


def firing(net):
    """How often the neurons fire, and how much of that happens in transfers that were let through."""
    murmur.MURMUR = net
    n = let = spikes = quiet = 0
    for seed in UNSEEN[:10]:
        d = murmur.Murmur()
        ask, told = d.score, []
        def score(tx):
            before = d.spikes
            s = ask(tx)
            told.append((d.spikes - before, s < 0.5))
            return s
        d.score = score
        run(d, seed)
        n += len(told)
        let += sum(ok for _, ok in told)
        spikes += sum(k for k, _ in told)
        quiet += sum(k for k, ok in told if ok)
    print(f"{spikes / n:.1f} spikes per transfer, {100 * quiet / spikes:.0f}% of them in transfers that were let through")


def compare(pool, sight):
    """Train all three kinds on the same view of the bank and print how they do on the unseen months."""
    tuned = list(pool.map(attempt, [(sight, k, s, r, False) for r in RATES for s in TRIES for k in KINDS]))
    rate = {k: max(RATES, key=lambda r: mean(t[3] for t in tuned if t[0] == k and t[2] == r)) for k in KINDS}
    print(sight, "learning rates", rate, flush=True)
    done = list(pool.map(attempt, [(sight, k, s, rate[k], True) for s in STARTS for k in KINDS]))
    for kind in KINDS:
        runs = sorted(mean(d[5]) for d in done if d[0] == kind)
        print(f"{sight} {kind:10} mean {mean(runs):.1f}   runs", " ".join(f"{r:.1f}" for r in runs))
    # The same forty months for everyone, so compare month by month.
    by = {k: [mean(d[5][i] for d in done if d[0] == k) for i in range(len(UNSEEN))] for k in KINDS}
    for a, b in (("spikes", "no spikes"), ("no spikes", "no memory"), ("spikes", "no memory")):
        gap, runs = [x - y for x, y in zip(by[a], by[b])], [[mean(d[5]) for d in done if d[0] == k] for k in (a, b)]
        print(f"{sight} {a} minus {b}: {mean(gap):+.1f}, give or take {2 * math.sqrt(sum(stdev(r) ** 2 / len(r) for r in runs)):.1f} between runs; ahead in {sum(g > 0 for g in gap)} of {len(gap)} months", flush=True)
    return rate


if __name__ == "__main__":
    with ProcessPoolExecutor(os.cpu_count(), mp_context=get_context("spawn")) as pool:
        rate = 0.2  # what the search below picked for spikes
        if sys.argv[1:] != ["murmur"]:
            rate = compare(pool, "full")["spikes"]
            compare(pool, "bare")
        best = max(pool.map(attempt, [("gentle", "spikes", s, rate, True) for s in GAME]), key=lambda d: d[3])
    print(f"for the game: start {best[1]}, {mean(best[5]):.1f} on the unseen months")
    best = best[4]
    firing(best)
    head = "Written by tools/neurons.py. Do not edit by hand."
    (ROOT / "coldtrail/neurons.py").write_text(f'"""{head}"""\n\nMURMUR = {json.dumps(best)}\n')
