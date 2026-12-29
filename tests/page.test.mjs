// Plays the real page without a browser: the clock is moved by hand and nothing is drawn.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setImmediate as breathe } from "node:timers/promises";
import { JSDOM, VirtualConsole } from "jsdom";

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), "utf8");
const SCRIPTS = ["weights", "trees", "engine", "leaderboard", "scene", "charts", "app"];

// A pen that accepts every order and draws nothing.
const pen = () => new Proxy({}, { get: (own, k) => k in own ? own[k] : (k === "measureText" ? () => ({ width: 10 }) : () => pen()), set: (own, k, v) => { own[k] = v; return true; } });

function open({ hash = "", kept = {}, issues = null, clock = null, far = true } = {}) {
  const errors = [], talk = new VirtualConsole();
  talk.on("jsdomError", (e) => errors.push(e)); talk.on("error", (e) => errors.push(e));
  const { window } = new JSDOM(read("index.html").replace(/<script[^>]*src[^>]*><\/script>/g, ""), { runScripts: "outside-only", url: "https://cold.test/" + hash, virtualConsole: talk });
  let now = 0, frames = [], timers = [];
  if (clock) window.Date = class extends window.Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } };
  window.requestAnimationFrame = (f) => frames.push(f);
  window.setTimeout = (f, ms = 0) => timers.push([now + ms, f]);
  Object.defineProperty(window, "performance", { value: { now: () => now } });
  Object.defineProperty(window.document, "hidden", { get: () => false });
  window.matchMedia = () => ({ matches: false });
  window.Path2D = class { constructor() { return pen(); } };
  window.ResizeObserver = class { constructor(f) { this.f = f; } observe() { this.f(); } };
  window.IntersectionObserver = class { constructor(f) { this.f = f; } observe(n) { if (!far && n.id === "month") this.f([{ isIntersecting: true }], this); } disconnect() {} };
  window.fetch = async () => ({ ok: !!issues, json: async () => issues });
  window.HTMLCanvasElement.prototype.getContext = () => pen();
  window.HTMLElement.prototype.scrollIntoView = () => {};
  Object.defineProperty(window.HTMLElement.prototype, "clientWidth", { get: () => 1280 });
  Object.defineProperty(window.HTMLElement.prototype, "clientHeight", { get: () => 520 });
  const dialog = window.HTMLDialogElement.prototype;
  dialog.showModal = function () { this.setAttribute("open", ""); };
  dialog.close = function () { this.removeAttribute("open"); this.dispatchEvent(new window.Event("close")); };
  for (const [k, v] of Object.entries(kept)) window.localStorage.setItem("coldtrail." + k, JSON.stringify(v));
  for (const name of SCRIPTS) window.eval(read(name + ".js"));

  const $ = (s) => window.document.querySelector(s), text = (s) => $(s).textContent;
  return {
    window, $, text, errors,
    click(s) { const n = typeof s === "string" ? $(s) : s; assert.ok(n && !n.disabled, `${s} can be pressed`); n.click(); },
    submit(s) { $(s).dispatchEvent(new window.Event("submit", { cancelable: true, bubbles: true })); },
    async pass(ms) {
      for (const end = now + ms; now < end;) {
        now += 50;
        const due = timers.filter(([t]) => t <= now); timers = timers.filter(([t]) => t > now); due.forEach(([, f]) => f());
        const round = frames; frames = []; round.forEach((f) => f(now));
        await breathe();
      }
    },
  };
}
const bird = (name) => `.place[data-id=${name}]`;
const rest = (page, hours) => page.click([...page.window.document.querySelectorAll("#waits button")].find((b) => b.textContent === hours));
async function finish(page) { while (!page.text("#route").startsWith("Game over")) rest(page, "12 hours"); await page.pass(1000); }

test("anyone can play without agreeing to anything", () => {
  const page = open(), up = () => page.$("#welcome").hasAttribute("open"), before = page.text("#route");
  assert.ok(up()); assert.ok(!page.$("#welcome input"));
  assert.equal(page.$("#welcome .small a").getAttribute("href"), "terms.html");
  page.submit("#enter"); assert.ok(!up());
  page.click(bird("Heron")); assert.ok(!up()); assert.notEqual(page.text("#route"), before);
  const looked = open(); looked.click("#look"); assert.ok(!looked.$("#welcome").hasAttribute("open"));
  looked.click(looked.$(".entry button + button")); assert.ok(!looked.$("#welcome").hasAttribute("open"));   // Play it
  const linked = open({ hash: "#leaderboard" }); assert.ok(!linked.$("#welcome").hasAttribute("open"));
  linked.click("#watch"); assert.ok(!linked.$("#welcome").hasAttribute("open"));
  for (const p of [page, looked, linked]) { assert.equal(p.window.localStorage.getItem("coldtrail.posting"), null); assert.deepEqual(p.errors, []); }
});

