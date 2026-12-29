// Draws the snowfield on a 2D canvas: the sky, the birds, the owl and the trail, in daylight or as heat.
// It only reads the state it is given, so tools/art.js can draw the same pictures without a browser.
(function (root) {
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  const hex = (s) => [1, 3, 5].map((i) => Number.parseInt(s.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const noise = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const surface = (w, h) => { const c = root.document ? root.document.createElement("canvas") : root.makeCanvas(w, h); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

  // Suspicion as a colour: cold blue, ember, red.
  const HEAT = ["#8fc4f2", "#ffb03a", "#f0341f"].map(hex);
  const heat = (x) => { x = clamp(x); return x < 0.5 ? mix(HEAT[0], HEAT[1], x * 2) : mix(HEAT[1], HEAT[2], x * 2 - 1); };

  // The thermal camera's palette.
  const STOPS = [[0, "#0a0733"], [0.14, "#24107a"], [0.32, "#7d1b8f"], [0.52, "#dc3163"], [0.7, "#ff7a2b"], [0.87, "#ffd04a"], [1, "#fffce6"]].map(([p, c]) => [p, hex(c)]);
  const thermalColor = (x) => { let i = 1; while (i < STOPS.length - 1 && x > STOPS[i][0]) { i++; } const [p, a] = STOPS[i - 1], [q, b] = STOPS[i]; return mix(a, b, clamp((x - p) / (q - p))); };
  const LUT = Array.from({ length: 256 }, (_, i) => thermalColor(i / 255));

  // Colours of the day: sky top, middle and horizon, lit snow, snow in shade, far ridge, trees.
  const DAY = [
    [0, "#0d1142", "#22398a", "#4f78c4", "#8ea6e6", "#3d53a6", "#25357f", "#0f1747"],
    [5, "#0d1142", "#22398a", "#4f78c4", "#8ea6e6", "#3d53a6", "#25357f", "#0f1747"],
    [7, "#35399a", "#c4659e", "#ffc48c", "#ffe6e0", "#a593dc", "#7c62b6", "#352f70"],
    [10, "#2264c4", "#6fb0ee", "#ffe6c2", "#ffffff", "#b4cbf5", "#86a6e2", "#234483"],
    [15, "#1f5fc2", "#66adf0", "#dff2ff", "#ffffff", "#b4cff6", "#7ea2e0", "#21447f"],
    [18, "#37308c", "#d4537f", "#ffb063", "#ffe0cf", "#a381cf", "#6d449b", "#301e60"],
    [21, "#0d1142", "#22398a", "#4f78c4", "#8ea6e6", "#3d53a6", "#25357f", "#0f1747"],
    [24, "#0d1142", "#22398a", "#4f78c4", "#8ea6e6", "#3d53a6", "#25357f", "#0f1747"],
  ].map(([h, ...c]) => [h, c.map(hex)]);
  function light(hour) {
    const h = ((hour % 24) + 24) % 24;
    let i = 1; while (DAY[i][0] < h) i++;
    const [a, ca] = DAY[i - 1], [b, cb] = DAY[i], t = ease(clamp((h - a) / (b - a)));
    const [top, mid, low, snow, shade, ridge, tree] = ca.map((c, k) => mix(c, cb[k], t));
    const night = h < 5 || h > 21 ? 1 : h < 7 ? 1 - ease((h - 5) / 2) : h > 18 ? ease((h - 18) / 3) : 0;
    return { top, mid, low, snow, shade, ridge, tree, night, h };
  }

  const narrow = (w) => w <= 640;
  const horizon = (w, h) => h * (narrow(w) ? 0.33 : 0.42);
  // Where everyone stands, in pixels.
  function spots(w, h) {
    const at = narrow(w)
      ? { Loot: [0.5, 0.45], Magpie: [0.2, 0.6], Heron: [0.8, 0.6], Wren: [0.2, 0.81], Kite: [0.8, 0.81], Exit: [0.5, 0.88] }
      : { Loot: [0.1, 0.72], Magpie: [0.36, 0.59], Heron: [0.26, 0.885], Wren: [0.585, 0.59], Kite: [0.68, 0.885], Exit: [0.895, 0.76] };
    return Object.fromEntries(Object.entries(at).map(([k, [x, y]]) => [k, [x * w, y * h]]));
  }
  const size = (w, h, y) => clamp(Math.min(w * 0.095, h * 0.21), narrow(w) ? 72 : 80, 132) * lerp(0.82, 1.12, clamp((y - horizon(w, h)) / (h - horizon(w, h))));
  const owlAt = (w, h) => { const s = clamp(Math.min(w * 0.15, h * 0.34), 104, 210); return narrow(w) ? [w - s * 0.56, h * 0.16, s] : [w * 0.7, h * 0.235, s]; };

  /* ---------- sprites, drawn facing right in a 100 by 100 box with feet at y = 96 ---------- */

  const legs = (x1, x2, top, c = "#c98a2b") => [["stroke", `M${x1} ${top}V95M${x1 - 4} 96H${x1 + 6}M${x2} ${top}V95M${x2 - 4} 96H${x2 + 6}`, c, 2.6]];
  const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const eye = (x, y, r = 3.4) => [["fill", dot(x, y, r), "#fff"], ["fill", dot(x + r * 0.25, y, r * 0.62), "#15132b"]];
  const ART = {
    Magpie: [...legs(52, 62, 78, "#15132b"),
      ["fill", "M36 60L1 79Q-3 88 7 90L48 77Z", "#14255c"], ["fill", "M34 65L5 82L10 88L46 75Z", "#1f7f9e"],
      ["fill", "M29 60Q32 38 56 37Q82 37 83 58Q81 82 57 83Q35 82 29 60Z", "#15132b"],
      ["fill", "M45 74Q61 89 81 66Q79 54 68 57Q56 60 45 74Z", "#ffffff"],
      ["fill", "M24 64Q34 46 60 53Q57 73 34 77Q25 74 24 64Z", "#2358b8"], ["fill", "M30 70Q40 60 58 60Q53 73 36 76Z", "#2aa3c4"],
      ["fill", "M43 50Q55 42 64 52Q56 60 44 57Z", "#ffffff"],
      ["fill", dot(77, 33, 16), "#15132b"], ["fill", "M90 27Q101 29 105 36Q97 38 90 39Z", "#38345c"], ...eye(82, 30)],
    Heron: [["stroke", "M46 66V95M42 96H53M57 66V95M53 96H64", "#e09a2c", 3],
      ["fill", "M8 72Q22 34 62 42Q76 56 60 68Q36 80 8 72Z", "#8fa3c4"], ["fill", "M8 72Q20 50 52 50Q52 70 30 75Q16 76 8 72Z", "#4a5f8d"],
      ["fill", "M20 72Q32 60 52 58Q48 70 30 75Z", "#2f4171"],
      ["stroke", "M59 50Q82 44 68 29Q58 16 72 9", "#7d92b8", 13], ["fill", dot(74, 9, 10.5), "#7d92b8"],
      ["stroke", "M59 50Q82 44 68 29Q58 16 72 9", "#eef3fb", 10], ["stroke", "M62 53Q76 50 73 40", "#c7d3e8", 3],
      ["fill", dot(74, 9, 9), "#eef3fb"], ["fill", "M81 3L108 11L81 14Z", "#ffb03a"], ["fill", "M77 0Q60 -5 46 8Q61 4 73 7Z", "#1d2450"], ...eye(77, 8, 2.8)],
    Wren: [...legs(49, 60, 84, "#5b3420"),
      ["fill", "M27 60L6 27Q8 20 17 21L45 51Z", "#6e3b20"], ["fill", "M27 54L14 29L19 27L40 52Z", "#a35a30"],
      ["fill", dot(53, 64, 25), "#b7683a"], ["fill", "M40 82Q64 97 78 66Q64 58 50 67Q42 72 40 82Z", "#ffe3bf"],
      ["fill", "M29 62Q42 45 61 60Q51 80 34 76Q28 70 29 62Z", "#7b4424"], ["stroke", "M36 66L54 62M37 71L52 68", "#c98250", 2],
      ["fill", dot(70, 44, 16), "#b7683a"], ["fill", "M60 38Q72 29 86 38Q74 35 62 43Z", "#ffe3bf"], ["fill", "M84 42L101 41L85 49Z", "#4c2a1a"], ...eye(76, 44)],
    Kite: [...legs(51, 62, 78, "#ffb03a"),
      ["fill", "M37 62L-2 74L11 81L3 93L47 80Z", "#c3431f"], ["fill", "M33 68L10 79L16 83L44 77Z", "#8c2814"],
      ["fill", "M31 62Q32 35 58 33Q83 38 79 62Q70 84 47 81Q33 78 31 62Z", "#d9542a"],
      ["fill", "M27 62Q31 41 55 43Q63 62 33 87Q24 74 27 62Z", "#5d2118"], ["fill", "M32 66Q40 52 53 53Q53 66 35 80Z", "#8c3320"],
      ["fill", "M59 46Q75 51 74 66Q65 78 54 76Q65 62 59 46Z", "#ffb27a"],
      ["fill", dot(69, 28, 15.5), "#f7efe6"], ["fill", "M80 21Q98 21 93 39Q88 32 80 32Z", "#ffb03a"], ["fill", "M61 19Q71 13 82 20Q71 19 62 25Z", "#c9b8a4"], ...eye(74, 26, 3.6)],
  };
  const cache = new Map();
  const keep = (key, make, most = 90) => {
    if (cache.has(key)) return cache.get(key);
    if (cache.size > most) cache.clear();
    const v = make();
    cache.set(key, v);
    return v;
  };

  function paintArt(c, layers) {
    c.lineCap = c.lineJoin = "round";
    for (const [how, d, color, width] of layers) {
      const p = new root.Path2D(d);
      if (how === "fill") { c.fillStyle = color; c.fill(p); } else { c.strokeStyle = color; c.lineWidth = width; c.stroke(p); }
    }
  }
  // Each bird is drawn once per size and hour of light, then reused.
  function sprite(id, px, tint, mask) {
    px = Math.ceil(px);
    return keep(`${id}/${px}/${mask ? "m" : tint.key}`, () => {
      const s = surface(px * 1.24, px * 1.24), c = s.getContext("2d");
      c.scale(px / 100, px / 100); c.translate(12, 18);
      paintArt(c, ART[id]);
      c.globalCompositeOperation = "source-atop";
      c.fillStyle = mask ? "#fff" : rgb(tint.color, tint.amount);
      c.fillRect(-20, -20, 140, 140);
      return s;
    });
  }

  /* ---------- the still part of the picture ---------- */

  const peak = (x) => 1 - 2 * Math.abs(x - Math.floor(x) - 0.5);
  const ridge = (x, k, seed) => (peak(x * 0.62 * k + seed) * 0.62 + peak(x * 1.57 * k + seed * 2.3) * 0.32 + peak(x * 4.3 * k + seed * 4.1) * 0.13 + Math.sin(x * 3 * k + seed) * 0.12) * 1.5 - 0.6;
  function backdrop(w, h, L, q) {
    const s = surface(w * q, h * q), c = s.getContext("2d"), hz = horizon(w, h), step = 6;
    c.scale(s.width / w, s.height / h);
    let g = c.createLinearGradient(0, 0, 0, hz * 1.05);
    g.addColorStop(0, rgb(L.top)); g.addColorStop(0.58, rgb(L.mid)); g.addColorStop(1, rgb(L.low));
    c.fillStyle = g; c.fillRect(0, 0, w, h);

    if (L.night > 0.02) {
      for (let i = 0; i < 150; i++) { const y = noise(i + 300) * hz * 0.8; c.fillStyle = `rgba(255,255,255,${L.night * (0.25 + 0.7 * noise(i + 50))})`; const r = noise(i + 9) > 0.93 ? 1.7 : 0.9; c.fillRect(noise(i) * w, y, r, r); }
      c.save(); c.globalCompositeOperation = "lighter";
      for (const [base, tall, col, seed] of [[0.62, 0.5, [40, 235, 170], 1.3], [0.48, 0.42, [70, 150, 255], 3.1], [0.7, 0.34, [190, 80, 230], 5.2]])
        for (let x = 0; x < w; x += 3) {
          const u = x / w, y = hz * (base + 0.13 * Math.sin(u * 5 + seed) + 0.05 * Math.sin(u * 13 + seed * 3)), t = hz * tall * (0.6 + 0.4 * Math.sin(u * 23 + seed * 5) * Math.sin(u * 7 + seed));
          const a = L.night * 0.46 * clamp(Math.sin(u * Math.PI) * 1.3) * (0.55 + 0.45 * Math.sin(u * 9 + seed * 2));
          const v = c.createLinearGradient(0, y - t, 0, y); v.addColorStop(0, rgb(col, 0)); v.addColorStop(0.8, rgb(col, a)); v.addColorStop(1, rgb(col, 0));
          c.fillStyle = v; c.fillRect(x, y - t, 3, t);
        }
      c.restore();
    }
    // Sun by day, moon by night.
    const day = clamp((L.h - 6) / 13), sx = w * lerp(0.2, 0.62, day), sy = hz * (0.86 - 0.62 * Math.sin(day * Math.PI));
    if (L.night < 0.6) { const r = h * 0.34; g = c.createRadialGradient(sx, sy, 0, sx, sy, r); g.addColorStop(0, `rgba(255,250,225,${0.95 * (1 - L.night)})`); g.addColorStop(0.11, `rgba(255,240,200,${0.8 * (1 - L.night)})`); g.addColorStop(0.16, `rgba(255,225,170,${0.32 * (1 - L.night)})`); g.addColorStop(1, "rgba(255,220,170,0)"); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    else { c.fillStyle = `rgba(240,245,255,${L.night})`; c.beginPath(); c.arc(w * 0.55, hz * 0.3, h * 0.032, 0, TAU); c.fill(); c.fillStyle = rgb(mix(L.top, L.mid, 0.4), 1); c.beginPath(); c.arc(w * 0.55 + h * 0.014, hz * 0.3 - h * 0.006, h * 0.027, 0, TAU); c.fill(); }

    // Two mountain ridges with lit snow on their left faces.
    for (const [base, amp, k, seed, color] of [[0.72, 0.26, 1.1, 2.2, mix(L.ridge, L.mid, 0.5)], [0.88, 0.2, 1.7, 5.9, L.ridge]]) {
      const top = (x) => hz * base - (0.45 + ridge(x / w * 3, k, seed)) * hz * amp;
      c.beginPath(); c.moveTo(0, hz + 40);
      for (let x = 0; x <= w + step; x += step) c.lineTo(x, top(x));
      c.lineTo(w + step, hz + 40); c.closePath(); c.fillStyle = rgb(color); c.fill();
      // Snow lies deeper on the higher peaks, with a ragged lower edge.
      const deep = (x) => Math.max(0, hz * (base - 0.42 * amp) - top(x)) * (0.62 + 0.3 * peak(x / hz * 9 * k + seed) + 0.12 * peak(x / hz * 23));
      c.beginPath(); c.moveTo(0, top(0)); for (let x = 0; x <= w + step; x += 3) { c.lineTo(x, top(x)); } for (let x = w + step; x >= 0; x -= 3) { c.lineTo(x, top(x) + deep(x)); } c.closePath(); c.fillStyle = rgb(mix(L.snow, L.mid, 0.12), 0.9); c.fill();
      // The side facing away from the light is in shade.
      c.fillStyle = rgb(mix(mix(L.shade, L.ridge, 0.35), L.snow, 0.2));
      for (let x = 0; x < w; x += 3) if (top(x + 3) > top(x)) { const d = deep(x); if (d > 1) c.fillRect(x, top(x), 3, d); }
    }
    // Snow.
    g = c.createLinearGradient(0, hz * 0.95, 0, h); g.addColorStop(0, rgb(mix(L.shade, L.low, 0.3))); g.addColorStop(0.3, rgb(mix(L.snow, L.shade, 0.35))); g.addColorStop(1, rgb(L.snow));
    c.fillStyle = g; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w + step; x += step) { c.lineTo(x, hz + Math.sin(x / w * 5 + 1) * hz * 0.025); } c.lineTo(w + step, h); c.fill();
    for (let i = 0; i < 6; i++) {
      const y0 = lerp(hz * 1.1, h, (i + 0.4) / 6), a = lerp(8, 30, i / 6) * h / 560, f = 2.2 + noise(i) * 2.2, p = i * 2.3, y = (x) => y0 + Math.sin(x / w * f + p) * a + Math.sin(x / w * f * 2.7 + p) * a * 0.3;
      const v = c.createLinearGradient(0, y0 - a, 0, y0 + a * 3.4); v.addColorStop(0, rgb(L.shade, 0.5)); v.addColorStop(0.35, rgb(L.shade, 0.2)); v.addColorStop(1, rgb(L.shade, 0));
      c.fillStyle = v; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w + step; x += step) { c.lineTo(x, y(x)); } c.lineTo(w + step, h); c.fill();
    }
    // Pines, and their long shadows.
    const slant = lerp(1.5, -1.5, day) * (1 - L.night * 0.6), pines = Math.round(w / 17);
    for (let i = 0; i < pines; i++) {
      const u = (i + noise(i + 70) * 0.9) / pines, gap = Math.abs(u - 0.47); if (gap < 0.12 && noise(i) < 0.75) continue;
      const tall = hz * lerp(0.13, 0.3, noise(i + 20)) * lerp(0.7, 1.35, clamp(gap * 2)), x = u * w, y = hz * lerp(0.99, 1.07, noise(i + 40));
      c.fillStyle = rgb(L.shade, 0.55); c.beginPath(); c.moveTo(x - tall * 0.16, y); c.lineTo(x + tall * slant, y + tall * 0.42); c.lineTo(x + tall * 0.16, y); c.fill();
      c.fillStyle = rgb(mix(L.tree, L.ridge, 0.35 * noise(i + 5))); c.beginPath();
      for (let k = 0; k < 4; k++) { const ty = y - tall * (1 - k * 0.2), tw = tall * (0.1 + k * 0.065); c.moveTo(x, ty); c.lineTo(x + tw, ty + tall * 0.36); c.lineTo(x - tw, ty + tall * 0.36); }
      c.fill();
      c.fillStyle = rgb(L.snow, 0.8); c.beginPath();
      for (let k = 0; k < 3; k++) { const ty = y - tall * (1 - k * 0.2), tw = tall * (0.07 + k * 0.05); c.moveTo(x, ty); c.lineTo(x - tw, ty + tall * 0.25); c.lineTo(x - tw * 0.15, ty + tall * 0.17); }
      c.fill();
    }
    return s;
  }

  /* ---------- the trail ---------- */

  function path(t, at, n) {
    const [x1, y1] = at[t.from], [x2, y2] = at[t.to], dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const bend = (n % 2 ? 1 : -1) * (10 + 14 * (n >> 1)) * 2, cx = (x1 + x2) / 2 - dy / len * bend, cy = (y1 + y2) / 2 + dx / len * bend * 0.6;
    return { len, at: (d) => { const u = 1 - d; return [u * u * x1 + 2 * u * d * cx + d * d * x2, u * u * y1 + 2 * u * d * cy + d * d * y2, Math.atan2(2 * u * (cy - y1) + 2 * d * (y2 - cy), 2 * u * (cx - x1) + 2 * d * (x2 - cx))]; } };
  }
  function eachPrint(trail, at, w, h, fn) {
    const seen = {};
    for (const t of trail) {
      const key = t.from + t.to, n = seen[key] = (seen[key] || 0) + 1, p = path(t, at, n), a = 50 / p.len, b = 1 - (t.blocked ? 0.45 : 0.17), gap = 19 / p.len;
      for (let d = a, i = 0; d < Math.min(b, lerp(a, b, t.show ?? 1)); d += gap, i++) {
        const [x, y, ang] = p.at(d), k = size(w, h, y) / 105, side = (i % 2 ? 5 : -5) * k;
        fn(x - Math.sin(ang) * side, y + Math.cos(ang) * side * 0.6, ang, k, t);
      }
    }
  }
  const TOES = "M-7 0H7M0 0L7 -5.5M0 0L7 5.5";

  /* ---------- small pieces ---------- */

  function glow(c, x, y, r, color, a) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgb(color, a)); g.addColorStop(1, rgb(color, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
  function crumbs(c, x, y, px, share, L) {
    if (share <= 0) return;
    const n = Math.max(1, Math.round(Math.sqrt(share) * 34)), wide = px * (0.12 + 0.42 * Math.sqrt(share));
    if (L) { c.save(); c.globalCompositeOperation = "lighter"; glow(c, x, y - wide * 0.2, wide * 1.9, [255, 150, 40], 0.12 + 0.3 * L.night); c.restore(); }
    for (let i = 0; i < n; i++) {
      const row = Math.pow((i + 0.5) / n, 0.6), dx = (noise(i + 1) - 0.5) * 2 * wide * (0.12 + 0.88 * row), dy = -(1 - row) * wide * 0.62 + noise(i + 33) * px * 0.035, r = px * (0.035 + 0.025 * noise(i + 60));
      c.fillStyle = ["#ffb03a", "#ff8f2b", "#ffd27a", "#e8761d"][i % 4]; c.beginPath(); c.ellipse(x + dx, y + dy, r * 1.15, r, noise(i) * 3, 0, TAU); c.fill();
    }
  }
  function den(c, x, y, px, L) {
    c.save(); c.translate(x, y); c.scale(px / 100, px / 100);
    c.fillStyle = rgb(L.shade); c.fill(new root.Path2D("M-82 4Q-66 -62 0 -66Q68 -62 84 4Q0 22 -82 4Z"));
    c.fillStyle = rgb(L.snow); c.fill(new root.Path2D("M-78 -2Q-62 -66 0 -72Q62 -66 78 -2Q60 -34 34 -40Q0 -50 -34 -36Q-62 -26 -78 -2Z"));
    c.fillStyle = "#2a1636"; c.fill(new root.Path2D("M-46 6Q-44 -38 0 -40Q44 -38 46 6Q0 16 -46 6Z"));
    c.restore();
  }
  function gate(c, x, y, px, L, shut) {
    c.save(); c.translate(x, y); c.scale(px / 100, px / 100);
    c.strokeStyle = "#7a3f22"; c.lineWidth = 9; c.lineCap = "round"; c.stroke(new root.Path2D("M-44 4V-74M44 4V-74M-56 -76H56"));
    c.strokeStyle = "#a75c31"; c.lineWidth = 3; c.stroke(new root.Path2D("M-46 2V-72M42 2V-72"));
    c.fillStyle = rgb(L.snow); c.fill(new root.Path2D("M-62 -78Q-30 -92 0 -88Q34 -92 62 -78Q0 -82 -62 -78Z"));
    c.strokeStyle = "#7a3f22"; c.lineWidth = 2; c.stroke(new root.Path2D("M0 -74V-60"));
    c.fillStyle = "#ffcf6a"; c.fill(new root.Path2D("M-9 -60H9L7 -40H-7Z")); c.fillStyle = "#7a3f22"; c.fill(new root.Path2D("M-11 -63H11V-58H-11ZM-8 -40H8V-37H-8Z"));
    if (shut) { // planks across the way, and the lantern is out
      c.lineCap = "round"; for (const [d, col, wide] of [["M-42 -8L42 -46M-42 -46L42 -8M-46 -27H46", "#5e2f1a", 11], ["M-42 -10L42 -48M-42 -48L42 -10M-46 -29H46", "#b5683a", 6]]) { c.strokeStyle = col; c.lineWidth = wide; c.stroke(new root.Path2D(d)); }
      c.fillStyle = "#4a3b52"; c.fill(new root.Path2D("M-9 -60H9L7 -40H-7Z"));
    } else { c.globalCompositeOperation = "lighter"; glow(c, 0, -50, 70, [255, 180, 80], 0.25 + 0.4 * L.night); }
    c.restore();
  }
  const BLOCK = "M-50 6L-56 -72L-30 -104L34 -108L58 -80L52 8L0 14Z";
  function ice(c, x, y, px, k) {
    if (k <= 0) return;
    c.save(); c.translate(x, y); c.scale(px / 100, px / 100 * lerp(0.4, 1, ease(clamp(k)))); c.globalAlpha = clamp(k * 1.4);
    c.fillStyle = "rgba(150,215,255,.62)"; c.fill(new root.Path2D(BLOCK));
    c.fillStyle = "rgba(255,255,255,.55)"; c.fill(new root.Path2D("M-50 6L-56 -72L-30 -104L-34 -60L-26 9ZM34 -108L58 -80L36 -66L8 -106Z"));
    c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke(new root.Path2D("M-34 -60L36 -66L58 -80M36 -66L30 10M-10 -30L6 -44L2 -58M6 -44L20 -40"));
    c.restore();
  }

  function owl(c, x, y, px, o, L, t) {
    const hot = clamp(o.alarm), col = heat(hot), k = px / 100, blink = o.still ? 0 : clamp(1 - Math.abs(((t / 1000 + 1.4) % 5.2) - 5) * 9);
    c.save(); c.translate(x, y); c.scale(k, k);
    c.lineCap = "round"; c.strokeStyle = rgb(mix(L.tree, [90, 60, 60], 0.35)); c.lineWidth = 9; c.stroke(new root.Path2D("M" + (o.reach || 400) + " 78Q120 62 60 64Q-20 66 -78 52")); c.lineWidth = 5; c.stroke(new root.Path2D("M-34 58Q-56 40 -60 24M96 64Q112 44 132 40"));
    c.strokeStyle = rgb(L.snow); c.lineWidth = 4; c.stroke(new root.Path2D("M" + (o.reach || 400) + " 73Q120 57 60 59M-30 56Q-56 52 -76 48"));
    const body = mix([255, 255, 255], L.shade, 0.12 + 0.2 * L.night), under = mix([205, 214, 240], L.shade, 0.35);
    c.fillStyle = rgb(under); c.fill(new root.Path2D("M-40 -8Q-50 44 -22 66Q0 76 22 66Q50 44 40 -8Z"));
    c.fillStyle = rgb(body); c.fill(new root.Path2D("M-40 -10Q-46 36 -14 60Q22 66 36 30Q42 8 38 -12Z"));
    c.strokeStyle = rgb([84, 92, 140], 0.75); c.lineWidth = 2.6;
    for (let r = 0; r < 4; r++) for (let i = 0; i < 5 - (r > 2 ? 1 : 0); i++) { const px2 = -24 + i * 12 + (r % 2) * 5, py = 14 + r * 11; c.beginPath(); c.moveTo(px2 - 3, py); c.quadraticCurveTo(px2, py + 4, px2 + 3, py); c.stroke(); }
    c.fillStyle = "#3b3560"; c.fill(new root.Path2D("M-18 62q4 9 8 0q4 9 8 0ZM6 62q4 9 8 0q4 9 8 0Z"));
    // The head turns a little toward what it watches.
    const a = Math.atan2(o.look[1] - y, o.look[0] - x), hx = Math.cos(a) * 4, hy = Math.sin(a) * 3;
    c.translate(hx, hy);
    c.fillStyle = rgb(body); c.fill(new root.Path2D("M-48 -18Q-52 -62 0 -66Q52 -62 48 -18Q40 12 0 14Q-40 12 -48 -18Z"));
    c.fillStyle = rgb(mix(under, [255, 255, 255], 0.25)); c.fill(new root.Path2D("M0 -40Q-22 -56 -40 -38Q-50 -12 -24 4Q-8 8 0 -4Q8 8 24 4Q50 -12 40 -38Q22 -56 0 -40Z"));
    c.save(); c.globalCompositeOperation = "lighter"; for (const s of [-1, 1]) { glow(c, s * 21, -20, 24 + 20 * hot, col, 0.35 + 0.5 * hot); } c.restore();
    for (const s of [-1, 1]) {
      c.save(); c.translate(s * 21, -20); c.scale(1, 1 - 0.92 * blink);
      c.fillStyle = "#1a1640"; c.beginPath(); c.arc(0, 0, 17.5, 0, TAU); c.fill();
      const g = c.createRadialGradient(0, 0, 3, 0, 0, 15.5); g.addColorStop(0, rgb(mix(col, [255, 255, 255], 0.55))); g.addColorStop(1, rgb(col)); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 15.5, 0, TAU); c.fill();
      const pr = lerp(8.5, 4.6, hot), ex = Math.cos(a) * 5.4, ey = Math.sin(a) * 5.4; c.fillStyle = "#120f2e"; c.beginPath(); c.arc(ex, ey, pr, 0, TAU); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(ex - 2.8, ey - 3.2, 2.2, 0, TAU); c.fill();
      c.restore();
      c.strokeStyle = rgb([70, 72, 120]); c.lineWidth = 5; c.beginPath(); c.moveTo(s * 7, -35 + hot * 7); c.quadraticCurveTo(s * 22, -44 + hot * 3, s * 41, -44 - hot * 3); c.stroke();
    }
    c.fillStyle = "#3b3560"; c.fill(new root.Path2D("M-6 -12Q0 -17 6 -12Q4 2 0 5Q-4 2 -6 -12Z"));
    c.restore();
  }

  function snowfall(c, w, h, t, L) {
    c.fillStyle = "#fff";
    for (let i = 0; i < Math.round(w / 15); i++) {
      const z = 0.4 + noise(i + 4) * 0.9, y = (noise(i) * h + t * 0.022 * z) % h, x = (noise(i + 90) * w + Math.sin(t / 1900 + i) * 14 + t * 0.006 * z) % w;
      c.globalAlpha = (0.35 + 0.45 * L.night) * z; c.beginPath(); c.arc(x, y, z * 1.5, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }

  /* ---------- the whole picture ---------- */

  const flip = (id, at) => at[id][0] > (at.Exit[0] + at.Loot[0]) / 2 + 1 && at.Exit[0] <= at.Loot[0] + 1;

  // Where the courier is along the path (0 sender, 1 receiver), whether it is heading back, and how much trail shows.
  function stride(r) {
    const p = clamp(r.p);
    if (r.who !== r.from) return p < 0.45 ? { go: 1 - p / 0.45, back: true, show: 0 } : { go: (p - 0.45) / 0.55, back: false, show: (p - 0.45) / 0.55, loaded: !r.blocked };
    if (r.blocked) return { go: 0.56 * Math.sin(Math.PI * p), back: p > 0.5, show: Math.min(1, p * 2), loaded: p < 0.5 };
    return p < 0.62 ? { go: p / 0.62, back: false, show: p / 0.62, loaded: true } : { go: 1 - (p - 0.62) / 0.38, back: true, show: 1 };
  }

  // Everyone that isn't scenery, back to front: [id, x, y, height in pixels, hop, facing left].
  function cast(s, at, w, h, t) {
    const out = [];
    for (const id of Object.keys(ART)) {
      let [x, y] = at[id], left = flip(id, at), hop = s.still || s.birds[id].frozen > 0 ? 0 : Math.max(0, Math.sin(t / 420 + id.length * 2)) * 1.6;
      if (s.run?.who === id) {
        const { go, back } = stride(s.run), p = path(s.run, at, s.run.n), [px, py] = p.at(clamp(go, 0.02, 0.95)), [nx] = p.at(clamp(go + 0.03));
        left = (nx - px) * (back ? -1 : 1) < 0; x = px; y = py; hop = Math.abs(Math.sin(s.run.p * Math.PI * 9)) * 12;
      }
      out.push([id, x, y, size(w, h, y), hop, left]);
    }
    return out.sort((a, b) => a[2] - b[2]);
  }

  function heatMap(s, at, w, h, t, people) {
    const q = s.still || s.slice ? 1.25 : 2.5, W = Math.ceil(w / q), H = Math.ceil(h / q), c0 = keep("heat", () => ({}));
    if (c0.W !== W || c0.H !== H) { c0.W = W; c0.H = H; c0.s = surface(W, H); c0.c = c0.s.getContext("2d", { willReadFrequently: true }); }
    const c = c0.c, hz = horizon(w, h), white = [255, 255, 255];
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
    let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#020202"); g.addColorStop(hz / h, "#161616"); g.addColorStop(hz / h + 0.01, "#262626"); g.addColorStop(1, "#141414");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.scale(1 / q, 1 / q);
    c.drawImage(keep(`ridge${W}/${H}`, () => backdropHeat(w, h, hz, q)), 0, 0, w, h);
    c.globalCompositeOperation = "lighter";
    eachPrint(s.trail, at, w, h, (x, y, ang, k, tr) => { glow(c, x, y, (12 + 26 * tr.heat) * k, white, 0.06 + 0.27 * clamp(tr.heat)); });
    const [lx, ly] = at.Loot, ls = size(w, h, ly); glow(c, lx, ly - ls * 0.15, ls * 0.8, white, 0.16 + 0.5 * Math.sqrt(s.loot)); if (s.out) glow(c, at.Exit[0], at.Exit[1], ls * 0.6, white, 0.5 * Math.sqrt(s.out));
    glow(c, at.Exit[0], at.Exit[1] - ls * 0.5, ls * 0.4, white, 0.55);
    for (const [id, x, y, px, hop, left] of people) {
      const b = s.birds[id], m = sprite(id, px, null, true), warm = lerp(0.42 + 0.5 * clamp(b.heat), 0, clamp(b.frozen));
      if (b.frozen > 0) { c.globalCompositeOperation = "source-over"; c.fillStyle = `rgba(0,0,0,${0.85 * b.frozen})`; c.save(); c.translate(x, y); c.scale(px / 100, px / 100); c.fill(new root.Path2D(BLOCK)); c.restore(); c.globalCompositeOperation = "lighter"; }
      else glow(c, x, y - px * 0.45, px * (0.7 + 0.5 * b.heat), white, 0.1 + 0.3 * b.heat);
      c.globalAlpha = Math.max(0.03, warm); place(c, m, x, y - hop, px, left); c.globalAlpha = 1;
      if (b.frozen <= 0) glow(c, x + (left ? -4 : 4), y - hop - px * 0.42, px * 0.32, white, 0.35);
    }
    const [ox, oy, os] = owlAt(w, h); c.save(); c.translate(ox, oy); c.scale(os / 100, os / 100); c.globalCompositeOperation = "source-over"; c.fillStyle = "rgb(112,112,112)"; c.fill(new root.Path2D("M-48 -18Q-52 -62 0 -66Q52 -62 48 -18Q46 -8 41 -2Q48 46 22 66Q0 76 -22 66Q-48 46 -41 -2Q-46 -8 -48 -18Z")); c.restore(); glow(c, ox, oy, os * 0.7, white, 0.22); for (const e of [-1, 1]) glow(c, ox + e * os * 0.21, oy - os * 0.2, os * 0.24, white, 0.8);
    const im = c.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const p = LUT[d[i]]; d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.putImageData(im, 0, 0);
    return c0.s;
  }
  function backdropHeat(w, h, hz, q) {
    const s = surface(w / q, h / q), c = s.getContext("2d"); c.scale(1 / q, 1 / q);
    for (const [base, amp, k, seed, v] of [[0.72, 0.26, 1.1, 2.2, 14], [0.88, 0.2, 1.7, 5.9, 24]]) { c.fillStyle = `rgb(${v},${v},${v})`; c.beginPath(); c.moveTo(0, hz + 6); for (let x = 0; x <= w + 6; x += 6) { c.lineTo(x, hz * base - (0.45 + ridge(x / w * 3, k, seed)) * hz * amp); } c.lineTo(w + 6, hz + 6); c.fill(); }
    for (let i = 0; i < 6; i++) { const y0 = lerp(hz * 1.1, h, (i + 0.4) / 6); c.strokeStyle = "rgba(255,255,255,.05)"; c.lineWidth = 9; c.beginPath(); for (let x = 0; x <= w; x += 8) { c.lineTo(x, y0 + Math.sin(x / w * (2.2 + noise(i) * 2.2) + i * 2.3) * 16); } c.stroke(); }
    return s;
  }
  function place(c, img, x, y, px, left) { c.save(); c.translate(x, y); if (left) { c.scale(-1, 1); } c.drawImage(img, -px * 0.62, -px * 1.14, px * 1.24, px * 1.24); c.restore(); }

  /**
   * state: { hour, loot, out (shares of the crumbs), birds: { id: { crumbs, frozen, heat } }, trail: [{ from, to, heat, blocked, show }],
   *          run: { who, from, to, n, p, load, blocked }, aim: [from, to], owl: { alarm, look }, thermal: 0 to 1, slice: [top, bottom],
 *          iced (the stash is frozen), shut (the gate is), puff: { x, y, p }, passing (time is moving), still (no idle motion), dpr }
   */
  function draw(c, w, h, s, t = 0) {
    const at = spots(w, h), L = light(s.hour), people = cast(s, at, w, h, t), dpr = s.dpr || 1;
    const tint = { key: Math.round(L.h * 2), color: mix(L.shade, L.top, 0.3), amount: 0.08 + 0.26 * L.night };
    const [ox, oy, os] = owlAt(w, h), look = s.owl.look || at.Magpie;
    c.save();
    if (s.thermal < 1 || s.slice) {
      // While time is passing, blend rough backdrops an hour apart. At rest, draw one sharp one.
      const sky = (hour, q) => keep(`bg/${w}/${h}/${q}/${hour}`, () => backdrop(w, h, light(hour), q));
      if (s.passing) { const a = Math.floor(L.h), k = L.h - a; c.drawImage(sky(a, 0.5), 0, 0, w, h); if (k > 0.02) { c.globalAlpha = k; c.drawImage(sky((a + 1) % 24, 0.5), 0, 0, w, h); c.globalAlpha = 1; } }
      else c.drawImage(sky(L.h, dpr), 0, 0, w, h);
      // Prints: pressed into the snow, and glowing while they are warm.
      c.lineCap = "round"; const toes = new root.Path2D(TOES);
      eachPrint(s.trail, at, w, h, (x, y, ang, k, tr) => {
        const hot = clamp(tr.heat), col = heat(hot);
        if (hot > 0.12) glow(c, x, y, (9 + 15 * hot) * k, col, 0.5 * hot);
        c.save(); c.translate(x, y); c.scale(1, 0.72); c.rotate(ang); c.scale(k, k);
        c.lineWidth = 3.6; c.strokeStyle = rgb(mix(L.shade, L.ridge, 0.55), 0.85); c.translate(0.6, 1.2); c.stroke(toes);
        c.lineWidth = 2.5; c.strokeStyle = rgb(mix(mix(L.ridge, L.shade, 0.5), col, clamp(0.15 + hot * 2))); c.translate(-0.6, -1.2); c.stroke(toes); c.restore();
      });
      const [lx, ly] = at.Loot, ls = size(w, h, ly) * 1.12, [ex, ey] = at.Exit, es = size(w, h, ey) * 1.08;
      const things = [[ly, () => { den(c, lx, ly, ls, L); crumbs(c, lx, ly + ls * 0.03, ls, s.loot, L); ice(c, lx, ly, ls * 1.25, s.iced || 0); }], [ey, () => { gate(c, ex, ey, es, L, s.shut); crumbs(c, ex, ey + es * 0.1, es, s.out, L); }],
        ...people.map(([id, x, y, px, hop, left]) => [y, () => {
          const b = s.birds[id], dir = left ? -1 : 1;
          c.fillStyle = rgb(mix(L.shade, L.ridge, 0.4), 0.55); c.beginPath(); c.ellipse(x + px * 0.05, y - 1, px * (0.36 - hop * 0.004), px * 0.075, 0, 0, TAU); c.fill();
          place(c, sprite(id, Math.ceil(px * dpr), tint), x, y - hop, px, left);
          if (s.run?.who === id && stride(s.run).loaded) crumbs(c, x + dir * px * 0.44, y - hop - px * 0.5, px * 0.62, clamp(s.run.load * 1.6, 0.03, 0.4), L);
          ice(c, x, y, px, b.frozen);
          if (b.crumbs > 0) crumbs(c, x + dir * px * 0.5, y + px * 0.04, px, b.crumbs, L);
        }])].sort((a, b) => a[0] - b[0]);
      if (s.aim) { const p = path({ from: s.aim[0], to: s.aim[1] }, at, 1); c.strokeStyle = rgb(L.night > 0.5 ? [255, 255, 255] : [26, 23, 70], 0.75); c.lineWidth = 3; c.setLineDash([1, 10]); c.beginPath(); for (let d = 48 / p.len; d < 1 - 48 / p.len; d += 0.03) { const [x, y] = p.at(d); c.lineTo(x, y); } c.stroke(); c.setLineDash([]); }
      // The owl's attention: a faint beam that warms with suspicion.
      if (s.run) { const [tx, ty] = look, a = Math.atan2(ty - oy, tx - ox) + Math.PI / 2, r = os * 0.42, g = c.createLinearGradient(ox, oy, tx, ty), col = heat(s.owl.alarm); g.addColorStop(0, rgb(mix(col, [255, 255, 255], 0.4), 0.5)); g.addColorStop(1, rgb(col, 0.12)); c.fillStyle = g; c.beginPath(); c.moveTo(ox + Math.cos(a) * 6, oy - os * 0.18 + Math.sin(a) * 6); c.lineTo(tx + Math.cos(a) * r, ty + Math.sin(a) * r * 0.4); c.ellipse(tx, ty, r, r * 0.34, 0, 0, Math.PI, a < Math.PI); c.lineTo(ox - Math.cos(a) * 6, oy - os * 0.18 - Math.sin(a) * 6); c.fill(); }
      for (const [, f] of things) f();
      if (s.puff && s.puff.p < 1) for (let i = 0; i < 26; i++) { const a = noise(i) * TAU, r = ease(s.puff.p) * 90 * (0.4 + noise(i + 7)); c.fillStyle = `rgba(255,255,255,${(1 - s.puff.p) * 0.9})`; c.beginPath(); c.arc(s.puff.x + Math.cos(a) * r, s.puff.y - 40 + Math.sin(a) * r * 0.7, 2 + 4 * noise(i + 3), 0, TAU); c.fill(); }
      owl(c, ox, oy, os, { alarm: s.owl.alarm, look, reach: (w - ox) / os * 100 + 20, still: s.still }, L, t);
      if (!s.still || s.flakes) snowfall(c, w, h, t, L);
    }
    if (s.thermal > 0) {
      // Thermal sight opens like an iris from the owl's eyes, or as a slice for posters.
      c.save(); c.beginPath();
      if (s.slice) { c.moveTo(w * s.slice[0], 0); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(w * s.slice[1], h); c.closePath(); }
      else c.arc(ox, oy - os * 0.2, Math.max(0.01, ease(clamp(s.thermal)) * Math.hypot(w, h) * 1.05), 0, TAU);
      c.clip(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; c.drawImage(heatMap(s, at, w, h, t, people), 0, 0, w, h); c.restore();
      if (s.slice) { c.strokeStyle = "#fff"; c.lineWidth = Math.max(3, w / 320); c.beginPath(); c.moveTo(w * s.slice[0], -5); c.lineTo(w * s.slice[1], h + 5); c.stroke(); }
    }
    c.restore();
  }

  const api = { draw, spots, size, owlAt, path, stride, heat, thermalColor, rgb, clamp, lerp, ease };
  root.Scene = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
