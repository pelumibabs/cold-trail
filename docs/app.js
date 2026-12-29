// The game screen. Rules live in engine.js, pictures in scene.js and charts.js.
{
  const E = globalThis.ColdTrail, S = globalThis.Scene, C = globalThis.Charts, BOARD = globalThis.COLD_TRAIL_BOARD, M = globalThis.COLD_TRAIL_WEIGHTS;
  const REPO = "https://github.com/pelumibabs/cold-trail", SITE = "https://pelumibabs.github.io/cold-trail/";
  const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
  const $ = (id) => document.getElementById(id);
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const SIGNALS = {
    size: ["much more than this account usually sends", "How far the amount is above the account's usual payment. 16 times or more is 1."],
    drain: ["it emptied too much of the account at once", "The share of the balance being sent."],
    rush: ["too many transfers out within 6 hours", "Transfers out in the last 6 hours. Four or more is 1."],
    relay: ["the crumbs left soon after they arrived", "How much of the amount came in during the last 6 hours."],
    stranger: ["these two have hardly dealt with each other", "1 for a first payment to someone, then a half, a third and so on."],
    newborn: ["the account is new", "1 for a brand new account, falling to 0 at 180 days."],
    night: ["it happened in the middle of the night", "1 between midnight and 6 am."],
  };
  const LEVELS = [
    { key: "rulebook", name: "Rulebook", hint: "Easy", make: () => new E.Rulebook() },
    { key: "scorecard", name: "Scorecard", hint: "Easy", make: () => new E.Scorecard() },
    { key: "thicket", name: "Thicket", hint: "Medium", make: () => new E.Thicket() },
    { key: "spike", name: "Spike", hint: "Medium", make: () => new E.Spike() },
    { key: "flock", name: "Flock", hint: "Hard", make: () => new E.Flock() },
  ];

  // A recorded game for "Watch a heist". tests/test_game.py checks that it still plays out this way.
  const HEIST = {"seed": 63, "detector": "spike", "moves": [["send", "Loot", "Wren", 10000], ["wait", 6], ["send", "Loot", "Magpie", 5500], ["send", "Wren", "Exit", 4000], ["wait", 1], ["send", "Wren", "Exit", 2400], ["wait", 3], ["send", "Loot", "Wren", 6400], ["wait", 6], ["send", "Wren", "Exit", 6000], ["send", "Magpie", "Exit", 3300], ["send", "Loot", "Wren", 6000], ["send", "Loot", "Magpie", 3300], ["wait", 3], ["send", "Wren", "Exit", 4000], ["send", "Wren", "Exit", 3600], ["send", "Loot", "Heron", 12500]], "cashed": 23300};

  // Storage can be missing or refuse. The game works without it.
  const keep = {
    get(k) { try { return JSON.parse(localStorage.getItem("coldtrail." + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem("coldtrail." + k, JSON.stringify(v)); } catch { /* fine */ } },
  };

  // The daily heist: one field and one owl for everybody, by the player's own calendar.
  const levelOf = (key) => LEVELS.find((l) => l.key === key);
  function today() {
    const d = new Date(), n = Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 28)) / 864e5) + 1);
    return { n, seed: d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(), level: levelOf(["spike", "scorecard", "flock", "thicket", "rulebook"][(n - 1) % 5]) };
  }
  const practice = () => (today().seed * 31 + 7) >>> 0;   // not today's field, so nobody rehearses the daily by accident
  const results = () => keep.get("daily") || {};     // { last, cashed, streak, longest }
  const isToday = (seed, level) => seed === today().seed && level === today().level;
  const doneToday = () => results().last === today().n;
  const counted = () => !!sitting && results().last === sitting.n;

  /* A whole game fits in a link, so a friend can watch it and then try the same field. */
  const LETTER = { L: "Loot", M: "Magpie", H: "Heron", W: "Wren", K: "Kite", E: "Exit" };
  const letter = (id) => id[0];
  const pack = (g, key) => `${SITE}#heist=${[g.seed.toString(36), key, g.cashed.toString(36), g.moves.map(([kind, ...a]) => kind === "wait" ? "w" + a[0] : letter(a[0]) + letter(a[1]) + a[2].toString(36)).join("-")].join(".")}`;
  function unpack(hash) {
    const m = /^#heist=([0-9a-z]{1,7})\.([a-z]+)\.([0-9a-z]{1,4})\.([0-9A-Za-z-]{1,900})$/.exec(hash), level = m && levelOf(m[2]);
    if (!level) return null;
    const seed = Number.parseInt(m[1], 36), cashed = Number.parseInt(m[3], 36);
    try {
      const g = E.replay(seed, level.make(), m[4].split("-").map((step) => {
        const s = /^(?:w(1|3|6|12)|([LMHWK])([LMHWKE])([0-9a-z]{1,4}))$/.exec(step);
        return s[1] ? ["wait", Number(s[1])] : ["send", LETTER[s[2]], LETTER[s[3]], Number.parseInt(s[4], 36)];
      }));
      if (g.cashed === cashed) return { seed, level, cashed, moves: g.moves };
    } catch { /* a cut-off or altered link */ }
    return null;
  }

  let game, foe, from, to, last = null, busy = false;
  let shown;            // balances on screen. They lag behind the game while a bird is still walking.
  let run = null;       // the walk being drawn
  let watching = 0;     // the number of the recorded game being watched, or 0
  let replays = 0;
  let mode = "free";    // "daily", "friend" or "free"
  let sitting = null;   // the day whose one try this game is. A game begun before midnight still belongs to that day.
  let friend = null;    // the game in a friend's link
  let hauls = [];       // what each scripted thief gets out of this field
  let thieves = [];     // and the games they played
  let after = null;     // the finished game to go back to once the best thief has been watched
  let marks = [];       // crumbs needed for one, two and three feathers. The last one is par.

  const TITLES = { Loot: "The stash", Exit: "Way out" };
  const title = (id) => TITLES[id] || id;
  const danger = (score) => score / E.BLOCK_AT;
  const held = () => busy || !!run || !!watching || game.over;

  /* ---------- the field ---------- */

  const stage = $("field"), canvas = $("scene"), brush = canvas.getContext("2d", { alpha: false });
  const fx = { hour: E.START_HOUR, hourFrom: 0, hourTo: E.START_HOUR, hourAt: 0, hourFor: 1, sight: 0, sightTo: 0, ice: {}, puff: null, alarm: 0.15, look: null, pointer: null };
  let W = 0, H = 0, seen = true, raf = 0, before = 0;

  const snapshot = () => ({ balance: Object.fromEntries(Object.values(game.accounts).map((a) => [a.id, a.balance])), cashed: game.cashed, locked: new Set(game.locked) });
  const cooled = (t) => danger(t.score) * Math.exp(-Math.max(0, fx.hour - t.hour - 1) / 10);

  function picture(now) {
    const walk = run && S.stride(run), steps = game.trail.map((t, i) => {
      const live = run && i === game.trail.length - 1;
      return { from: t.sender, to: t.payee, blocked: t.blocked, heat: live ? danger(t.score) : cooled(t), show: live ? walk.show : 1 };
    });
    const birds = Object.fromEntries(E.NAMES.map((id) => {
      const spike = game.detector.level && !shown.locked.has(id) ? Math.min(1, game.detector.level(id, Math.max(game.hour, fx.hour))) : 0;
      const warm = game.trail.reduce((m, t, i) => t.sender === id && !(run && i === game.trail.length - 1) ? Math.max(m, cooled(t)) : m, spike);
      return [id, { crumbs: shown.balance[id] / E.LOOT, heat: warm, frozen: shown.locked.has(id) ? S.clamp((now - (fx.ice[id] ?? -1e9)) / 320) : 0 }];
    }));
    return {
      shut: !game.gateOpen(fx.hour), hour: fx.hour, passing: fx.hour !== fx.hourTo, loot: shown.balance.Loot / E.LOOT, out: shown.cashed / E.LOOT, birds, trail: steps, run,
      iced: shown.locked.has("Loot") ? S.clamp((now - (fx.ice.Loot ?? -1e9)) / 320) : 0,
      aim: !run && from && to && !game.over ? [from, to] : null,
      owl: { alarm: fx.alarm, look: fx.look }, thermal: fx.sight, puff: fx.puff && { x: fx.puff.x, y: fx.puff.y, p: (now - fx.puff.at) / 700 }, still: calm.matches, dpr: Math.min(2, devicePixelRatio || 1),
    };
  }

  // Moves everything on by one frame. Returns true while something other than the weather is moving.
  function advance(now, dt) {
    let busyNow = false;
    if (run) { run.p = Math.min(1, (now - run.at) / run.for); busyNow = true; if (run.p >= 1) arrive(now); }
    if (fx.hour !== fx.hourTo) { const p = S.clamp((now - fx.hourAt) / fx.hourFor); fx.hour = p >= 1 ? fx.hourTo : S.lerp(fx.hourFrom, fx.hourTo, S.ease(p)); busyNow = true; }
    if (fx.sight !== fx.sightTo) { const d = dt / 750; fx.sight = fx.sightTo > fx.sight ? Math.min(1, fx.sight + d) : Math.max(0, fx.sight - d); busyNow = true; }
    if (fx.puff) { busyNow = true; if (now - fx.puff.at > 700) fx.puff = null; }
    const at = S.spots(W, H), warm = game.trail.reduce((m, t, i) => Math.max(m, run && i === game.trail.length - 1 ? danger(t.score) * Math.min(1, run.p * 1.6) : cooled(t)), 0.12), k = 1 - Math.exp(-dt / 160);
    let goal = fx.pointer || at[to || from] || at.Magpie;
    if (run) goal = S.path(run, at, run.n).at(S.clamp(S.stride(run).go, 0.02, 0.95));
    fx.look = fx.look ? [S.lerp(fx.look[0], goal[0], k), S.lerp(fx.look[1], goal[1], k)] : [...goal];
    fx.alarm = S.lerp(fx.alarm, Math.min(1, warm), calm.matches ? 1 : k);
    return busyNow;
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(100, now - before);
    // The falling snow only needs 30 frames a second. Play gets every frame.
    const quiet = !run && fx.hour === fx.hourTo && fx.sight === fx.sightTo && !fx.puff && !fx.fresh;
    if (!quiet || dt >= 30) {
      before = now; fx.fresh = false;
      advance(now, dt);
      if (!seen && !fx.blank) {
        if (run) wake();
        return;
      }
      const p = picture(now); brush.setTransform(p.dpr, 0, 0, p.dpr, 0, 0); S.draw(brush, W, H, p, now); fx.blank = false;
    }
    // A walk always finishes, even if the reader has scrolled the field away.
    if (!document.hidden && (run || seen && (!calm.matches || fx.hour !== fx.hourTo || fx.sight !== fx.sightTo))) wake();
  }
  function wake() { if (!raf && W) raf = requestAnimationFrame(frame); }
  function refresh() { fx.fresh = true; wake(); }

  function resize() {
    W = stage.clientWidth; H = stage.clientHeight;
    const q = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * q) || canvas.height !== Math.round(H * q)) { canvas.width = Math.round(W * q); canvas.height = Math.round(H * q); }
    fx.blank = true;   // a canvas that changes size goes black, even where nobody is looking
    fx.look = null; setPlaces(); if (game) drawPlaces();
    drawTrace(); refresh();
  }

  function passTime() {
    if (fx.hourTo === game.hour) return;
    if (calm.matches || game.hour < fx.hour) { fx.hour = fx.hourTo = game.hour; return; }
    Object.assign(fx, { hourFrom: fx.hour, hourTo: game.hour, hourAt: performance.now(), hourFor: 350 + 90 * (game.hour - fx.hour) });
  }

  /* ---------- everything around it ---------- */

  const places = Object.fromEntries(["Loot", ...E.NAMES, "Exit"].map((id) => {
    const small = el("small"), b = el("button", { type: "button", className: "place", onclick: () => pick(id) }, el("span", {}, title(id), small));
    b.small = small; b.dataset.id = id;
    return [id, b];
  }));
  $("places").append(...Object.values(places));

  const opens = () => C.clock(game.shuts + game.shutFor);
  const gate = () => game.gateOpen() || game.over ? `${num(shown.cashed)} out` : `Shut until ${opens()}`;
  function hours() {
    if (game.over) return "";
    return game.gateOpen() ? `The gate shuts at ${C.clock(game.shuts)} every day, for ${game.shutFor} hours.` : `The gate is shut until ${opens()}. Load up while you wait.`;
  }
  function purse(a, frozen) {
    if (frozen) return "Frozen";
    return num(shown.balance[a.id]) + (a.id === "Loot" ? "" : (W > 640 ? " of " : "/") + num(a.limit));
  }
  const about = (a) => `Usually sends ${num(a.usual)}. Account is ${num(a.age)} days old.` + (a.id === "Loot" ? "" : ` It can hold ${num(a.limit)}.`);

  function setPlaces() {
    const at = S.spots(W, H);
    for (const [id, b] of Object.entries(places)) { const [x, y] = at[id], tall = S.size(W, H, y) * 1.1; b.style.left = x + "px"; b.style.top = Math.round(y - tall) + "px"; b.style.height = Math.round(tall + 46) + "px"; }
  }
  function drawPlaces() {
    for (const [id, b] of Object.entries(places)) {
      const a = game.accounts[id], frozen = shown.locked.has(id);
      say(b.small, a ? purse(a, frozen) : gate());
      b.title = a ? about(a) : "";
      b.classList.toggle("from", id === from); b.classList.toggle("to", id === to);
      b.setAttribute("aria-pressed", id === from || id === to);
      b.disabled = held() || frozen;
    }
  }

  function drawTrace() {
    const c = $("trace"), w = c.clientWidth, h = c.clientHeight, q = Math.min(2, devicePixelRatio || 1), x = c.getContext("2d");
    if (!w) return;
    c.width = Math.round(w * q); c.height = Math.round(h * q); x.setTransform(q, 0, 0, q, 0, 0);
    const done = run ? game.trail.slice(0, -1) : game.trail;
    C.trace(x, w, h, { trail: done, hour: run ? run.hour : game.hour, start: E.START_HOUR, hours: E.HOURS, limit: E.BLOCK_AT, shut: (h) => !game.gateOpen(h), spike: game.detector.level ? foe.make : null, empty: "Your trail shows up here" });
    say(c, `Suspicion over time. ${done.length ? done.map((t) => `${title(t.sender)} to ${title(t.payee)}, ${Math.round(t.score * 100)}%${t.blocked ? ", frozen" : ""}`).join("; ") : "No transfers yet"}.`);
  }

  function drawClock() {
    const h = game.hour % 24, left = game.endHour - game.hour;
    say($("clock"), `Day ${Math.floor(game.hour / 24) + 1}, ${C.clock(h)}. ${left} hour${left === 1 ? "" : "s"} left.${h < 6 && left ? " Night transfers look odd." : ""}`);
    say($("gate"), hours());
    say($("cashed"), num(shown.cashed));
    drawGoals();
    const warm = game.trail.reduce((m, t, i) => run && i === game.trail.length - 1 ? m : Math.max(m, danger(t.score) * Math.exp(-Math.max(0, game.hour - t.hour - 1) / 10)), 0);
    document.documentElement.style.setProperty("--melt", Math.round(1979 + 58 * Math.min(1, warm))); // the name melts as the trail warms up
  }

  function beaten() {
    const n = hauls.filter((h) => h < game.cashed).length, all = hauls.length;
    if (!n) return `Every one of the ${all} scripted thieves did better.`;
    return n === all ? `You did better than all ${all} scripted thieves.` : `You did better than ${n} of the ${all} scripted thieves.`;
  }
  const feathers = (sum) => marks.filter((m) => sum >= m).length;
  const COUNT = ["No feathers", "One feather", "Two feathers", "All three feathers"];
  const goals = [...$("goals").querySelectorAll(".goal")];
  function drawGoals() {
    const won = feathers(shown.cashed), low = won ? marks[won - 1] : 0;
    $("goals").hidden = !marks.length;
    if (!marks.length) return;
    // The feathers stand evenly along the bar, whatever they cost today.
    $("goals").style.setProperty("--out", won > 2 ? 1 : (won + (shown.cashed - low) / (marks[won] - low)) / 3);
    for (const [i, mark] of goals.entries()) { mark.classList.toggle("won", i < won); say(mark.lastElementChild, num(marks[i])); }
  }

  const typed = () => { const t = $("amount").value.replace(/[,\s]/g, ""); return /^\d+$/.test(t) ? Number(t) : Number.NaN; };

  // The line above the amount: what is happening now, or what to do next.
  function route(why, n) {
    if (busy) return "Loading the detector…";
    if (run) return `${title(run.from)} sends ${num(run.amount)} to ${title(run.to)}`;
    if (watching) return "Watching a recorded heist";
    if (game.over) return "Game over.";
    if (!from) return "Pick who sends.";
    if (!to) return `${title(from)} sends to… pick who receives.`;
    return why && n > 0 ? why : `${title(from)} sends to ${title(to)}`;
  }

  // Right after a transfer that made the owl look up, resting beats sending again.
  const nextRest = () => last && !last.blocked && !game.over && game.moves.at(-1)?.[0] === "send" ? E.rest(last.score) : 0;

  function drawMove() {
    const a = from && game.accounts[from], n = typed(), why = from && to ? game.problem(from, to, n) : "", off = held();
    say($("route"), route(why, n));
    $("send").disabled = off || !from || !to || !!why;
    for (const c of [$("amount"), $("slide"), ...$("shares").children]) c.disabled = off || !a;
    for (const c of $("waits").children) c.disabled = off;
    for (const [i, h] of E.WAITS.entries()) $("waits").children[i].classList.toggle("tip", !off && nextRest() === h);
    if (a && Number.isFinite(n)) $("slide").value = Math.min(100, Math.round(n / a.balance * 100));
  }

  const LONELY = "hardly anyone else pays that account", WARM = "the trail was still warm from earlier transfers";
  function reasons(t, prior, alone) {
    const s = t.signals, w = foe.key === "rulebook" ? { size: 1, rush: 1, drain: s.stranger === 1 ? 1 : 0.6, newborn: s.size >= 0.4 ? 0.5 : 0 } : M[foe.key]?.w || Object.fromEntries(Object.keys(s).map((k) => [k, 1]));
    const parts = Object.keys(w).map((k) => [w[k] * s[k], SIGNALS[k][0]]);
    if (alone) parts.push([alone, LONELY]);
    if (prior) parts.push([prior, WARM]);
    parts.sort((a, b) => b[0] - a[0]);
    return parts.filter(([v]) => v > 0.12).slice(0, 2).map(([, text]) => text);
  }

  // For the trees: how far the vote falls when a group of numbers is set back to something ordinary.
  const CALM = [[[0, 16], [0, 1], SIGNALS.size[0]], [[1], [0], SIGNALS.drain[0]], [[2, 10, 11, 12, 13], [0, 0, 0, 0, 0], "it has sent a lot this week"], [[3], [0], SIGNALS.relay[0]],
    [[4, 14, 15], [0.1, 0, 0], (x) => x[14] > 2 ? "it keeps paying the same account" : SIGNALS.stranger[0]], [[5, 17], [0, 900], SIGNALS.newborn[0]], [[6], [0], SIGNALS.night[0]], [[7], [10], LONELY]];
  function votes(x) {
    const vote = (v) => globalThis.COLD_TRAIL_TREES.trees.reduce((sum, tree) => sum + E.follow(tree, v), 0), all = vote(x);
    return CALM.map(([at, to, text]) => [all - vote(x.map((v, i) => at.includes(i) ? to[at.indexOf(i)] : v)), text]).filter(([d]) => d > 0.3).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, text]) => typeof text === "string" ? text : text(x));
  }

  const TIPS = {
    rulebook: "It blocks big jumps, emptied accounts and quick bursts, and forgets everything else. Its owl has a short memory.",
    spike: "It remembers. Every transfer charges the sender, and some of the charge travels with the crumbs. Waiting lets it leak away. Watch the lines above.",
    scorecard: "It was trained on simulated fraud and judges each transfer alone. It dislikes bursts most, then emptied accounts.",
    flock: "It remembers, like Spike, but almost all of a bird's charge travels with the crumbs, and it takes longer to fade. Hurrying costs you most.",
    thicket: "A hundred little flowcharts vote. It counts everything you sent today and this week. It was raised on scripted thieves, so do something they never did.",
  };
  function drawVerdict() {
    const v = $("verdict"), t = run ? null : last;
    v.className = "verdict";
    if (!t && !run && !watching && !keep.get("played")) {
      v.replaceChildren(el("strong", { textContent: "How to play" }), el("ol", {}, ...["Tap a bird, then Send. It carries crumbs from the stash.", "Tap that bird, then Way out, and Send again. Only crumbs that leave count.", `${foe.name} scores every transfer. At 50% the sender freezes, so wait after a close call.`].map((s) => el("li", { textContent: s }))));
      return;
    }
    if (!t) { v.replaceChildren(el("strong", { textContent: run ? "The owl is looking…" : `${foe.name} is watching` }), el("p", { textContent: run ? "" : foe.tip || TIPS[foe.key] })); return; }
    const d = danger(t.score), text = t.why.join(", and ");
    v.classList.toggle("hot", t.blocked); v.classList.toggle("warm", !t.blocked && d > 0.55);
    const frozen = t.sender === "Loot" ? "The stash froze over" : `${title(t.sender)} is frozen`, passed = d > 0.55 ? "That raised an eyebrow" : "Slipped through";
    v.replaceChildren(
      el("strong", { textContent: t.blocked ? frozen : passed }),
      el("p", { textContent: `Suspicion ${Math.round(t.score * 100)}%.` + (text && ` ${t.blocked ? "Why" : "It noticed"}: ${text}.`) + (nextRest() ? ` Wait ${nextRest()} hours now and the trail cools.` : "") }),
      el("div", { className: "signals" }, ...Object.entries(t.signals).map(([k, x]) => { const bar = el("i"); bar.style.setProperty("--v", Math.max(3, x * 100) + "%"); bar.style.setProperty("--c", S.rgb(S.heat(x))); return el("span", { title: SIGNALS[k][1] }, bar, k); })));
  }

  // How the game went: against a friend, or against the feathers and the scripted thieves.
  function verdictOnGame() {
    if (mode === "friend") {
      const gap = game.cashed - friend.cashed;
      if (!gap) return "A dead heat with your friend.";
      return gap > 0 ? `You beat your friend by ${num(gap)}.` : `Your friend is still ahead by ${num(-gap)}.`;
    }
    if (!marks.length) return "";
    const won = feathers(game.cashed);
    return `${COUNT[won]}. ${beaten()} ` + (won < 3 ? `The ${["first", "second", "third"][won]} feather was ${num(marks[won] - game.cashed)} away.` : "The owl is furious.");
  }

  function lesson() {
    const worst = game.trail.find((t) => t.blocked);
    if (worst) return `First frozen: ${title(worst.sender)}, sending ${num(worst.amount)}. Why: ${(worst.why || reasons(worst)).join(", and ")}.`;
    return game.hour >= game.endHour ? "Nobody got frozen, but the clock ran out." : "Nobody got frozen. A clean trail.";
  }

  function untilNext() {
    const s = results(), now = new Date();
    if (sitting.n !== today().n) return `Heist No. ${sitting.n} done. ${s.streak > 1 ? `${s.streak} days in a row. ` : ""}It's past midnight, so No. ${today().n} is already open.`;
    const left = Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 6e4);
    const row = s.streak > 1 ? `${s.streak} days in a row. ` : "", wait = left >= 60 ? `${Math.floor(left / 60)} h ` : "";
    return `Heist No. ${today().n} done. ${row}The next one opens in ${wait}${left % 60} min.`;
  }

  function drawEnd() {
    const done = game.over && !run && !watching && !game.recorded;
    $("ending").hidden = !done;
    if (!done) return;
    const daily = !!sitting;
    if (daily && !(results().last >= sitting.n)) {
      const old = results(), { n } = sitting, streak = old.last === n - 1 ? old.streak + 1 : 1;
      keep.set("daily", { last: n, cashed: game.cashed, streak, longest: Math.max(streak, old.longest || 0) });
    }
    const best = Math.max(game.cashed, keep.get("best." + foe.key) || 0);
    keep.set("best." + foe.key, best);
    say($("result"), game.cashed ? `${num(game.cashed)} crumbs out, past ${foe.name}` : `${foe.name} kept every crumb`);
    say($("versus"), verdictOnGame());
    $("tomorrow").hidden = !daily;
    $("expert").hidden = !marks.length;
    if (daily) say($("tomorrow"), untilNext());
    $("lesson").style.whiteSpace = "";
    say($("lesson"), `${lesson()} Your best against ${foe.name}: ${num(best)}.`);
    const body = "Thanks for posting a game. It shows up beside other players on this field once this issue is open. Only the block below goes into the dataset, under CC0.\n\n```json\n" + JSON.stringify({ seed: game.seed, detector: foe.key, moves: game.moves, cashed: game.cashed }) + "\n```\n";
    const heading = (daily ? `Heist No. ${sitting.n}` : "Game") + `: ${num(game.cashed)} past ${foe.name}`;
    $("donate").href = `${REPO}/issues/new?title=${encodeURIComponent(heading)}&body=${encodeURIComponent(body)}`;
    showPlayers().catch(console.error);
    say($("copy"), "Challenge a friend");
    drawPoster();
  }

  /* Everyone who posted a game on this field. A posted game is a GitHub issue with the moves in it, and
     each one is played again here before it counts, so its moves really do get that much out. Copies and
     near copies of an earlier post or of a scripted thief are left out. Nothing here can tell who thought of the moves. */
  const REPLAYS = 60;
  // Moves that change nothing are dropped first: sums under 100 crumbs, and one wait cut into several.
  function gist(moves) {
    const kept = [];
    for (const m of moves) {
      if (m[0] === "wait" && kept.at(-1)?.[0] === "wait") kept.at(-1)[1] += m[1];
      else if (m[0] === "wait" || m[3] >= 100) kept.push([...m]);
    }
    return kept;
  }
  const alike = (a, b) => a.length === b.length && a.every((m, i) => m.slice(0, -1).join() === b[i].slice(0, -1).join() && Math.abs(m.at(-1) - b[i].at(-1)) <= 0.1 * b[i].at(-1));
  const twins = (a, b) => alike(gist(a), gist(b));
  let asked = "";
  function posted(issue) {
    const text = typeof issue.body === "string" && issue.body.length < 20000 ? /```json\s([\s\S]*?)```/.exec(issue.body)?.[1] : null;
    if (!text || issue.pull_request) return null;
    try {
      const g = JSON.parse(text);
      if (g.seed !== game.seed || g.detector !== foe.key || !Array.isArray(g.moves) || g.moves.length > 200) return null;
      const played = E.replay(g.seed, foe.make(), g.moves);
      return { who: String(issue.user.login), cashed: played.cashed, moves: played.moves };
    } catch { return null; }
  }
  async function showPlayers() {
    const box = $("players"), field = `${foe.key} ${game.seed}`;
    if (asked === field) return;
    asked = field; box.replaceChildren();
    if (!levelOf(foe.key)) return;
    let issues;
    try {
      const answer = await fetch("https://api.github.com/repos/pelumibabs/cold-trail/issues?state=all&sort=created&per_page=100");
      if (!answer.ok) return;
      issues = await answer.json();
    } catch { return; } // offline, or GitHub has had enough of us: the game doesn't need it
    if (asked !== field || !Array.isArray(issues)) return;
    const best = new Map(), known = thieves.map((g) => g.moves);
    for (const issue of issues.filter((i) => typeof i?.body === "string" && i.body.includes(`"seed":${game.seed},`)).reverse().slice(0, REPLAYS)) {
      const p = posted(issue);
      if (!p || known.some((moves) => twins(p.moves, moves))) continue;
      known.push(p.moves);
      best.set(p.who, Math.max(p.cashed, best.get(p.who) || 0));
    }
    const rows = [...best].map(([who, cashed]) => ({ who, cashed })).sort((a, b) => b.cashed - a.cashed);
    const ahead = rows.filter((p) => p.cashed > game.cashed).length;
    let news = "Nobody has posted a game on this field yet";
    if (rows.length) news = ahead ? `${ahead} of ${rows.length} who posted this field got more out` : "Nobody who posted this field got more out";
    box.replaceChildren(
      el("h3", { textContent: news }),
      ...(rows.length ? [el("ol", {}, ...rows.slice(0, 5).map((p) => el("li", {}, el("span", { textContent: p.who }), el("b", { textContent: num(p.cashed) }))))] : []));
  }

  // A picture of the whole trail as heat, to save and share.
  function drawPoster() {
    const c = $("poster").getContext("2d"), w = 1200, h = 630, p = picture(performance.now());
    S.draw(c, w, h, { ...p, run: null, aim: null, puff: null, thermal: 1, still: true, dpr: 1, trail: p.trail.map((t, i) => ({ ...t, show: 1, heat: danger(game.trail[i].score) })), owl: { alarm: 1, look: [w / 2, h * 0.7] } });
    c.fillStyle = "#fff"; c.textAlign = "left"; c.textBaseline = "alphabetic";
    c.font = '96px "Climate Crisis", sans-serif'; c.fillText(num(game.cashed), 52, 126);
    c.font = '600 33px "Familjen Grotesk", sans-serif'; c.fillText(`crumbs out, past ${foe.name}`, 56, 176); c.font = '600 26px "Familjen Grotesk", sans-serif'; if (marks.length) c.fillText(`${mode === "daily" ? `Heist No. ${sitting.n}. ` : ""}${COUNT[feathers(game.cashed)]}`, 56, 214);
    c.font = '600 24px "Familjen Grotesk", sans-serif'; c.fillStyle = "#ffd04a"; c.fillText("Cold Trail  " + SITE.replace(/^https:\/\/|\/$/g, ""), 56, h - 30);
  }

  function draw() {
    drawPlaces(); drawTrace(); drawClock(); drawMove(); drawVerdict(); drawEnd();
    for (const b of $("opponents").children) { b.setAttribute("aria-pressed", mode !== "daily" && b.dataset.key === foe.key); b.disabled = busy; }
    $("daily").setAttribute("aria-pressed", mode === "daily" && sitting?.n === today().n); $("daily").disabled = busy;
    say($("daily").firstElementChild, `Today's heist, No. ${today().n}`);
    say($("daily").lastElementChild, doneToday() ? `Done: ${num(results().cashed)} out` : `Everyone gets the same field. One try against ${today().level.name}.`);
    $("dare").hidden = !friend || !!watching;
    if (friend) {
      // Watching a friend's game on today's field first would give the answer away.
      const spoiler = isToday(friend.seed, friend.level) && !doneToday();
      say($("dareText"), `A friend got ${num(friend.cashed)} crumbs past ${friend.level.name} on ${spoiler ? "today's field. You can watch how once you've had your try" : "this field"}.`);
      $("dareWatch").hidden = spoiler;
    }
    const back = after ? "Back to my game" : "Now you try", idle = game.recorded ? back : "Watch a heist";
    say($("watch"), watching ? "Stop watching" : idle);
    $("watch").disabled = busy;
    refresh();
  }

  /* ---------- playing ---------- */

  function share(part) {
    const a = game.accounts[from];
    if (a) $("amount").value = num(Math.max(1, Math.min(to ? game.room(to) : Number.POSITIVE_INFINITY, Math.floor(a.balance * part))));
  }

  let own = false;   // has the player picked an amount of their own?
  function suggest() {
    own = false;
    if (game.accounts[from]) $("amount").value = num(Math.max(1, Math.min(to ? game.room(to) : Number.POSITIVE_INFINITY, E.offer(game, from))));
  }

  // Two taps should do what the welcome says. A bird without crumbs is loaded from the stash, and a loaded one can go to the way out.
  function pick(id) {
    if (held()) return;
    const loaded = (n) => E.NAMES.includes(n) && !game.locked.has(n) && game.accounts[n].balance > 0;
    const stash = !game.locked.has("Loot") && game.accounts.Loot.balance > 0, empty = E.NAMES.includes(id) && !game.accounts[id].balance;
    const fullest = E.NAMES.filter(loaded).sort((a, b) => game.accounts[b].balance - game.accounts[a].balance)[0];
    const leaving = to === "Exit" && E.NAMES.includes(from), choose = (a, b) => { from = a; to = b; suggest(); };
    if (id === from) from = to = null;
    else if (id === "Exit" && (!from || from === "Loot") && fullest) choose(loaded(to) ? to : fullest, "Exit");
    else if (id !== "Exit" && id === to && loaded(id)) choose(id, null);   // tapped again, so now it sends
    else if (empty && stash && (!from || leaving)) choose("Loot", id);
    else if (leaving && loaded(id)) choose(id, "Exit");
    else if (from) { to = id; if (typed() > game.room(to) && game.room(to) > 0) $("amount").value = num(game.room(to)); }
    else if (game.accounts[id]?.balance > 0) choose(id, null);
    drawPlaces(); drawMove(); refresh();
    if (!from && id !== "Exit" && empty) say($("route"), `${title(id)} has no crumbs to send yet.`);
    if (!from && id === "Exit") say($("route"), "Load a bird first. Only birds can use the way out.");
  }

  // A friend's link to today's field is today's one try too, so it is kept in the same place.
  const counts = () => !!sitting && !counted();
  function save() { if (!game.recorded && (counts() || mode !== "friend")) keep.set(counts() ? "today" : "game", { seed: game.seed, key: foe.key, moves: game.moves }); }

  function act(sender, payee, amount) {
    const prior = game.detector.level ? game.detector.level(sender, game.hour) : 0;
    const crowd = game.detector.crowd && new Set(game.detector.crowd[payee]); crowd?.delete(sender);
    const seen = game.detector.look?.(game.describe(sender, payee, amount));
    const t = game.send(sender, payee, amount);
    t.why = seen ? votes(seen) : reasons(t, prior, crowd ? M[foe.key].lonely * t.signals.stranger / (1 + crowd.size) : 0);
    last = t;
    return t;
  }

  // Makes the transfer at once, then draws the walk. The verdict shows when the walk ends.
  let walked = null;
  let hand = null;      // where the keyboard was when Send was pressed. Buttons rest during the walk, and browsers drop the focus then.
  function send(sender, payee, amount) {
    const hour = game.hour, t = act(sender, payee, amount);
    if (payee === "Exit" && !watching) keep.set("played", 1);
    save();
    if (t.blocked || !game.accounts[sender].balance) from = to = null;
    else if (!game.room(payee)) to = null;   // full, so somebody else has to receive
    if (!watching) hand = document.activeElement;
    const n = game.trail.filter((x) => x.sender === sender && x.payee === payee).length;
    run = { who: sender === "Loot" ? payee : sender, from: sender, to: payee, amount, n, blocked: t.blocked, load: amount / E.LOOT, p: 0, at: performance.now(), for: watching ? 1000 : 1150, hour };
    if (calm.matches || !W) arrive(performance.now()); else draw();
    return new Promise((ok) => { if (run) walked = ok; else ok(); });
  }
  function arrive(now) {
    const { from: id, blocked } = run, at = S.spots(W, H);
    run = null; shown = snapshot();
    if (blocked) { fx.ice[id] = now; if (!calm.matches) fx.puff = { x: at[id][0], y: at[id][1], at: now }; }
    if (from && !watching) { if (own) share(Math.min(1, Number($("slide").value) / 100) || 0.35); else suggest(); }
    passTime(); draw();
    walked?.(); walked = null;
    if (hand && [document.body, null, hand].includes(document.activeElement)) {
      const back = [hand, places.Loot, ...E.NAMES.map((n) => places[n])].find((n) => n.isConnected && !n.disabled);
      back?.focus({ preventScroll: true });
    }
    hand = null;
    if (game.over && !watching) setTimeout(finish, calm.matches ? 0 : 900);
  }

  $("move").onsubmit = (e) => {
    e.preventDefault();
    if ($("send").disabled) return;
    try { send(from, to, typed()).catch(console.error); } catch (err) { last = null; draw(); say($("route"), err.message); }
  };
  function wait(h) { game.wait(h); save(); passTime(); draw(); if (game.over && !watching) finish(); }

  function finish() {
    if ($("ending").hidden) return;
    $("ending").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" }); $("result").focus({ preventScroll: true });
  }

  function begin(seed, level = foe, how = "free", day = undefined) {
    if (!marks.length || !game || game.seed !== seed || foe !== level) { thieves = E.thieves(seed, level.make); hauls = thieves.map((g) => g.cashed); marks = E.marks(Math.round(Math.max(...hauls) / 100) * 100); }
    mode = how; after = null;
    sitting = day;
    if (day === undefined) sitting = how !== "free" && isToday(seed, level) && !doneToday() ? today() : null; if (how !== "friend") friend = null;
    foe = level; from = "Loot"; to = null; last = null; run = null; walked = null;
    game = new E.Game(seed, foe.make()); shown = snapshot();
    Object.assign(fx, { hour: game.hour, hourTo: game.hour, ice: {}, puff: null });
    suggest(); draw();
  }

  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const RECORDED = { seed: HEIST.seed, level: levelOf(HEIST.detector), moves: HEIST.moves };
  async function watchHeist(show = RECORDED) {
    begin(show.seed, show.level, show === friend ? "friend" : "free");
    game.recorded = true; from = null;
    const me = watching = ++replays;
    draw(); $("play").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
    for (const [kind, ...a] of show.moves) {
      await nap(calm.matches ? 900 : 380);
      if (watching !== me) return;
      if (kind === "send") await send(...a); else { wait(...a); await nap(fx.hourFor); }
      if (watching !== me) return;
    }
    watching = 0; draw();
    say($("route"), after ? `${num(game.cashed)} out. That was the best of the ${hauls.length} scripted thieves.` : `${num(game.cashed)} out. Can you beat that?`);
  }
  function stopWatching() {
    if (!watching && !game.recorded) return;
    watching = 0;
    const back = after;
    if (back) { friend = back.friend; pickUp(back.old, back.level, back.how, true, back.day); }
    else if (friend) playFriend();
    else resume();
  }

  /* ---------- detectors that only exist in Python ---------- */

  const fetchScript = (src) => new Promise((ok, no) => document.head.append(el("script", { src, onload: ok, onerror: () => no(new Error("offline")) })));
  let python;
  async function loadPython() {
    if (!globalThis.loadPyodide) await fetchScript(PYODIDE + "pyodide.js");
    const py = await globalThis.loadPyodide({ indexURL: PYODIDE });
    py.FS.mkdirTree("/arena/coldtrail/detectors");
    py.FS.writeFile("/arena/coldtrail/__init__.py", "from .detector import Detector\n");
    py.FS.writeFile("/arena/coldtrail/detectors/__init__.py", "");
    if (!globalThis.COLD_TRAIL_PYTHON) await fetchScript("python.js");
    const { lib, sources } = globalThis.COLD_TRAIL_PYTHON;
    for (const [n, text] of Object.entries(lib)) py.FS.writeFile("/arena/coldtrail/" + n, text);
    for (const [n, text] of Object.entries(sources)) py.FS.writeFile(`/arena/coldtrail/detectors/${n}.py`, text);
    py.runPython("import sys, json\nsys.path.insert(0, '/arena')\nfrom coldtrail.detector import load, ask");
    return py;
  }

  async function playPython(row, seed) {
    const old = foe;
    stopWatching(); busy = true; draw();
    try {
      python = python || loadPython();
      const py = await python;
      const make = () => {
        py.globals.set("key", row.key);
        const ask = py.runPython("(lambda player: lambda tx: ask(player, json.loads(tx)))(load(key)())");
        return { score: (tx) => { try { return ask(JSON.stringify(tx)); } catch { throw new Error(`${row.name} crashed on that transfer. Pick another detector.`); } } };
      };
      busy = false;
      begin(seed, { key: row.key, name: row.name, make, tip: row.about });
      $("play").scrollIntoView();
    } catch {
      python = null; busy = false; foe = old; draw();
      $("route").textContent = `Couldn't load Python to run ${row.name}. Check your connection, or play a built-in one.`;
      $("play").scrollIntoView();
    }
  }

  /* ---------- fixed parts ---------- */

  function practise(level) {
    stopWatching();
    if (mode === "free" && level === foe && !game.over) return;
    begin(practice(), level); save();
  }
  $("opponents").replaceChildren(...LEVELS.map((l) => { const b = el("button", { type: "button", onclick: () => practise(l) }, l.name, el("small", { textContent: l.hint })); b.dataset.key = l.key; return b; }));
  $("shares").replaceChildren(...[[0.1, "10%"], [0.25, "25%"], [0.5, "Half"], [1, "All"]].map(([p, t]) => el("button", { type: "button", textContent: t, onclick: () => { own = true; share(p); drawMove(); } })));
  $("waits").replaceChildren(...E.WAITS.map((h) => el("button", { type: "button", textContent: h === 1 ? "1 hour" : `${h} hours`, onclick: () => wait(h) })));
  $("slide").oninput = () => { own = true; share($("slide").value / 100); drawMove(); };
  $("amount").oninput = () => { own = true; drawMove(); };
  $("amount").onchange = () => {
    const n = typed();
    if (Number.isFinite(n)) $("amount").value = num(n);
    drawMove();
  };
  $("watch").onclick = () => { if (watching || game.recorded) stopWatching(); else watchHeist().catch(console.error); };
  $("sight").onclick = () => {
    fx.sightTo = fx.sightTo ? 0 : 1;
    if (calm.matches) fx.sight = fx.sightTo;
    $("sight").setAttribute("aria-pressed", !!fx.sightTo); say($("sight"), fx.sightTo ? "Back to daylight" : "See what the owl sees"); refresh();
  };
  $("daily").onclick = () => { stopWatching(); if (doneToday()) say($("route"), `Today's heist is done. Come back tomorrow, or practise against any owl.`); else playToday(); };
  $("expert").onclick = () => {
    const top = [...thieves].sort((a, b) => b.cashed - a.cashed)[0];
    const mine = { old: { seed: game.seed, moves: game.moves }, level: foe, how: mode, friend, day: sitting };
    watchHeist({ seed: game.seed, level: foe, moves: top.moves }).catch(console.error);
    after = mine; draw();
  };
  $("dareWatch").onclick = () => watchHeist(friend);
  $("darePlay").onclick = () => { watching = 0; playFriend(); $("play").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }); };
  $("again").onclick = () => { begin(game.seed, foe, mode === "friend" ? "friend" : "free"); save(); $("play").scrollIntoView(); };
  $("fresh").onclick = () => { begin(Math.floor(Math.random() * 2 ** 32)); save(); $("play").scrollIntoView(); };
  const square = (t) => {
    if (t.blocked) return "🧊";
    if (danger(t.score) > 0.75) return "🟥";
    return danger(t.score) > 0.45 ? "🟧" : "🟦";
  };
  $("copy").onclick = async () => {
    const squares = game.trail.map(square).join("");
    const text = `Cold Trail ${mode === "daily" ? `No. ${sitting.n} ` : ""}vs ${foe.name}\n${num(game.cashed)} crumbs out ${"🪶".repeat(feathers(game.cashed))}\n${squares}`;
    const link = levelOf(foe.key) ? pack(game, foe.key) : SITE, all = `${text}\n${levelOf(foe.key) ? "Watch me, then beat it: " : ""}${link}`;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ text: all }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(all); $("copy").textContent = "Copied, now paste it"; } catch { $("lesson").textContent = all; $("lesson").style.whiteSpace = "pre-line"; $("copy").textContent = "Select and copy the text above"; }
  };
  $("picture").onclick = () => $("poster").toBlob((b) => { const u = URL.createObjectURL(b); el("a", { href: u, download: `cold-trail-${game.cashed}.png` }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); });
  stage.addEventListener("pointermove", (e) => { const r = stage.getBoundingClientRect(); fx.pointer = [e.clientX - r.left, e.clientY - r.top]; });
  stage.addEventListener("pointerleave", () => { fx.pointer = null; });

  $("signals").replaceChildren(...Object.entries(SIGNALS).map(([k, [, text]]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: text }))));

  /* ---------- the leaderboard and its month ---------- */

  let viewing = BOARD.rows[0];
  const name = (tactic) => tactic[0].toUpperCase() + tactic.slice(1);
  function drawMonth() {
    const c = $("month"), w = c.clientWidth, h = c.clientHeight, q = Math.min(2, devicePixelRatio || 1), data = globalThis.COLD_TRAIL_MONTHS?.[viewing.key];
    for (const n of $("board").children) { n.setAttribute("aria-current", n.dataset.key === viewing.key); }
    if (!data || !w) return;
    c.width = Math.round(w * q); c.height = Math.round(h * q);
    const x = c.getContext("2d"); x.setTransform(q, 0, 0, q, 0, 0); C.month(x, w, h, data, data.order.map(name), data.order.map((t) => viewing.by_tactic[t]));
    say(c, `${viewing.name}, one month. Money saved by tactic: ${data.order.map((t) => `${name(t)} ${Math.round(viewing.by_tactic[t] * 100)}%`).join(", ")}.`);
  }
  const lookAt = (r) => { viewing = r; drawMonth(); };
  function playRow(row, level) {
    if (busy) return;
    stopWatching();
    if (!level) { playPython(row, practice()).catch(console.error); return; }
    begin(practice(), level); save();
    $("play").scrollIntoView();
  }
  $("board").replaceChildren(...BOARD.rows.map((r) => {
    const level = LEVELS.find((l) => l.key === r.key), card = el("article", { className: "entry" },
      el("h3", {}, r.name, el("b", { textContent: r.score.toFixed(1) })),
      el("p", { textContent: `${r.about} By @${r.author}. Saves ${Math.round(r.saved * 100)}% of the money and blocks ${(r.false_blocks * 100).toFixed(2)}% of honest transfers. When fraud is rare, ${Math.round(r.right_when_rare * 100)}% of its blocks are right.` }),
      el("div", {}, el("button", { type: "button", textContent: "See its month", onclick: () => lookAt(r) }),
        el("button", { type: "button", textContent: "Play it", onclick: () => playRow(r, level) })));
    card.dataset.key = r.key;
    return card;
  }));
  // The month data is only fetched when the reader gets near it.
  new IntersectionObserver((hits, o) => { if (hits.some((x) => x.isIntersecting)) { o.disconnect(); document.head.append(el("script", { src: "months.js", onload: drawMonth, onerror: () => { $("month").hidden = true; $("monthLost").hidden = false; } })); } }, { rootMargin: "900px" }).observe($("month"));

  /* ---------- the welcome: how to play, and the terms ---------- */

  // The date on terms.html. A new date there and here asks everyone to agree again.
  const TERMS = "2026-12-29";
  function welcome() {
    const box = $("welcome"), tick = $("agree"), before = keep.get("terms") === TERMS;
    if (!box.showModal) return;   // a browser too old for dialogs still gets the game
    let entered = false, looking = false;
    const nag = (text) => { say($("agreeFirst"), text); tick.setAttribute("aria-invalid", !!text); };
    tick.checked = before;
    tick.onchange = () => nag("");
    box.addEventListener("cancel", (e) => e.preventDefault());
    box.addEventListener("close", () => { if (!entered && !looking) box.showModal(); });   // some browsers let a second Escape through
    $("look").onclick = () => { looking = true; box.close(); $("leaderboard").scrollIntoView(); };
    // Looking around needs no agreement. Playing does, so the first try at it brings the welcome back.
    const guard = (e) => {
      if (entered || box.open || !e.target.closest("#play button, #play form, #ending button, .entry button + button")) return;
      e.preventDefault(); e.stopPropagation(); looking = false; box.showModal(); $("enter").querySelector("button").focus();
    };
    for (const kind of ["click", "submit"]) document.addEventListener(kind, guard, true);
    $("enter").onsubmit = (e) => {
      e.preventDefault();
      if (!tick.checked) { nag("Tick the box to agree, then play."); tick.focus(); return; }
      keep.set("terms", TERMS);
      entered = true; box.close();
    };
    if (["#leaderboard", "#compete"].includes(location.hash)) { looking = true; return; }
    box.showModal();
    (before ? $("enter").querySelector("button") : $("welcomeTitle")).focus();
  }

  /* ---------- start, or pick up where the player left off ---------- */

  // Picks up a stored game. Returns false if there is none, it is over, or it no longer fits the rules.
  function pickUp(old, level, how, finished = false, day = undefined) {
    if (!level || !Array.isArray(old?.moves) || !old.moves.length) return false;
    try {
      begin(old.seed, level, how, day);
      for (const [kind, ...a] of old.moves) { if (kind === "send") act(...a); else game.wait(...a); }
      if (game.over && how === "free" && !finished) return false;
      if (game.over || game.locked.has(from) || !game.accounts[from].balance) from = null;
      shown = snapshot(); fx.hour = fx.hourTo = game.hour; suggest(); draw();
      return true;
    } catch { return false; }
  }
  function playToday() {
    const { seed, level } = today(), old = keep.get("today");
    if (old?.seed !== seed || old.key !== level.key || !pickUp(old, level, "daily")) begin(seed, level, "daily");
  }
  function resume() {
    if (!doneToday()) { playToday(); return; }
    const old = keep.get("game");
    if (!pickUp(old, levelOf(old?.key), "free")) begin(practice(), levelOf(old?.key) || levelOf("spike"));
  }
  function playFriend() {
    const old = isToday(friend.seed, friend.level) && !doneToday() && keep.get("today");
    if (!old || old.seed !== friend.seed || old.key !== friend.level.key || !pickUp(old, friend.level, "friend")) begin(friend.seed, friend.level, "friend");
  }
  function open() {
    const sent = location.hash.startsWith("#heist=");
    friend = sent ? unpack(location.hash) : null;
    if (friend) playFriend(); else resume();
    if (sent && !friend) say($("route"), "That link is cut off or from older rules, so here is a field of your own.");
  }
  open();
  welcome();
  addEventListener("hashchange", () => { if (location.hash.startsWith("#heist=") && !busy) { watching = 0; run = null; open(); scrollTo(0, 0); } });
  new ResizeObserver(() => { resize(); drawMonth(); }).observe(stage);
  new IntersectionObserver((hits) => { seen = hits[hits.length - 1].isIntersecting; if (seen) refresh(); }).observe(stage);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  document.fonts?.ready.then(() => { drawTrace(); drawMonth(); }).catch(console.error);
}
