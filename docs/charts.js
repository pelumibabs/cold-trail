// The two charts: the 48 hour trace under the game, and a whole month at the bank.
// Like scene.js, these only draw what they are given.
(function (root) {
  const { heat, rgb, clamp } = root.Scene || require("./scene.js");
  const FONT = '"Familjen Grotesk", "Trebuchet MS", sans-serif';
  const BIRD = { Loot: "#ffd27a", Magpie: "#5cc8f2", Heron: "#dbe6ff", Wren: "#f09a5c", Kite: "#ff6b52" };
  const clock = (h) => {
    h %= 24;
    if (h === 0) return "midnight";
    return h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`;
  };
  const hot = (score) => rgb(heat(score / 0.5));

  /**
   * Suspicion over the 48 hours. Every transfer is a stem. For Spike and Flock it also draws the charge on each
   * account's neuron between transfers, so you can watch it leak and fire.
   * o: { trail, hour, start, hours, limit, spike: a function that makes a detector with charges, or null }
   */
  function trace(c, w, h, o) {
    const small = w < 640, left = small ? 12 : 26, right = small ? 12 : 26, top = 14, foot = 24, H = h - top - foot, W = w - left - right;
    const X = (t) => left + (t - o.start) / o.hours * W, Y = (v) => top + H * (1 - clamp(v / 1.02));
    c.fillStyle = "#17133f"; c.fillRect(0, 0, w, h);
    c.font = `500 13px ${FONT}`; c.textBaseline = "alphabetic";
    for (let t = o.start; t < o.start + o.hours; t++) if (t % 24 < 6) { c.fillStyle = "#231c5c"; c.fillRect(X(t), 0, W / o.hours + 0.6, h); }
    c.textAlign = "center";
    for (let t = o.start; t <= o.start + o.hours; t += small ? 12 : 6) { const x = X(t); c.fillStyle = "#b9b4e6"; c.textAlign = t === o.start ? "left" : t === o.start + o.hours ? "right" : "center"; c.fillText(clock(t), x + (t === o.start ? 6 : 0), h - 7); }
    c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(X(o.hour), 0, w - X(o.hour), h);
    c.strokeStyle = "#ffffff"; c.globalAlpha = 0.65; c.setLineDash([5, 5]); c.lineWidth = 1; c.beginPath(); c.moveTo(left, Y(o.limit)); c.lineTo(w - right, Y(o.limit)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    c.textAlign = "right"; c.fillStyle = "#fff"; c.fillText("Freezes at 50%", w - right, Y(o.limit) - 6);

    if (o.shut) {
      // A bar under the strip for the hours when the gate is shut.
      c.fillStyle = "#ff8a7a"; c.font = `500 12px ${FONT}`; c.textAlign = "center";
      let t = o.start;
      while (t < o.start + o.hours) {
        if (!o.shut(t)) { t++; continue; }
        let end = t; while (end < o.start + o.hours && o.shut(end)) end++;
        c.fillRect(X(t), top + H + 1, X(end) - X(t), 4); if (X(end) - X(t) > 58 && (t + end) / 2 > o.hour + 1) c.fillText("Gate shut", X((t + end) / 2), top + H - 4);
        t = end;
      }
      c.font = `500 13px ${FONT}`;
    }

    if (o.spike) {
      // Replay the trail through a fresh set of neurons and draw each charge until it changes.
      const d = o.spike(), now = {}, line = (id, until) => {
        const [v, at] = now[id]; if (d.curve(v, 0) < 0.005) return;
        c.strokeStyle = BIRD[id]; c.lineWidth = 2; c.beginPath();
        for (let t = at; ; t = Math.min(until, t + 0.5)) { c.lineTo(X(t), Y(d.curve(v, t - at))); if (t >= until) break; }
        c.stroke();
      };
      c.lineJoin = "round";
      for (const t of o.trail) {
        const before = { ...d.charge }, score = d.score(t);
        for (const id of [t.sender, t.payee]) {
          if (!d.charge[id] || !BIRD[id] || d.charge[id] === before[id]) continue;
          if (now[id]) line(id, t.hour);
          const rise = id === t.sender ? score : d.curve(d.charge[id][0], 0), from = now[id] ? d.curve(now[id][0], t.hour - now[id][1]) : 0;
          c.strokeStyle = BIRD[id]; c.lineWidth = 2; c.beginPath(); c.moveTo(X(t.hour), Y(from)); c.lineTo(X(t.hour), Y(t.blocked && id === t.sender ? 1 : rise)); c.stroke();
          now[id] = d.charge[id];
        }
      }
      for (const id of Object.keys(now)) line(id, o.hour);
      let tx = left;
      if (o.trail.length) { c.textAlign = "left"; for (const id of Object.keys(now)) { const name = id === "Loot" ? "Stash" : id; c.fillStyle = BIRD[id]; c.fillText(name, tx, top + 6); tx += c.measureText(name).width + 14; } }
    }
    for (const t of o.trail) {
      const x = X(t.hour), y = Y(t.score), col = hot(t.score);
      if (!o.spike) { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.moveTo(x, Y(0)); c.lineTo(x, y); c.stroke(); }
      c.fillStyle = t.blocked ? "#fff" : col; c.beginPath(); c.arc(x, y, t.blocked ? 6 : 4.5, 0, 7); c.fill();
      if (t.blocked) { c.strokeStyle = "#8fd6ff"; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 9, 0, 7); c.stroke(); }
    }
    c.fillStyle = "#ff7a2b"; c.fillRect(X(o.hour) - 1.5, 0, 3, h);
    if (!o.trail.length) { c.textAlign = "left"; c.fillStyle = "#d8d4f7"; c.fillText(o.empty, X(o.hour) + 14, top + 6); }
  }

  /** Every transfer in one month. Height is suspicion. data: one entry of months.js. */
  function month(c, w, h, data, names, saved) {
    const small = w < 640, top = small ? 64 : 58, foot = 8, H = h - top - foot, Y = (v) => top + H * (1 - Math.pow(v, 0.72)), X = (q) => q / 2688 * w;
    c.clearRect(0, 0, w, h);
    names.forEach((n, i) => {
      const x = i * w / 4; if (i % 2) { c.fillStyle = "rgba(255,255,255,.045)"; c.fillRect(x, 0, w / 4, h); }
      c.textAlign = "left"; c.textBaseline = "alphabetic"; c.fillStyle = "#fff"; c.font = `600 ${small ? 15 : 19}px ${FONT}`; c.fillText(n, x + (small ? 6 : 12), 24);
      c.font = `500 ${small ? 13 : 15}px ${FONT}`; c.fillStyle = "#ffd04a"; c.fillText(small ? `${Math.round(saved[i] * 100)}%` : `${Math.round(saved[i] * 100)}% saved`, x + (small ? 6 : 12), 44);
    });
    const line = Y(0.5); c.fillStyle = "rgba(255,255,255,.75)"; for (let x = 0; x < w; x += 10) c.fillRect(x, line, 5, 1.5);
    const fraud = new Set(); let p = 0; for (const g of data.fraud) { p += g; fraud.add(p); }
    const late = []; let q = 0;
    for (let i = 0; i < data.dots.length; i += 2) {
      q += data.dots.charCodeAt(i) - 35; const lv = data.dots.charCodeAt(i + 1) - 35, x = X(q), y = Y((lv + ((i * 0.309) % 1)) / 57); // spread the dots across the step they were rounded to
      if (fraud.has(i / 2)) { late.push([x, y, lv >= 28]); continue; }
      if (lv >= 28) { c.fillStyle = "#8fd6ff"; c.fillRect(x - 1.7, y - 1.7, 3.4, 3.4); } else { c.fillStyle = "rgba(134,168,255,.62)"; c.fillRect(x - 1, y - 1, 2, 2); }
    }
    for (const [x, y, caught] of late) { c.fillStyle = caught ? "#ffd04a" : "#ff4f5e"; c.beginPath(); c.arc(x, y, small ? 3 : 4, 0, 7); c.fill(); if (caught) { c.fillStyle = "rgba(255,208,74,.22)"; c.beginPath(); c.arc(x, y, small ? 6 : 9, 0, 7); c.fill(); } }
  }

  const api = { trace, month, clock };
  root.Charts = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
