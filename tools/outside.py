"""Test the claims in RESEARCH.md on payments that somebody else made up.

The Fraud Detection Handbook (Le Borgne, Siblini, Lebichot and Bontempi, 2022) publishes 1.75 million
simulated card payments by 5,000 customers at 10,000 shops, with three kinds of fraud: very large payments,
hacked shops, and stolen cards that suddenly spend five times as much. Nobody made them for Cold Trail.

Two questions:

  as they are   the leaderboard's detectors, untouched, with signals worked out from these payments
  retrained     boosted trees, and the three networks from tools/neurons.py, each taught on the spring
                payments and tested on August 8 to September 30. First they see everything that can be
                worked out about the past, then only the payment itself.

Fraud becomes known seven days later, as in the Handbook. The measure is average precision: of the payments
a detector finds most suspicious, how many are fraud, averaged over how far down its list you go.

Run: git clone https://github.com/Fraud-Detection-Handbook/simulated-data-raw
     pip install numpy scikit-learn jax && python tools/outside.py simulated-data-raw/data
"""

import io
import math
import os
import pickle
import sys
from collections import defaultdict, deque
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("XLA_FLAGS", "--xla_cpu_multi_thread_eigen=false intra_op_parallelism_threads=1")

import numpy as np  # noqa: E402

from coldtrail.detector import load  # noqa: E402

DELAY = 7 * 24  # hours until a fraud is known
LEARN, CHOOSE, TEST = (7, 105), (105, 122), (129, 183)  # days, counted from April 1
BOOK = (129, 136)  # the Handbook's own test week, August 8 to 14
RATES, TRIES, STARTS, STEPS, BATCH, NEURONS = (0.02, 0.05, 0.1, 0.2), (1, 2), range(11, 17), 1500, 256, 24
KINDS = ("spikes", "no spikes", "no memory")
NAMES = ("size", "stranger", "night", "today", "week", "spent", "shop", "card", "amount", "hour", "noon")
ITSELF = [8, 9, 10]  # what the payment says by itself: the amount and the time of day


class Part:
    """Stands in for every pandas class in the files, and only keeps what it is given."""

    def __init__(self, *args, **kwargs):
        self.args = args

    def __setstate__(self, state):
        self.state = state


class Reader(pickle.Unpickler):
    """The data comes as pickle files, which can run code when they are opened. This opens arrays and nothing else."""

    def find_class(self, module, name):
        if module.startswith("pandas."):
            return (lambda cls, d: (cls, d)) if name == "_new_Index" else Part
        if (module, name) in {("numpy", "ndarray"), ("numpy", "dtype"), ("builtins", "slice")}:
            return {"ndarray": np.ndarray, "dtype": np.dtype, "slice": slice}[name]
        if module.startswith("numpy.") and name == "_reconstruct":
            return np.ndarray(0).__reduce__()[0]
        raise pickle.UnpicklingError(f"refusing to load {module}.{name}")


def day(path):
    """One day's payments: seconds, customer, shop, amount and which kind of fraud (0 for none)."""
    frame = Reader(io.BytesIO(path.read_bytes())).load()
    axes = frame.state["_data"].state[3]["0.14.1"]
    names = list(axes["axes"][0][1]["data"])
    table = {}
    for block in axes["blocks"]:
        where = block["mgr_locs"]
        rows = range(len(names))[where] if isinstance(where, slice) else where
        for row, i in zip(block["values"], rows):
            table[names[i]] = row
    pick = ("TX_TIME_SECONDS", "CUSTOMER_ID", "TERMINAL_ID", "TX_AMOUNT", "TX_FRAUD_SCENARIO")
    return np.stack([np.asarray(table[k], float) for k in pick])


def payments(folder):
    files = sorted(Path(folder).glob("*.pkl"))
    if len(files) != 183:
        sys.exit(f"expected 183 days of payments in {folder}, found {len(files)}")
    t = np.concatenate([day(f) for f in files], 1)
    return t[:, np.argsort(t[0], kind="stable")]