test("posting a game asks for the terms first, and remembers the answer until they change", async () => {
  const page = open({ kept: { terms: "2026-12-29" } }), link = () => page.$("#donate").getAttribute("href");   // that tick was for playing
  page.submit("#enter"); await finish(page);
  const press = () => page.$("#donate").dispatchEvent(new page.window.MouseEvent("click", { cancelable: true, bubbles: true }));
  assert.ok(!page.$("#agree").checked); assert.equal(link(), "#agree");
  assert.equal(press(), false, "the link goes nowhere yet"); assert.match(page.text("#agreeFirst"), /Tick the box/);
  assert.equal(page.window.document.activeElement.id, "agree");
  page.click("#agree"); assert.equal(page.text("#agreeFirst"), ""); assert.match(link(), /issues\/new\?title=/);
  const agreed = JSON.parse(page.window.localStorage.getItem("coldtrail.posting"));
  page.click("#agree"); assert.equal(link(), "#agree");   // and it can be taken back
  assert.equal(JSON.parse(page.window.localStorage.getItem("coldtrail.posting")), null);
  const back = open({ kept: { posting: agreed } }); assert.ok(back.$("#agree").checked);
  await finish(back); assert.match(back.$("#donate").href, /issues\/new/);
  assert.ok(!open({ kept: { posting: "2020-01-01" } }).$("#agree").checked);
  assert.deepEqual([...page.errors, ...back.errors], []);
});

test("the welcome's instructions work when followed word for word", async () => {
  const page = open({ hash: "#leaderboard" }); page.window.location.hash = "";
  const send = async () => { assert.ok(!page.$("#send").disabled, page.text("#route")); page.submit("#move"); await page.pass(2500); };
  page.click(bird("Heron")); await send();   // 1. Load a bird. Tap one, then Send.
  while (/shut/i.test(page.text(bird("Exit")))) { rest(page, "1 hour"); await page.pass(900); }
  page.click(bird("Heron")); page.click(bird("Exit")); await send();   // 2. Tap that bird, then Way out, and Send again.
  const out = Number(page.text("#cashed").replace(",", "")); assert.ok(out > 0 || /frozen/.test(page.text("#verdict")));
  if (out > 0) {   // and round again, with the next bird
    page.click(bird("Kite")); assert.match(page.text("#route"), /^The stash sends to Kite/); await send();
    page.click(bird("Exit")); assert.match(page.text("#route"), /^(Kite|Heron) sends to Way out|shut/);
  }
  assert.deepEqual(page.errors, []);
});

test("a game can be played to the end, compared, and picked up again", async () => {
  const page = open();
  page.click(bird("Heron")); page.submit("#move"); await page.pass(2500);
  assert.match(page.text("#verdict"), /Slipped through|raised an eyebrow/);
  assert.match(page.text(bird("Heron")), /4,000/);
  await finish(page);
  assert.ok(!page.$("#ending").hidden); assert.match(page.text("#versus"), /scripted thieves/);
  assert.match(page.text("#daily"), /Done/);
  page.click("#agree");
  const game = JSON.parse(new URL(page.$("#donate").href).searchParams.get("body").match(/```json\s([\s\S]*?)```/)[1]);
  assert.equal(game.moves[0].join(), "send,Loot,Heron,4000");

  page.click("#expert");
  assert.equal(page.text("#watch"), "Stop watching");
  page.click("#watch");
  assert.ok(!page.$("#ending").hidden, "stopping brings the finished game back");
  assert.deepEqual(page.errors, []);
});

test("a friend's link opens their game, and a damaged one is refused", () => {
  const { ColdTrail: E, location } = open().window;
  const game = E.replay(777, new E.Spike(), [["send", "Loot", "Wren", 4000], ["wait", 12], ["wait", 12], ["wait", 12], ["wait", 12]]);
  assert.ok(location && game.over);
  const link = "#heist=" + [(777).toString(36), "spike", "0", "LW" + (4000).toString(36) + "-w12-w12-w12-w12"].join(".");
  assert.match(open({ hash: link }).text("#dareText"), /A friend got 0 crumbs past Spike/);
  const damaged = open({ hash: link.replace(".0.", ".zz.") });
  assert.ok(damaged.$("#dare").hidden); assert.match(damaged.text("#route"), /cut off/);
});

