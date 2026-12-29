// The game rules and built-in detectors for the browser.
// Mirrors coldtrail/ledger.py, game.py and detectors/. tests/test_parity.py keeps them in step.
(function (root) {

  if (typeof require !== "undefined" && !root.COLD_TRAIL_WEIGHTS) require("./weights.js");
  const weights = () => root.COLD_TRAIL_WEIGHTS;

  const LOOT = 50000, START_HOUR = 9, HOURS = 48, BLOCK_AT = 0.5, WINDOW = 6, MATURE = 180;
  const WAITS = [1, 3, 6, 12], NAMES = ["Magpie", "Heron", "Wren", "Kite"], EXIT = "Exit", VAULT = "Loot";
  const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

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
        this.add(name, age, usual, 0);
      }
    }
    add(id, age, usual, balance) {
      this.accounts[id] = { id, age, usual, balance, payees: {}, outs: [], ins: [] };
    }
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
      if (!this.accounts[sender] || (payee !== EXIT && !this.accounts[payee])) return "No such account.";
      if (sender === payee) return "Pick two different accounts.";
      if (sender === VAULT && payee === EXIT) return "The exit is watched. Go through another account first.";
      if (this.locked.has(sender) || this.locked.has(payee)) return "That account is frozen.";
      if (!Number.isInteger(amount) || amount <= 0 || amount > this.accounts[sender].balance)
        return "Send a whole amount, up to the balance.";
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

  // A thief that sees only what a player sees: the score after each transfer. It sends less and
  // waits longer when the owl looks up, and gets bolder when it doesn't.
  function thief(seed, detector, start, low, high, rest) {
    const g = new Game(seed, detector), part = { in: start, out: start * 2.2 };
    let turn = 0;
    while (!g.over) {
      const birds = NAMES.filter((n) => !g.locked.has(n)), left = g.endHour - g.hour;
      const full = birds.filter((n) => g.accounts[n].balance > 0).sort((a, b) => g.accounts[b].balance - g.accounts[a].balance);
      const stash = !g.locked.has(VAULT) && g.accounts[VAULT].balance > 0 && birds.length && left > 5;
      if (!full.length && !stash) break;
      const carry = full.length && (!stash || g.accounts[full[0]].balance > 4000 || left <= 5), kind = carry ? "out" : "in";
      const from = carry ? full[0] : VAULT, all = g.accounts[from].balance;
      const { score } = g.send(from, carry ? EXIT : birds[turn++ % birds.length], Math.max(1, Math.min(all, Math.ceil(carry ? all * part.out : LOOT * part.in))));
      part[kind] = Math.min(1, part[kind] * (score > high ? 0.75 : score < low ? 1.25 : 1));
      if (rest && !g.over && g.endHour - g.hour > 6 && score > low) g.wait(score > high ? rest : 1);
    }
    return g.cashed;
  }

  // Par for a field: the middle result of a dozen such thieves, some timid and some reckless, who got away with something.
  function par(seed, make) {
    const got = [];
    for (const start of [0.05, 0.1, 0.18]) for (const [low, high] of [[0.15, 0.3], [0.3, 0.42]]) for (const rest of [0, 1, 3, 6]) got.push(thief(seed, make(), start, low, high, rest));
    got.sort((a, b) => a - b);
    return Math.round(got[Math.floor(got.length * PAR_AT)] / 100) * 100;
  }
  const PAR_AT = 0.75;

  const api = { Game, Rulebook, Scorecard, Spike, Flock, par, rng, LOOT, HOURS, START_HOUR, BLOCK_AT, WAITS, NAMES, EXIT, VAULT };
  root.ColdTrail = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