def precision(fraud, score):
    """Average precision, with ties shared fairly."""
    order = np.argsort(-score, kind="stable")
    fraud, score = fraud[order], score[order]
    last = np.r_[np.flatnonzero(np.diff(score)), len(score) - 1]
    found = np.cumsum(fraud)[last]
    return float((np.diff(np.r_[0, found]) * found / (last + 1)).sum() / fraud.sum())


def within(t, days):
    return (t[0] >= days[0] * 86400) & (t[0] < days[1] * 86400)


def look(t):
    """What the trees and networks are shown. Everything but the last three counts or remembers earlier payments."""
    x = np.zeros((t.shape[1], len(NAMES)), "f4")
    paid, shops = defaultdict(deque), defaultdict(set)  # customer -> [(hour, amount)] of a month, and where they have been
    news, shop_fraud, card_fraud = deque(), defaultdict(deque), defaultdict(deque)
    for i, (s, c, p, a, f) in enumerate(t.T.tolist()):
        now, mine = s / 3600, paid[c]
        while news and news[0][0] <= now:
            _, nc, np_, bad = news.popleft()
            shop_fraud[np_].append((now, bad))
            card_fraud[nc].append((now, bad))
        while mine and now - mine[0][0] > 720:
            mine.popleft()
        bad = []
        for q in (shop_fraud[p], card_fraud[c]):
            while q and now - q[0][0] > 336:
                q.popleft()
            bad.append(sum(b for _, b in q) / (len(q) + 1))
        usual = sum(m for _, m in mine) / len(mine) + 0.01 if mine else a + 0.01
        x[i] = (math.log(a / usual + 0.05), p not in shops[c], now % 24 < 6, sum(now - h < 24 for h, _ in mine) / 4,
                sum(now - h < 168 for h, _ in mine) / 20, sum(m for h, m in mine if now - h < 24) / (4 * usual + 1), *bad,
                math.log1p(a) / 3, now % 24 / 24, abs(now % 24 - 12) / 12)
        mine.append((now, a))
        shops[c].add(p)
        news.append((now + DELAY, c, p, f > 0))
    return x


def as_they_are(job):
    """One leaderboard detector, untouched, on these payments. Balances and ages aren't in the data, so those signals stay calm."""
    key, t = job
    d, usual, seen, outs, news = load(key)(), {}, defaultdict(lambda: defaultdict(int)), defaultdict(deque), deque()
    said = np.zeros(t.shape[1])
    for i, (s, c, p, a, f) in enumerate(t.T.tolist()):
        hour, sender, payee = s / 3600, f"c{c:.0f}", f"s{p:.0f}"
        while news and news[0][0] <= hour:
            d.learn(*news.popleft()[1:])
        total, n = usual.get(sender, (0.0, 0))
        a = max(a, 0.01)
        norm, out = total / n if n else a, outs[sender]
        while out and hour - out[0] > 6:
            out.popleft()
        tx = {"hour": hour, "sender": sender, "payee": payee, "amount": a, "balance": 40 * norm, "usual": norm, "age_days": 1000.0, "signals": {
            "size": min(1.0, math.log2(max(a / norm, 1)) / 4), "drain": min(1.0, a / (40 * norm)), "rush": min(1.0, len(out) / 4), "relay": 0.0,
            "stranger": 1 / (1 + seen[sender][payee]), "newborn": 0.0, "night": float(hour % 24 < 6)}}
        said[i] = d.score(tx)
        usual[sender], seen[sender][payee] = (total + a, n + 1), seen[sender][payee] + 1
        out.append(hour)
        news.append((hour + DELAY, tx, bool(f)))
    return key, said


def sequences(t, x):
    """Every customer's payments as one row, so that a network can walk through all customers at once."""
    order = np.lexsort((t[0], t[1]))
    _, first, count = np.unique(t[1][order], return_index=True, return_counts=True)
    where = np.full((len(first), count.max()), -1)
    for k, (a, n) in enumerate(zip(first, count)):
        where[k, :n] = order[a:a + n]
    hours = np.where(where >= 0, t[0][where] / 3600, 0)
    rest = np.diff(hours, axis=1, prepend=hours[:, :1])
    return where, np.where(where >= 0, np.maximum(rest, 0), 0).astype("f4"), (t[4][where] > 0) & (where >= 0), x[where] * (where >= 0)[..., None]


