// Redraws the pictures: docs/card.png (link previews) and docs/demo.gif (README).
// Run: npm install --no-save @napi-rs/canvas && node tools/art.js    (the GIF also needs ffmpeg; set FFMPEG if it is not in /usr/bin)

const { createCanvas, GlobalFonts, Path2D } = require("@napi-rs/canvas");
const { execFileSync } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");

const DOCS = path.join(__dirname, "..", "docs");
Object.assign(globalThis, { Path2D, makeCanvas: createCanvas });
GlobalFonts.registerFromPath(path.join(DOCS, "fonts/familjen-grotesk.woff2"), "Familjen Grotesk");
GlobalFonts.registerFromPath(path.join(DOCS, "fonts/climate-crisis.woff2"), "Climate Crisis");
const E = require(path.join(DOCS, "engine.js")), S = require(path.join(DOCS, "scene.js")), C = require(path.join(DOCS, "charts.js"));
const TAU = globalThis.COLD_TRAIL_WEIGHTS.spike.tau, NAMES = { Loot: "The stash", Exit: "Way out" };

// One picture of a game. `run` is the walk in progress, if any.
function state(g, o = {}) {
  const hour = o.hour ?? g.hour, run = o.run || null, n = g.trail.length;
  const warm = (t, i) => (t.score / E.BLOCK_AT) * (run && i === n - 1 ? 1 : Math.exp(-Math.max(0, hour - t.hour - 1) / 10));
  const bal = o.balance || Object.fromEntries(Object.values(g.accounts).map((a) => [a.id, a.balance])), locked = o.locked || g.locked;
  return {
    hour, run, shut: o.shut ?? !g.gateOpen(hour), loot: bal.Loot / E.LOOT, out: (o.cashed ?? g.cashed) / E.LOOT, iced: locked.has("Loot") ? o.ice ?? 1 : 0,
    birds: Object.fromEntries(E.NAMES.map((id) => [id, { crumbs: bal[id] / E.LOOT, frozen: locked.has(id) ? o.ice ?? 1 : 0, heat: Math.max(0, ...g.trail.map((t, i) => (t.sender === id ? warm(t, i) : 0))) }])),
    trail: g.trail.map((t, i) => ({ from: t.sender, to: t.payee, blocked: t.blocked, heat: warm(t, i), show: run && i === n - 1 ? S.stride(run).show : 1 })),
    owl: { alarm: o.alarm ?? 0.2, look: o.look }, thermal: o.thermal || 0, slice: o.slice, puff: o.puff, still: false, dpr: o.dpr || 1, passing: false,
  };
}

function card() {
  const w = 1280, h = 640, c = createCanvas(w, h), x = c.getContext("2d"), g = new E.Game(7, new E.Spike());
  for (const m of [["Loot", "Magpie", 9000], 3, ["Loot", "Heron", 4000], 6, ["Loot", "Wren", 2000], 3, ["Magpie", "Exit", 1800], ["Heron", "Exit", 1200]]) { if (Array.isArray(m)) g.send(...m); else g.wait(m); }
  S.draw(x, w, h, state(g, { shut: false, hour: 18.4, thermal: 1, slice: [0.56, 0.44], alarm: 0.9, look: [w * 0.5, h * 0.9] }), 5200 * 3 + 1000);
  x.fillStyle = "#fff"; x.font = '92px "Climate Crisis"'; x.fillText("Cold Trail", 44, 118);
  const line = "Sneak stolen crumbs past the owl"; x.font = '600 27px "Familjen Grotesk"';
  const wide = x.measureText(line).width; x.fillStyle = "rgba(23,19,63,.82)"; x.beginPath(); x.roundRect(46, 140, wide + 36, 48, 14); x.fill(); x.fillStyle = "#fff"; x.fillText(line, 64, 173);
  fs.writeFileSync(path.join(DOCS, "card.png"), c.toBuffer("image/png"));
}

