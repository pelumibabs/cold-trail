// The game screen. Rules live in engine.js.
{
  const E = globalThis.ColdTrail, BOARD = globalThis.COLD_TRAIL_BOARD, M = globalThis.COLD_TRAIL_WEIGHTS;
  const REPO = "https://github.com/pelumibabs/cold-trail", SITE = "https://pelumibabs.github.io/cold-trail/";
  const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
  const $ = (id) => document.getElementById(id);
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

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
    { key: "rulebook", name: "Rulebook", hint: ["Easy", ": fixed rules"], make: () => new E.Rulebook() },
    { key: "spike", name: "Spike", hint: ["Medium", ": remembers"], make: () => new E.Spike() },
    { key: "scorecard", name: "Scorecard", hint: ["Hard", ": trained"], make: () => new E.Scorecard() },
  ];

  // Storage can be missing or refuse. The game works without it.
  const keep = {
    get(k) { try { return JSON.parse(localStorage.getItem("coldtrail." + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem("coldtrail." + k, JSON.stringify(v)); } catch { /* fine */ } },
  };

  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

  let game, foe, from, to, last = null, busy = false;

  /* ---------- drawing ---------- */

  const SPRITES = {
    Loot: `<path d="M8 84Q50 22 92 84Z" fill="#6b4a35"/><path d="M8 84Q50 22 92 84Q72 58 50 58T8 84Z" fill="#fff"/><path d="M32 86a18 20 0 0 1 36 0Z" fill="#2a1c17"/><g fill="#f2b04a"><circle cx="40" cy="82" r="6"/><circle cx="51" cy="78" r="7"/><circle cx="61" cy="83" r="6"/><circle cx="50" cy="87" r="5"/><circle cx="73" cy="88" r="4"/><circle cx="29" cy="89" r="3.4"/></g>`,
    Exit: `<g fill="#8a5a3a"><rect x="4" y="38" width="10" height="50" rx="3"/><rect x="86" y="38" width="10" height="50" rx="3"/><rect x="20" y="44" width="7" height="42" rx="2" transform="rotate(-14 24 86)"/><rect x="73" y="44" width="7" height="42" rx="2" transform="rotate(14 76 86)"/></g><path d="M34 88L45 40H55L66 88Z" fill="#fff"/><path d="M50 34V8M38 20L50 7L62 20" fill="none" stroke="#d3322c" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
    Magpie: `<path d="M30 60L2 86L10 91L42 72Z" fill="#1c3f6b"/><ellipse cx="52" cy="56" rx="25" ry="19" fill="#1d1a2b"/><path d="M42 66Q60 82 76 58Q66 54 58 56Z" fill="#fff"/><path d="M34 50Q50 40 60 54Q46 66 32 60Z" fill="#2f6aa8"/><circle cx="73" cy="37" r="13" fill="#1d1a2b"/><path d="M84 34L98 39L84 43Z" fill="#3a3652"/><circle cx="77" cy="35" r="2.6" fill="#fff"/><path d="M50 74V90M60 73V90" stroke="#1d1a2b" stroke-width="3"/>`,
    Heron: `<path d="M44 66V92M54 66V92" stroke="#c98a2b" stroke-width="3"/><path d="M14 66Q30 36 62 48Q66 70 42 70Q26 72 14 66Z" fill="#8799b0"/><path d="M14 66Q28 52 46 54Q40 68 14 66Z" fill="#50627d"/><path d="M56 56Q76 48 64 32Q56 20 70 14" fill="none" stroke="#dde5ee" stroke-width="9" stroke-linecap="round"/><circle cx="72" cy="14" r="8" fill="#dde5ee"/><path d="M78 10L100 17L78 19Z" fill="#e2a02f"/><path d="M72 7Q58 4 50 12Q62 10 70 13Z" fill="#1d1a2b"/><circle cx="74" cy="13" r="2" fill="#1d1a2b"/>`,
    Wren: `<path d="M26 58L10 26L20 23L42 50Z" fill="#7a4a2a"/><circle cx="52" cy="62" r="23" fill="#a5673a"/><path d="M42 78Q62 92 73 66Q58 60 46 66Z" fill="#f1d9b8"/><path d="M32 58Q48 46 58 62Q44 74 32 58Z" fill="#7a4a2a"/><circle cx="68" cy="45" r="13" fill="#a5673a"/><path d="M60 40Q70 34 80 41" stroke="#f1d9b8" stroke-width="3" fill="none"/><path d="M80 43L95 42L81 49Z" fill="#4b3326"/><circle cx="72" cy="45" r="2.4" fill="#1d1a2b"/><path d="M48 84V93M58 84V93" stroke="#4b3326" stroke-width="3"/>`,
    Kite: `<path d="M36 64L4 78L14 82L8 92L44 76Z" fill="#c4512d"/><path d="M34 62Q34 34 60 34Q80 40 74 62Q64 82 44 76Z" fill="#c4512d"/><path d="M34 60Q36 40 54 42Q58 64 30 84Q28 70 34 60Z" fill="#5e2b1e"/><path d="M58 46Q72 52 70 66Q60 74 54 72Q62 60 58 46Z" fill="#f0a877"/><circle cx="68" cy="30" r="13" fill="#efe6dc"/><path d="M78 26Q92 26 88 39Q84 34 78 35Z" fill="#e2a02f"/><circle cx="71" cy="28" r="2.8" fill="#1d1a2b"/><path d="M50 76V90M60 74V90" stroke="#c98a2b" stroke-width="4"/>`,
  };
  const TITLES = { Loot: "The stash", Exit: "Way out" };
  const title = (id) => TITLES[id] || id;
  const spots = () => $("field").clientWidth > 640
    ? { Loot: [11, 57], Magpie: [36, 36], Heron: [36, 80], Wren: [63, 36], Kite: [63, 80], Exit: [89, 57] }
    : { Loot: [50, 23], Magpie: [22, 42], Heron: [78, 42], Wren: [22, 67], Kite: [78, 67], Exit: [50, 91] };

  $("pines").innerHTML = [40, 95, 150, 300, 352, 520, 575, 700, 850, 905, 1010, 1075, 1150]
    .map((x, i) => { const h = 44 + ((i * 37) % 34), y = 112 - ((i * 13) % 16); return `<path d="M${x} ${y - h}l${h * .34} ${h * .62}h-${h * .14}l${h * .24} ${h * .5}h-${h * .88}l${h * .24}-${h * .5}h-${h * .14}Z"/>`; }).join("");

  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const COLD = [134, 181, 219], WARM = [242, 153, 46], HOT = [211, 50, 44];
  const heat = (x) => { x = Math.max(0, Math.min(1, x)); return `rgb(${x < .5 ? mix(COLD, WARM, x * 2) : mix(WARM, HOT, x * 2 - 1)})`; };
  const danger = (score) => score / E.BLOCK_AT;

  function drawPlaces() {
    const at = spots(), box = $("places"), had = document.activeElement?.dataset?.id;
    box.replaceChildren(...["Loot", ...E.NAMES, "Exit"].map((id) => {
      const a = game.accounts[id], frozen = game.locked.has(id), b = el("button", { type: "button", className: "place" });
      b.dataset.id = id;
      b.style.left = at[id][0] + "%"; b.style.top = at[id][1] + "%";
      let art = SPRITES[id];
      if (foe.key === "spike" && a && !frozen) {
        const v = Math.min(1, game.detector.level(id, game.hour)), round = 2 * Math.PI * 50;
        if (v > 0.02) art = `<circle class="ring" cx="50" cy="54" r="50" stroke="${heat(v)}" stroke-dasharray="${v * round} ${round}" transform="rotate(-90 50 54)"/>` + art;
      }
      if (frozen) art += `<path class="iceblock" d="M6 18L84 10L96 24V90L14 96L6 86Z"/>`;
      b.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`;
      const detail = !a ? `${num(game.cashed)} out` : frozen ? "Frozen" : num(a.balance);
      const tag = el("span", { textContent: title(id) }); tag.append(el("small", { textContent: detail })); b.append(tag);
      if (a) b.title = `${title(id)}: usually sends ${num(a.usual)}, account ${num(a.age)} days old`;
      if (id === from) b.classList.add("from");
      if (id === to) b.classList.add("to");
      b.disabled = busy || game.over || frozen;
      if (!b.disabled) b.classList.add("can");
      b.onclick = () => pick(id);
      return b;
    }));
    if (had) box.querySelector(`[data-id="${had}"]`)?.focus();
  }

  function drawTracks() {
    const f = $("field"), w = f.clientWidth, h = f.clientHeight, at = spots(), svg = $("tracks");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const seen = {};
    svg.innerHTML = game.trail.map((t) => {
      const [x1, y1] = [at[t.sender][0] * w / 100, at[t.sender][1] * h / 100 + 4], [x2, y2] = [at[t.payee][0] * w / 100, at[t.payee][1] * h / 100 + 4];
      const n = seen[t.sender + t.payee] = (seen[t.sender + t.payee] || 0) + 1, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      const bend = (n % 2 ? 1 : -1) * (12 + 13 * (n >> 1)), cx = (x1 + x2) / 2 - dy / len * bend * 2, cy = (y1 + y2) / 2 + dx / len * bend * 2;
      const c = heat(danger(t.score) * Math.exp(-Math.max(0, game.hour - t.hour - 1) / 10)), end = t.blocked ? .55 : .86;
      let feet = "";
      for (let d = 46 / len, i = 0; d < end; d += 21 / len, i++) {
        const u = 1 - d, px = u * u * x1 + 2 * u * d * cx + d * d * x2, py = u * u * y1 + 2 * u * d * cy + d * d * y2;
        const ang = Math.atan2(2 * u * (cy - y1) + 2 * d * (y2 - cy), 2 * u * (cx - x1) + 2 * d * (x2 - cx)) * 180 / Math.PI;
        feet += `<path transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${ang.toFixed(0)}) translate(0 ${i % 2 ? 4 : -4})" d="M-5 0H7M0 0L6-5M0 0L6 5"/>`;
      }
      return `<g fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round">${feet}</g>`;
    }).join("");
  }

  function drawStrip() {
    const gone = game.hour - E.START_HOUR, left = E.HOURS - gone;
    $("strip").replaceChildren(...Array.from({ length: E.HOURS }, (_, i) => {
      const night = (E.START_HOUR + i) % 24 < 6;
      return el("i", { className: i === gone ? "now" : i < gone ? "gone" : night ? "dark" : "" });
    }));
    $("strip").setAttribute("aria-label", `${left} of ${E.HOURS} hours left`);
    const h = game.hour % 24, night = h < 6;
    $("field").classList.toggle("night", night);
    $("weather").textContent = `Day ${Math.floor(game.hour / 24) + 1}, ${h % 12 || 12} ${h < 12 ? "am" : "pm"}${night ? ". Night transfers look odd" : ""}`;
    $("clock").textContent = `${left} hours left`;
  }

  const typed = () => { const t = $("amount").value.replace(/[,\s]/g, ""); return /^\d+$/.test(t) ? Number(t) : NaN; };

  function drawMove() {
    const a = from && game.accounts[from], n = typed(), why = from && to ? game.problem(from, to, n) : "";
    $("route").textContent = busy ? "Loading the detector…" : game.over ? "Game over." : !from ? "Pick who sends." : !to ? `${title(from)} sends to… pick who receives.` : why && Number.isFinite(n) && n > 0 ? why : `${title(from)} sends to ${title(to)}`;
    $("send").disabled = busy || !from || !to || !!why;
    for (const c of [$("amount"), $("slide"), ...$("shares").children]) c.disabled = busy || !a || game.over;
    for (const c of $("waits").children) c.disabled = busy || game.over;
    if (a && Number.isFinite(n)) $("slide").value = Math.min(100, Math.round(n / a.balance * 100));
  }

  function reasons(t, prior) {
    const s = t.signals, w = foe.key === "rulebook" ? { size: 1, rush: 1, drain: s.stranger === 1 ? 1 : .6, newborn: s.size >= .4 ? .5 : 0 } : M[foe.key]?.w || Object.fromEntries(Object.keys(s).map((k) => [k, 1]));
    const parts = Object.keys(w).map((k) => [w[k] * s[k], SIGNALS[k][0]]);
    if (prior) parts.push([prior, "the trail was still warm from earlier transfers"]);
    return parts.sort((a, b) => b[0] - a[0]).filter(([v]) => v > 0.12).slice(0, 2).map(([, text]) => text);
  }

  function drawVerdict() {
    const v = $("verdict");
    v.className = "verdict";
    if (!last) {
      const tips = {
        rulebook: "Rulebook blocks big jumps, emptied accounts and quick bursts. It forgets everything else.",
        spike: "Spike remembers. Each transfer heats the sender, and heat travels with the crumbs. The ring shows how warm an account is. Waiting cools it.",
        scorecard: "Scorecard was trained on simulated fraud. It dislikes emptied accounts most, then bursts.",
      };
      v.replaceChildren(el("strong", { textContent: `${foe.name} is watching` }), foe.tip || tips[foe.key]);
      return;
    }
    const d = danger(last.score), text = last.why.join(", and ");
    v.classList.toggle("hot", last.blocked); v.classList.toggle("warm", !last.blocked && d > .55);
    const bar = el("div", { className: "meter" }), fill = el("i"); fill.style.width = last.score * 100 + "%"; fill.style.background = heat(d); bar.append(fill);
    v.replaceChildren(
      el("strong", { textContent: last.blocked ? `${title(last.sender)} is frozen` : d > .55 ? "That raised an eyebrow" : "Slipped through" }), bar,
      el("small", { textContent: `Suspicion ${Math.round(last.score * 100)}%. It blocks at 50%.${text ? ` ${last.blocked ? "Why" : "It noticed"}: ${text}.` : ""}` }));
  }

  function drawEnd() {
    const done = game.over;
    $("ending").hidden = !done;
    if (!done) return;
    const best = Math.max(game.cashed, keep.get("best." + foe.key) || 0), froze = game.trail.filter((t) => t.blocked);
    keep.set("best." + foe.key, best);
    $("result").textContent = game.cashed ? `${num(game.cashed)} crumbs out, past ${foe.name}` : `${foe.name} kept every crumb`;
    const worst = froze[0];
    $("lesson").textContent = (worst ? `First frozen: ${title(worst.sender)}, sending ${num(worst.amount)}. Why: ${(worst.why || reasons(worst)).join(", and ")}.` : game.hour >= game.endHour ? "Nobody got frozen, but the clock ran out." : "Nobody got frozen. A clean trail.") + ` Your best against ${foe.name}: ${num(best)}.`;
    $("steps").replaceChildren(...game.trail.map((t) => { const li = el("li", { title: `${title(t.sender)} to ${title(t.payee)}: ${num(t.amount)}, suspicion ${Math.round(t.score * 100)}%${t.blocked ? ", frozen" : ""}` }); li.style.background = heat(danger(t.score)); if (t.blocked) li.className = "frozen"; return li; }));
    const body = "Thanks for donating a game. Only the block below goes into the dataset, under CC0.\n\n```json\n" + JSON.stringify({ seed: game.seed, detector: foe.key, moves: game.moves, cashed: game.cashed }) + "\n```\n";
    $("donate").href = `${REPO}/issues/new?labels=game&title=${encodeURIComponent("Game: " + num(game.cashed) + " past " + foe.name)}&body=${encodeURIComponent(body)}`;
    $("copy").textContent = "Copy result";
  }

  function draw() {
    drawPlaces(); drawTracks(); drawStrip(); drawMove(); drawVerdict(); drawEnd();
    $("cashed").textContent = num(game.cashed);
    for (const b of $("opponents").children) b.setAttribute("aria-pressed", b.dataset.key === foe.key);
  }

  /* ---------- playing ---------- */

  function share(part) {
    const a = game.accounts[from];
    if (a) $("amount").value = num(Math.max(1, Math.floor(a.balance * part)));
  }

  function pick(id) {
    const has = game.accounts[id]?.balance > 0;
    if (id === from) { from = to = null; }
    else if (from) to = id;
    else if (has) { from = id; to = null; share(0.2); }
    draw();
    if (!from && !has) $("route").textContent = id === "Exit" ? "Pick a sender first. The exit only receives." : `${title(id)} has no crumbs to send yet.`;
  }

  function save() { keep.set("game", { seed: game.seed, key: foe.key, moves: game.moves }); }

  function act(sender, payee, amount) {
    const prior = game.detector.level ? game.detector.level(sender, game.hour) : 0;
    const t = game.send(sender, payee, amount);
    t.why = reasons(t, prior);
    return last = t;
  }

  $("move").onsubmit = (e) => {
    e.preventDefault();
    if ($("send").disabled) return;
    try {
      const t = act(from, to, typed());
      save();
      if (t.blocked || !game.accounts[from].balance) from = to = null;
      else share(Math.min(1, Number($("slide").value) / 100) || 0.2);
    } catch (err) {
      last = null; draw();
      $("route").textContent = err.message;
      return;
    }
    draw();
    if (game.over) finish();
  };

  function finish() { $("ending").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); $("result").focus({ preventScroll: true }); }

  function begin(seed, level = foe) {
    foe = level; from = "Loot"; to = null; last = null;
    game = new E.Game(seed, foe.make());
    share(0.2); draw();
  }

  /* ---------- detectors that only exist in Python ---------- */

  let python;
  async function loadPython() {
    if (!globalThis.loadPyodide) await new Promise((ok, no) => document.head.append(el("script", { src: PYODIDE + "pyodide.js", onload: ok, onerror: () => no(new Error("offline")) })));
    const py = await globalThis.loadPyodide({ indexURL: PYODIDE });
    py.FS.mkdirTree("/arena/coldtrail/detectors");
    py.FS.writeFile("/arena/coldtrail/__init__.py", "from .detector import Detector\n");
    py.FS.writeFile("/arena/coldtrail/detectors/__init__.py", "");
    for (const [n, text] of Object.entries(BOARD.lib)) py.FS.writeFile("/arena/coldtrail/" + n, text);
    for (const [n, text] of Object.entries(BOARD.sources)) py.FS.writeFile(`/arena/coldtrail/detectors/${n}.py`, text);
    py.runPython("import sys, json\nsys.path.insert(0, '/arena')\nfrom coldtrail.detector import load_all, ask");
    return py;
  }

  async function playPython(row, seed) {
    const old = foe;
    busy = true; draw();
    try {
      python = python || loadPython();
      const py = await python;
      const make = () => {
        py.globals.set("key", row.key);
        py.runPython("player = load_all()[key]()");
        const ask = py.runPython("lambda tx: ask(player, json.loads(tx))");
        return { score: (tx) => { try { return ask(JSON.stringify(tx)); } catch { throw new Error(`${row.name} crashed on that transfer. Pick another detector.`); } } };
      };
      busy = false;
      begin(seed, { key: row.key, name: row.name, make, tip: row.about });
      $("play").scrollIntoView();
    } catch {
      python = null; busy = false; foe = old; draw();
      $("route").textContent = `Couldn't load Python to run ${row.name}. Check your connection, or play a built-in AI.`;
      $("play").scrollIntoView();
    }
  }

  /* ---------- fixed parts ---------- */

  for (const a of document.querySelectorAll("[data-repo]")) a.href = REPO + a.dataset.repo;
  $("opponents").replaceChildren(...LEVELS.map((l) => { const b = el("button", { type: "button", textContent: l.name, onclick: () => { if (!busy) { begin(game.seed, l); save(); } } }); b.dataset.key = l.key; b.append(el("small", {}, l.hint[0], el("span", { textContent: l.hint[1] }))); return b; }));
  $("shares").replaceChildren(...[[.1, "10%"], [.25, "25%"], [.5, "Half"], [1, "All"]].map(([p, t]) => el("button", { type: "button", textContent: t, onclick: () => { share(p); drawMove(); } })));
  $("waits").replaceChildren(...E.WAITS.map((h) => el("button", { type: "button", textContent: h === 1 ? "1 hour" : `${h} hours`, onclick: () => { game.wait(h); save(); draw(); if (game.over) finish(); } })));
  $("slide").oninput = () => { share($("slide").value / 100); drawMove(); };
  $("amount").oninput = drawMove;
  $("amount").onchange = () => { const n = typed(); if (Number.isFinite(n)) $("amount").value = num(n); drawMove(); };
  $("again").onclick = () => { begin(game.seed); save(); $("play").scrollIntoView(); };
  $("fresh").onclick = () => { begin(Math.floor(Math.random() * 2 ** 32)); save(); $("play").scrollIntoView(); };
  $("copy").onclick = async () => {
    const squares = game.trail.map((t) => (t.blocked ? "🧊" : danger(t.score) > .75 ? "🟥" : danger(t.score) > .45 ? "🟧" : "🟦")).join("");
    const text = `Cold Trail vs ${foe.name}\n${num(game.cashed)} of 50,000 crumbs out\n${squares}\n${SITE}`;
    try { await navigator.clipboard.writeText(text); $("copy").textContent = "Copied"; } catch { $("lesson").textContent = text; $("lesson").style.whiteSpace = "pre-line"; $("copy").textContent = "Select and copy the text above"; }
  };

  $("signals").replaceChildren(...Object.entries(SIGNALS).flatMap(([k, [, text]]) => [el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: text }))]));

  $("board").replaceChildren(...BOARD.rows.map((r) => {
    const tactics = el("div", { className: "tactics" }, ...Object.entries(r.by_tactic).map(([t, v]) => { const bar = el("i"); bar.style.setProperty("--v", v * 100 + "%"); return el("span", { textContent: `${t} ${Math.round(v * 100)}%` }, bar); }));
    const level = LEVELS.find((l) => l.key === r.key);
    return el("article", { className: "entry" }, el("b", { textContent: r.score.toFixed(1) }),
      el("div", {}, el("h3", { textContent: r.name }), el("p", { textContent: `${r.about} By @${r.author}. Blocks ${(r.false_blocks * 100).toFixed(2)}% of honest transfers.` })), tactics,
      el("button", { type: "button", textContent: "Play it", onclick: () => { if (busy) return; if (level) { begin(game.seed, level); save(); $("play").scrollIntoView(); } else playPython(r, game.seed); } }));
  }));

  /* ---------- start, or pick up where the player left off ---------- */

  const old = keep.get("game"), level = LEVELS.find((l) => l.key === old?.key);
  begin(today(), LEVELS[0]);
  if (level && Array.isArray(old.moves) && old.moves.length) {
    try {
      begin(old.seed, level);
      for (const [kind, ...a] of old.moves) kind === "send" ? act(...a) : game.wait(...a);
      if (game.over) begin(today(), level);
      else { if (game.locked.has(from) || !game.accounts[from].balance) from = null; share(0.2); draw(); }
    } catch { begin(today(), LEVELS[0]); }
  }
  new ResizeObserver(() => { drawPlaces(); drawTracks(); }).observe($("field"));
}