_data = None


def attempt(job):
    """Train one network on the spring payments. It learns from the customers' whole stories, but is only marked inside the days it is told to."""
    import jax
    import jax.numpy as jnp

    global _data
    folder, sight, kind, seed, rate = job
    if _data is None:
        t, x = np.load(folder / "t.npy"), np.load(folder / "x.npy")
        _data = t, *sequences(t, x)
    t, where, rest, fraud, x = _data
    if sight == "bare":
        keep = np.zeros(len(NAMES), "f4")
        keep[ITSELF] = 1
        x = x * keep
    days = t[0][where] / 86400
    inside = lambda d: (where >= 0) & (days >= d[0]) & (days < d[1])

    @jax.custom_vjp
    def spike(v):
        return (v >= 0).astype(v.dtype)

    spike.defvjp(lambda v: (spike(v), v), lambda v, g: (g / (1 + 4 * jnp.abs(v)) ** 2,))
    rng = np.random.default_rng(seed)
    arr = lambda v: jnp.asarray(v, "float32")
    p = {"w": arr(rng.normal(0, 0.5, (NEURONS, len(NAMES)))), "bias": arr(rng.normal(0.2, 0.3, NEURONS)), "tau": arr(rng.uniform(0, math.log(400), NEURONS)),
         "ear": arr(math.log(3)), "out": arr(rng.normal(0, 0.6, NEURONS)), "start": arr(-4)}

    def listen(p, x, rest):
        tau, ear = jnp.exp(jnp.clip(p["tau"], 0, 7)), jnp.exp(jnp.clip(p["ear"], -2, 7))

        def payment(state, e):
            charge, heard = state
            drive, gap = e
            v = drive if kind == "no memory" else charge * jnp.exp(-gap[:, None] / tau) + drive
            h = 0.0 if kind == "no memory" else heard * jnp.exp(-gap / ear)
            z = spike(v - 1) if kind == "spikes" else jax.nn.sigmoid(4 * (v - 1))
            h = h + z @ p["out"]
            return (v - z if kind == "spikes" else v, h), h

        n = x.shape[0]
        drive = (x @ p["w"].T + p["bias"]).swapaxes(0, 1)
        return jax.lax.scan(payment, (jnp.zeros((n, NEURONS)), jnp.zeros(n)), (drive, rest.T))[1].T + p["start"]

    def loss(p, x, rest, y, m):
        v = listen(p, x, rest)
        return (m * (jax.nn.softplus(v) - y * v)).sum() / m.sum() * 20

    @jax.jit
    def update(p, m, v, k, lr, *batch):
        g = jax.grad(loss)(p, *batch)
        size = jnp.sqrt(sum((a ** 2).sum() for a in g.values()))
        g = {n: jnp.nan_to_num(a) * jnp.minimum(1, 1 / (size + 1e-9)) for n, a in g.items()}
        m = {n: 0.9 * m[n] + 0.1 * g[n] for n in g}
        v = {n: 0.99 * v[n] + 0.01 * g[n] ** 2 for n in g}
        return {n: p[n] - lr * m[n] / (1 - 0.9 ** k) / (jnp.sqrt(v[n] / (1 - 0.99 ** k)) + 1e-8) for n in p}, m, v

    marked, length = inside(LEARN), int((inside((0, LEARN[1]))).sum(1).max())
    m = v = {n: jnp.zeros_like(a) for n, a in p.items()}
    for k in range(1, STEPS + 1):
        who = rng.choice(len(where), BATCH, replace=False)
        p, m, v = update(p, m, v, k, rate / 2 * (1 + math.cos(math.pi * k / STEPS)) + 1e-4, x[who, :length], rest[who, :length],
                         fraud[who, :length].astype("f4"), marked[who, :length].astype("f4"))
    run = jax.jit(listen)
    said = np.concatenate([np.asarray(run(p, x[i:i + 500], rest[i:i + 500])) for i in range(0, len(where), 500)])
    marks = {n: precision(fraud[inside(d)].astype(float), said[inside(d)]) for n, d in (("choose", CHOOSE), ("test", TEST), ("book", BOOK))}
    print(f"{sight} {kind:10} start {seed:2} rate {rate}: " + "  ".join(f"{n} {a:.3f}" for n, a in marks.items()), flush=True)
    return kind, seed, rate, marks


