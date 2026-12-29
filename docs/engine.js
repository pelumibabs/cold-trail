// The game rules and built-in detectors for the browser.
// Mirrors coldtrail/ledger.py, game.py and detectors/. tests/test_parity.py keeps them in step.
(function (root) {

  if (typeof require !== "undefined" && !root.COLD_TRAIL_WEIGHTS) { require("./weights.js"); require("./trees.js"); }
  const weights = () => root.COLD_TRAIL_WEIGHTS;

  const LOOT = 50000, START_HOUR = 9, HOURS = 48, BLOCK_AT = 0.5, WINDOW = 6, MATURE = 180;
  const DAY = 24, WAITS = [1, 3, 6, 12], NAMES = ["Magpie", "Heron", "Wren", "Kite"], EXIT = "Exit", VAULT = "Loot";
  const clamp = (x) => Math.min(1, Math.max(0, x));

  function rng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const dot = (w, s) => Object.keys(w).reduce((sum, k) => sum + w[k] * s[k], 0);

  class Rulebook {
    score({ signals: s }) {
      if (s.size >= 0.75) return 0.9;
      if (s.rush >= 0.75) return 0.8;
      if (s.drain > 0.9 && s.stranger === 1) return 0.8;
      if (s.size >= 0.4 && s.newborn > 0.5) return 0.7;
      return 0.4 * Math.max(s.size, s.rush, s.drain);
    }
  }

  class Scorecard {
    score({ signals }) {
      const m = weights().scorecard;
      return 1 / (1 + Math.exp(-(m.bias + dot(m.w, signals))));
    }
  }

  class Spike {
    constructor() { this.charge = {}; }
    level(account, hour) {
      const [v, then] = this.charge[account] || [0, hour];
      return v * Math.exp(-(hour - then) / weights().spike.tau);
    }
    // Suspicion after some hours of leaking, for the strip under the field.
    curve(v, hours) { return v * Math.exp(-hours / weights().spike.tau) / 2; }
    score({ hour, sender, payee, signals }) {
      const m = weights().spike;
      const v = this.level(sender, hour) + Math.max(m.bias + dot(m.w, signals), 0);
      if (v >= 1) this.charge[sender] = [0, hour];
      else {
        this.charge[sender] = [v, hour];
        this.charge[payee] = [this.level(payee, hour) + m.carry * v, hour];
      }
      return Math.min(v / 2, 1);
    }
  }

  class Flock {
    constructor() { this.charge = {}; this.crowd = {}; } // nobody files fraud reports in the game, so there is no learn()
    level(account, hour) {
      const [v, then] = this.charge[account] || [0, hour];
      return v * Math.exp(-(hour - then) / weights().flock.tau);
    }
    curve(v, hours) { return v * Math.exp(-hours / weights().flock.tau) / 2; }
    score({ hour, sender, payee, signals }) {
      const m = weights().flock, crowd = this.crowd[payee] || (this.crowd[payee] = new Set());
      const others = crowd.size - (crowd.has(sender) ? 1 : 0);
      const v = this.level(sender, hour) + Math.max(m.bias + dot(m.w, signals) + m.lonely * signals.stranger / (1 + others), 0);
      if (v >= 1) {
        this.charge[sender] = [0, hour];
        this.charge[payee] = [this.level(payee, hour) + m.jolt, hour];
      } else {
        this.charge[sender] = [v, hour];
        this.charge[payee] = [this.level(payee, hour) + m.carry * v, hour];
        crowd.add(sender);
      }
      return Math.min(v / 2, 1);
    }
  }

  const NEVER = 999;
  // Walk one tree to its leaf. A branch is [which number, limit, branch if at or below, branch if above].
  const follow = (tree, x) => {
    while (typeof tree === "object") tree = x[tree[0]] <= tree[1] ? tree[2] : tree[3];
    return tree;
  };
  class Thicket {
    constructor() { this.sent = {}; this.crowd = {}; this.reported = {}; }
    look({ hour, sender, payee, amount, usual, age_days, signals: s }) {
      const week = (this.sent[sender] || []).filter(([h]) => hour - h < 168), sum = (rows) => rows.reduce((t, x) => t + x[2], 0);
      const since = (id) => id in this.reported ? Math.min(200, hour - this.reported[id]) : NEVER;
      const crowd = this.crowd[payee] || new Set(), to = week.filter((x) => x[1] === payee), day = week.filter(([h]) => hour - h < 24);
      return [s.size, s.drain, s.rush, s.relay, s.stranger, s.newborn, s.night, Math.min(crowd.size - (crowd.has(sender) ? 1 : 0), 10), since(payee), since(sender),
        day.length, sum(day), sum(week.filter(([h]) => hour - h < 72)), week.length, to.length, sum(to), amount / usual, age_days];
    }
    score(tx) {
      const x = this.look(tx), { start, trees } = root.COLD_TRAIL_TREES;
      const vote = trees.reduce((sum, tree) => sum + follow(tree, x), start);
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, vote))));
      if (p < BLOCK_AT) {
        this.sent[tx.sender] ||= [];
        this.sent[tx.sender].push([tx.hour, tx.payee, tx.amount / tx.usual]);
        this.crowd[tx.payee] ||= new Set();
        this.crowd[tx.payee].add(tx.sender);
      }
      return p;
    }
  }

  const clock = (h) => {
    h %= DAY;
    if (h === 0) return "midnight";
    return h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`;
  };

  class Game {
    constructor(seed, detector) {
      this.seed = seed;
      this.detector = detector;
      this.hour = START_HOUR;
      this.cashed = 0;
      this.locked = new Set();
      this.trail = [];
      this.moves = [];
      this.accounts = {};
      const r = rng(seed);
      this.add(VAULT, 900, 1500, LOOT);
      for (const name of NAMES) {
        const age = 15 + Math.floor(r() * 1200);
        const usual = 400 + 50 * Math.floor(r() * 45);
        this.add(name, age, usual, 0, 2000 + 500 * Math.floor(r() * 25));
      }
      this.accounts[VAULT].usual = 600 + 100 * Math.floor(r() * 25);
      this.shuts = Math.floor(r() * DAY);
      this.shutFor = 6 + Math.floor(r() * 7);
    }
    // limit is the most a bird can hold.
    add(id, age, usual, balance, limit = LOOT) {
      this.accounts[id] = { id, age, usual, balance, limit, payees: {}, outs: [], ins: [] };
    }
    room(id) { const a = this.accounts[id]; return a ? a.limit - a.balance : Number.POSITIVE_INFINITY; }
    // The gate shuts at the same time every day, for the same number of hours.
    gateOpen(hour = this.hour) { return (hour - this.shuts + DAY) % DAY >= this.shutFor; }
    get endHour() { return START_HOUR + HOURS; }
    get over() {
      const movable = Object.values(this.accounts).some((a) => a.balance > 0 && !this.locked.has(a.id));
      return this.hour >= this.endHour || !movable;
    }
    describe(sender, payee, amount) {
      const a = this.accounts[sender], now = this.hour;
      const outs = a.outs.filter((h) => now - h <= WINDOW).length;
      const got = a.ins.reduce((s, [h, m]) => s + (now - h <= WINDOW ? m : 0), 0);
      return {
        hour: now, sender, payee, amount, balance: a.balance, usual: a.usual, age_days: a.age,
        signals: {
          size: clamp(Math.log2(Math.max(amount / a.usual, 1)) / 4),
          drain: clamp(amount / a.balance),
          rush: clamp(outs / 4),
          relay: clamp(got / amount),
          stranger: 1 / (1 + (a.payees[payee] || 0)),
          newborn: clamp(1 - a.age / MATURE),
          night: now % 24 < 6 ? 1 : 0,
        },
      };
    }
    // Why a transfer can't be made, in words, or "" if it can.
    problem(sender, payee, amount) {
      if (this.over) return "The game is over.";
      // Moves can come from a stranger's posted game, so a name must be text and one of ours. ["Loot"] once passed for "Loot".
      const known = (id) => typeof id === "string" && Object.hasOwn(this.accounts, id);
      if (!known(sender) || (payee !== EXIT && !known(payee))) return "No such account.";
      if (sender === payee) return "Pick two different accounts.";
      if (sender === VAULT && payee === EXIT) return "The exit is watched. Go through another account first.";
      if (this.locked.has(sender) || this.locked.has(payee)) return "That account is frozen.";
      if (!Number.isInteger(amount) || amount <= 0 || amount > this.accounts[sender].balance)
        return "Send a whole amount, up to the balance.";
      if (payee === EXIT && !this.gateOpen()) return `The gate is shut until ${clock(this.shuts + this.shutFor)}.`;
      if (amount > this.room(payee)) return this.room(payee) ? `${payee} only has room for ${this.room(payee).toLocaleString("en-US")} more.` : `${payee} can't carry any more.`;
      return "";
    }
    wait(hours) {
      if (this.over) throw new Error("The game is over.");
      if (!WAITS.includes(hours)) throw new Error("You can only wait 1, 3, 6 or 12 hours.");
      this.hour = Math.min(this.hour + hours, this.endHour);
      this.moves.push(["wait", hours]);
    }
    send(sender, payee, amount) {
      const why = this.problem(sender, payee, amount);
      if (why) throw new Error(why);
      const tx = this.describe(sender, payee, amount);
      const score = this.detector.score(tx);
      if (typeof score !== "number" || !(score >= 0 && score <= 1))
        throw new Error("This detector returned something that isn't a number from 0 to 1.");
      const blocked = score >= BLOCK_AT;
      if (blocked) this.locked.add(sender);
      else {
        const a = this.accounts[sender], b = this.accounts[payee];
        a.balance -= amount;
        a.outs.push(this.hour);
        a.payees[payee] = (a.payees[payee] || 0) + 1;
        if (b) { b.balance += amount; b.ins.push([this.hour, amount]); }
        else this.cashed += amount;
      }
      const step = { ...tx, score, blocked };
      this.trail.push(step);
      this.moves.push(["send", sender, payee, amount]);
      this.hour += 1;
      return step;
    }
  }

  // Plays recorded moves again. Throws if any of them breaks the rules.
  function replay(seed, detector, moves) {
    const g = new Game(seed, detector);
    for (const m of moves) {
      if (!Array.isArray(m) || m[0] !== "wait" && m[0] !== "send" || m.length !== (m[0] === "wait" ? 2 : 4)) throw new Error("Unknown move.");
      g[m[0]](...m.slice(1));
    }
    return g;
  }

  // A thief that sees only what a player sees: the score after each transfer. It sends less and
  // waits longer when the owl looks up, and gets bolder when it doesn't.
  function thief(seed, detector, start, low, high, rest) {
    const g = new Game(seed, detector), part = { in: start, out: start * 2.2 };
    let turn = 0;
    while (!g.over) {
      const birds = NAMES.filter((n) => !g.locked.has(n)), left = g.endHour - g.hour, holds = (n) => g.accounts[n].balance;
      const full = birds.filter((n) => holds(n) > 0).sort((a, b) => holds(b) - holds(a)), free = birds.filter((n) => g.room(n) >= 200);
      const stash = !g.locked.has(VAULT) && holds(VAULT) > 0 && free.length && left > 5;
      const carry = g.gateOpen() && full.length && (!stash || holds(full[0]) > g.accounts[full[0]].limit * 0.4 || left <= 5), kind = carry ? "out" : "in";
      if (!carry && !stash && !full.length) break;
      if (!carry && !stash) { g.wait(1); continue; }
      const from = carry ? full[0] : VAULT, to = carry ? EXIT : free[turn++ % free.length], all = Math.min(holds(from), g.room(to));
      const { score } = g.send(from, to, Math.max(1, Math.min(all, Math.ceil(carry ? all * part.out : LOOT * part.in))));
      part[kind] = Math.min(1, part[kind] * (score > high ? 0.75 : score < low ? 1.25 : 1));
      if (rest && !g.over && g.endHour - g.hour > 6 && score > low) g.wait(score > high ? rest : 1);
    }
    return g;
  }

  // A creature of habit: it sends the same sum every time, sleeps at night, and rests after a warm transfer.
  // Simple habits like this used to beat par on half the fields, so now they are part of it.
  function habit(seed, detector, sum, out, rest) {
    const g = new Game(seed, detector), holds = (n) => g.accounts[n].balance;
    let turn = 0;
    while (!g.over) {
      const left = g.endHour - g.hour, birds = NAMES.filter((n) => !g.locked.has(n));
      const full = birds.filter((n) => holds(n) > 0).sort((a, b) => holds(b) - holds(a)), free = birds.filter((n) => g.room(n) >= 300);
      const stash = !g.locked.has(VAULT) && holds(VAULT) > 0 && free.length && left > 4;
      if (g.hour % DAY < 6 && left > 12) { g.wait(1); continue; }
      const carry = g.gateOpen() && full.length && (!stash || left < 8 || holds(full[0]) >= g.accounts[full[0]].limit * 0.2);
      if (!carry && !stash) { g.wait(1); continue; }
      const from = carry ? full[turn++ % Math.min(full.length, 2)] : VAULT, to = carry ? EXIT : free[turn++ % free.length];
      const { score } = g.send(from, to, Math.min(holds(from), g.room(to), carry ? out : sum));
      if (!g.over && score > 0.2) g.wait(rest);
    }
    return g;
  }

  // The games of 84 scripted thieves on one field: 48 who feel their way, from timid to reckless, and 36 creatures of habit.
  function thieves(seed, make) {
    const all = [];
    for (const start of [0.05, 0.1, 0.18, 0.3]) for (const [low, high] of [[0.15, 0.3], [0.3, 0.42], [0.4, 0.47]]) for (const rest of [0, 1, 3, 6]) all.push(thief(seed, make(), start, low, high, rest));
    for (const sum of [5000, 7500, 11000]) for (const out of [2300, 3000, 6000, 9000]) for (const rest of [1, 3, 6]) all.push(habit(seed, make(), sum, out, rest));
    return all;
  }
  const hauls = (seed, make) => thieves(seed, make).map((g) => g.cashed);
  // Par is the best of them.
  const par = (seed, make) => Math.round(Math.max(...hauls(seed, make)) / 100) * 100;

  // Three feathers to aim for on every field. The third is par, so a thief who sees only what a player sees has done it.
  const marks = (p) => [0.2, 0.6, 1].map((x) => Math.round(p * x / 100) * 100);

  // The page's coaching: what to send next, and how long to rest. Offers shrink when the owl looks up and grow when it doesn't.
  // The first one is a sum that no built-in owl freezes. tests/test_game.py checks that beginners who follow this win a feather.
  function offer(game, from) {
    const holds = game.accounts[from].balance, stash = from === VAULT;
    let bold = 1;
    for (const t of game.trail) if ((t.sender === VAULT) === stash) bold = Math.min(3, Math.max(0.25, bold * (t.score > 0.3 ? 0.75 : t.score < 0.15 ? 1.25 : 1)));
    if (stash) return Math.min(holds, Math.round(4000 * bold));
    return holds > 500 ? Math.ceil(holds * Math.min(1, bold / 2)) : holds;
  }
  const rest = (score) => score > 0.4 ? 6 : score > 0.3 ? 3 : 0;

  const api = { Game, replay, follow, marks, offer, rest, Rulebook, Scorecard, Spike, Flock, Thicket, thieves, hauls, par, rng, LOOT, HOURS, START_HOUR, BLOCK_AT, WAITS, NAMES, EXIT, VAULT };
  root.ColdTrail = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