function demo() {
  const w = 960, h = 470, foot = 96, fps = 14, dir = fs.mkdtempSync(path.join(os.tmpdir(), "cold-trail-")), c = createCanvas(w, h + foot), x = c.getContext("2d");
  const g = new E.Game(7, new E.Spike()), at = S.spots(w, h);
  let frames = 0, look = [...at.Magpie], alarm = 0.15, thermal = 0;
  const still = () => ({ balance: Object.fromEntries(Object.values(g.accounts).map((a) => [a.id, a.balance])), cashed: g.cashed, locked: new Set(g.locked) });
  function shot(o, base) {
    const goal = o.run ? S.path(o.run, at, o.run.n).at(S.clamp(S.stride(o.run).go, 0.02, 0.95)) : at.Magpie;
    look = look.map((v, i) => S.lerp(v, goal[i], 0.3)); alarm = S.lerp(alarm, o.heat ?? 0.15, 0.25);
    x.setTransform(1, 0, 0, 1, 0, 0); S.draw(x, w, h, state(g, { ...base, ...o, look, alarm, thermal }), 1000 + frames * 1000 / fps);
    x.font = '600 15px "Familjen Grotesk"'; x.textAlign = "center";
    for (const id of Object.keys(at)) {
      const [px, py] = at[id], sum = id === "Exit" ? (g.gateOpen(o.hour ?? g.hour) ? `${base.cashed.toLocaleString("en-US")} out` : "Shut") : base.locked.has(id) ? "Frozen" : base.balance[id].toLocaleString("en-US"), name = NAMES[id] || id;
      const wide = Math.max(x.measureText(name).width, x.measureText(sum).width) + 20; x.fillStyle = "rgba(255,255,255,.94)"; x.beginPath(); x.roundRect(px - wide / 2, py + 4, wide, 38, 9); x.fill();
      x.fillStyle = "#17133f"; x.fillText(name, px, py + 20); x.fillStyle = "#57527f"; x.fillText(sum, px, py + 36);
    }
    x.textAlign = "left"; x.fillStyle = "#fff"; x.font = '58px "Climate Crisis"'; x.fillText("Cold Trail", 26, 74);
    x.save(); x.translate(0, h); x.beginPath(); x.rect(0, 0, w, foot); x.clip();
    C.trace(x, w, foot, { trail: o.run ? g.trail.slice(0, -1) : g.trail, hour: o.hour ?? g.hour, start: E.START_HOUR, hours: E.HOURS, limit: E.BLOCK_AT, shut: (h) => !g.gateOpen(h), spike: { make: () => new E.Spike(), tau: TAU }, empty: "" });
    x.restore();
    fs.writeFileSync(path.join(dir, String(frames++).padStart(4, "0") + ".png"), c.toBuffer("image/png"));
  }
  const hold = (n, o = {}) => { for (let i = 0; i < n; i++) shot(o, still()); };
  function send(from, to, amount) {
    const base = still(), hour = g.hour, t = g.send(from, to, amount), n = g.trail.filter((q) => q.sender === from && q.payee === to).length;
    const run = { who: from === "Loot" ? to : from, from, to, n, blocked: t.blocked, load: amount / E.LOOT }, N = 15;
    for (let i = 1; i <= N; i++) shot({ run: { ...run, p: i / N }, hour, heat: S.clamp(t.score / E.BLOCK_AT * i / N * 1.5) }, base);
    if (t.blocked) for (let i = 0; i < 6; i++) shot({ ice: i / 5, puff: { x: at[from][0], y: at[from][1], p: i / 6 }, heat: 1 }, still());
    else hold(3, { heat: t.score / E.BLOCK_AT });
  }
  function wait(hours) { const a = g.hour, base = still(); g.wait(hours); const N = 4 + hours; for (let i = 1; i <= N; i++) shot({ hour: a + hours * S.ease(i / N) }, base); }
  const sight = (to) => { for (let i = 1; i <= 7; i++) { thermal = to ? i / 7 : 1 - i / 7; hold(1); } };

  hold(6); send("Loot", "Wren", 8500); send("Wren", "Exit", 3400); wait(6); sight(true); send("Loot", "Heron", 7000); hold(6); sight(false);
  wait(3); send("Heron", "Exit", 4500); send("Loot", "Magpie", 14000); hold(18, { heat: 1 });
  const out = path.join(DOCS, "demo.gif");
  execFileSync(process.env.FFMPEG || "/usr/bin/ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "%04d.png"), "-vf", "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", out]);
  console.log(`${frames} frames, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB; scores ${g.trail.map((t) => t.score.toFixed(2)).join(" ")}`);
  fs.rmSync(dir, { recursive: true });
}

card();
if (process.argv[2] !== "card") demo();