def trees(job):
    """Trees grown with Thicket's recipe, on every fraud of the spring and a tenth of the honest payments, which then count ten times."""
    from sklearn.ensemble import GradientBoostingClassifier

    folder, columns, depth, rate = job
    t, x = np.load(folder / "t.npy"), np.load(folder / "x.npy")[:, columns]
    y = t[4] > 0
    learn = np.flatnonzero(within(t, LEARN) & (y | (np.random.default_rng(0).random(len(y)) < 0.1)))
    model = GradientBoostingClassifier(n_estimators=150, max_depth=depth, learning_rate=rate, subsample=0.4, min_samples_leaf=30, random_state=0)
    model.fit(x[learn], y[learn], sample_weight=np.where(y[learn], 1, 10))
    marks = {}
    for name, days in (("choose", CHOOSE), ("test", TEST), ("book", BOOK)):
        at = within(t, days)
        marks[name] = precision(y[at].astype(float), model.decision_function(x[at]))
    return marks


if __name__ == "__main__":
    import tempfile

    t = payments(sys.argv[1])
    y, test, book = (t[4] > 0).astype(float), within(t, TEST), within(t, BOOK)
    print(f"{t.shape[1]:,} payments, {100 * y.mean():.2f}% of them fraud; kinds", [int((t[4] == k).sum()) for k in (1, 2, 3)], flush=True)
    recent = t[:, within(t, (90, 183))]
    with ProcessPoolExecutor(os.cpu_count(), mp_context=get_context("spawn")) as pool, tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        for key, said in pool.map(as_they_are, [(k, recent) for k in ("thicket", "murmur", "flock", "spike", "scorecard", "apprentice", "rulebook")]):
            bad = recent[4] > 0
            whole, week = (precision(bad[within(recent, d)].astype(float), said[within(recent, d)]) for d in (TEST, BOOK))
            print(f"as it is, {key:10} test {whole:.3f}  book's week {week:.3f}  blocks {100 * (said[within(recent, TEST)] >= 0.5).mean():.2f}%", flush=True)
        x = look(t)
        np.save(folder / "t.npy", t)
        np.save(folder / "x.npy", x)
        for sight, columns in (("full", list(range(len(NAMES)))), ("bare", ITSELF)):
            grown = max(pool.map(trees, [(folder, columns, depth, rate) for depth, rate in ((3, 0.12), (4, 0.06), (4, 0.12), (5, 0.06))]), key=lambda m: m["choose"])
            print(sight, "trees     ", "  ".join(f"{n} {a:.3f}" for n, a in grown.items()), flush=True)
            if sight == "bare":  # is there anything in the past worth remembering?
                more = trees((folder, [0, *ITSELF], 4, 0.12))
                print(sight, "trees that also know the customer's usual amount", "  ".join(f"{n} {a:.3f}" for n, a in more.items()), flush=True)
            tuned = list(pool.map(attempt, [(folder, sight, k, s, r) for r in RATES for s in TRIES for k in KINDS]))
            rate = {k: max(RATES, key=lambda r: mean(d[3]["choose"] for d in tuned if d[0] == k and d[2] == r)) for k in KINDS}
            print(sight, "learning rates", rate, flush=True)
            done = list(pool.map(attempt, [(folder, sight, k, s, rate[k]) for s in STARTS for k in KINDS]))
            for kind in KINDS:
                runs = sorted(d[3]["test"] for d in done if d[0] == kind)
                print(f"{sight} {kind:10} mean {mean(runs):.3f}  runs", " ".join(f"{r:.3f}" for r in runs), f" book's week {mean(d[3]['book'] for d in done if d[0] == kind):.3f}", flush=True)