test("the players' board leaves out copies, near copies and hauls nobody made", async () => {
  const page = open(), { ColdTrail: E } = page.window;
  page.click(bird("Heron")); page.submit("#move"); await page.pass(2500);
  const { seed, key } = JSON.parse(page.window.localStorage.getItem("coldtrail.today"));
  const make = { spike: E.Spike, scorecard: E.Scorecard, flock: E.Flock, thicket: E.Thicket, rulebook: E.Rulebook }[key];
  const top = [...E.thieves(seed, () => new make())].sort((a, b) => b.cashed - a.cashed)[0].moves;
  const nudged = top.map((m) => m[0] === "send" && m[2] === "Exit" ? [...m.slice(0, 3), Math.max(1, m[3] - 1)] : [...m]);
  const own = [["send", "Loot", "Wren", 2000], ["wait", 6]];   // then out, as soon as today's gate is open
  while (!E.replay(seed, new make(), own).gateOpen()) own.push(["wait", 1]);
  own.push(["send", "Wren", "Exit", 900]);
  const post = (login, moves, more = {}) => ({ user: { login }, body: "```json\n" + JSON.stringify({ seed, detector: key, moves, ...more }) + "\n```" });
  const padded = [...own.flatMap((m) => m[1] === 6 ? [["wait", 3], ["wait", 3]] : [m]), ["send", "Wren", "Heron", 5]];   // the same game with nothing moves in it
  const issues = [post("padder", padded), post("late-copy", own.map((m) => m[0] === "send" ? [...m.slice(0, 3), m[3] + 1] : m)), post("honest", own, { cashed: 50000 }), post("nudger", nudged), post("copier", top), post("liar", [["send", "Loot", "Exit", 50000]]), post("odd", [["send", ["Loot"], "Wren", 9]])];
  page.window.fetch = async () => ({ ok: true, json: async () => issues });
  await finish(page); await page.pass(200);
  const names = [...page.window.document.querySelectorAll("#players li span")].map((n) => n.textContent);
  assert.deepEqual(names, ["honest"]);
  assert.match(page.text("#players"), /900/);
  assert.deepEqual(page.errors, []);
});

test("a daily heist that runs past midnight belongs to the day it began", async () => {
  const clock = { now: new Date(2027, 0, 5, 23, 55).getTime() }, page = open({ clock }), kept = (k) => JSON.parse(page.window.localStorage.getItem("coldtrail." + k));
  page.submit("#enter");
  assert.match(page.text("#daily"), /No. 9/);
  rest(page, "1 hour");
  clock.now = new Date(2027, 0, 6, 0, 10).getTime();
  await finish(page);
  assert.equal(kept("daily").last, 9); assert.match(page.text("#tomorrow"), /No. 9 done.*No. 10 is already open/);
  page.click("#agree"); assert.match(decodeURIComponent(page.$("#donate").href), /Heist No. 9/);
  page.click("#expert"); page.click("#watch");   // off to the best thief and back
  assert.ok(!page.$("#ending").hidden); assert.match(page.text("#tomorrow"), /No. 9 done/);
  page.click("#daily"); assert.match(page.text("#daily"), /No. 10.*One try/); assert.ok(!page.text("#route").startsWith("Game over"));
  await finish(page);
  assert.deepEqual([kept("daily").last, kept("daily").streak], [10, 2]); assert.deepEqual(page.errors, []);
});

test("the keyboard and screen readers can follow a game", async () => {
  const page = open(), chosen = () => [...page.window.document.querySelectorAll(".place[aria-pressed=true]")].map((b) => b.dataset.id);
  assert.match(page.text(bird("Kite")), /0 of /);   // before anything is pressed: the labels know the screen is wide
  page.submit("#enter");
  page.click(bird("Kite")); assert.deepEqual(chosen(), ["Loot", "Kite"]);
  const limit = /0 of ([\d,]+)$/.exec(page.text(bird("Kite")))[1];
  page.$("#amount").value = limit; page.$("#amount").dispatchEvent(new page.window.Event("input", { bubbles: true }));
  page.$("#send").focus(); page.submit("#move");
  assert.ok(page.$("#send").disabled);
  page.$("#send").blur();   // what browsers do to a button that is switched off
  await page.pass(3000);
  const now = page.window.document.activeElement;
  assert.ok(now !== page.window.document.body && !now.disabled);
  assert.ok(!chosen().includes("Kite") && !/can't carry/.test(page.text("#route")));   // full, so it is let go
  assert.deepEqual(page.errors, []);
});

test("a chart that cannot load says so", () => {
  const page = open({ far: false }), script = [...page.window.document.head.querySelectorAll("script")].at(-1);
  assert.match(script.src, /months\.js$/);
  script.onerror();
  assert.ok(page.$("#month").hidden && !page.$("#monthLost").hidden);
});
