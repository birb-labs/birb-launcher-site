(() => {
  const canvas = document.getElementById("hero-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const SEED = parseInt(params.get("seed"), 10) || (Math.random() * 1e9) | 0;
  const CYCLE = (parseFloat(params.get("cycle")) || 140) * 1000;
  const START = params.has("t") ? parseFloat(params.get("t")) : reduced ? 0.46 : 0.3 + Math.random() * 0.1;
  const FIXED = params.has("t");

  const SEA = 4;
  const ZMAX = 26;
  const COS30 = Math.sqrt(3) / 2;
  const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, SAND = 4, SNOW = 5, WATER = 6, WOOD = 7, LEAVES = 8, PINE = 9;

  const MAT = [
    null,
    { c: [112, 190, 68], side: [136, 98, 68], strip: [112, 190, 68] },
    { c: [136, 98, 68] },
    { c: [126, 129, 140] },
    { c: [226, 208, 142] },
    { c: [240, 246, 252] },
    { c: [46, 112, 208] },
    { c: [168, 126, 76], side: [96, 68, 40] },
    { c: [28, 112, 52] },
    { c: [18, 82, 70] },
  ];

  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

  function hash(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }

  function vnoise(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  function fbm(x, y, s) {
    let sum = 0, amp = 0.5, f = 1;
    for (let i = 0; i < 4; i++) {
      sum += amp * vnoise(x * f, y * f, s + i * 101);
      amp *= 0.5;
      f *= 2;
    }
    return sum / 0.9375;
  }

  let W = 0, H = 0, dpr = 1;
  let S = 20, A = S * COS30;
  let horizon = 0, ox = 0, oy = 0, N = 0;
  let vox = null;
  let faces = null;
  let stars = [];
  let clouds = [];
  let shooters = [];
  let nextShooter = 0;

  const idx = (x, y, z) => (x * N + y) * ZMAX + z;
  const opaque = (m) => m !== AIR && m !== WATER;

  function groundHeight(x, y) {
    const e = (fbm(x / 24, y / 24, SEED) - 0.5) * 2;
    const m = smooth(0.52, 0.78, fbm(x / 46 + 40, y / 46 + 40, SEED + 7));
    return SEA + 1.4 + e * 5.2 + m * 5 * (0.6 + 0.4 * fbm(x / 9, y / 9, SEED + 3));
  }

  function buildWorld() {
    const dMin = Math.ceil(W / (2 * A)) + 3;
    const rows = Math.ceil((H - horizon + 10 * S) / (S / 2)) + 4;
    N = dMin + rows + 2;
    ox = W / 2;
    oy = horizon - (dMin * S) / 2;
    vox = new Uint8Array(N * N * ZMAX);
    const top = new Int16Array(N * N);
    const depth = new Uint8Array(N * N);

    for (let x = 0; x < N; x++) {
      for (let y = 0; y < N; y++) {
        const u = ((x - y) * A) / (W / 2);
        const near = clamp((x + y - dMin) / rows, 0, 1);
        const bend = Math.round(4 * u * u * (1 - 0.85 * near));
        const h = clamp(Math.round(groundHeight(x, y)) - bend, 1, ZMAX - 8);
        top[x * N + y] = h;
        const alpine = h >= SEA + 12;
        const rocky = h >= SEA + 9;
        const beach = h <= SEA;
        for (let z = 0; z < h; z++) {
          let m = DIRT;
          if (z === h - 1) m = alpine ? SNOW : rocky ? STONE : beach ? SAND : GRASS;
          else if (z < h - 3 || rocky) m = STONE;
          else if (beach) m = SAND;
          vox[idx(x, y, z)] = m;
        }
        for (let z = h; z < SEA; z++) vox[idx(x, y, z)] = WATER;
        if (h < SEA) depth[x * N + y] = Math.min(3, SEA - h - 1);
      }
    }

    const taken = new Uint8Array(N * N);
    for (let x = 2; x < N - 2; x++) {
      for (let y = 2; y < N - 2; y++) {
        const h = top[x * N + y];
        if (h < SEA + 2 || h > SEA + 8 || taken[x * N + y]) continue;
        const forest = smooth(0.45, 0.68, fbm(x / 11 + 90, y / 11 + 90, SEED + 11));
        if (hash(x, y, SEED + 5) > 0.012 + 0.2 * forest) continue;
        const pine = h >= SEA + 7;
        const trunk = pine ? 4 : 3 + (hash(x, y, SEED + 9) > 0.5 ? 1 : 0);
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) taken[(x + dx) * N + y + dy] = 1;
        for (let k = 0; k < trunk; k++) vox[idx(x, y, h + k)] = WOOD;
        const leaf = pine ? PINE : LEAVES;
        const put = (dx, dy, z, keep) => {
          if ((dx || dy) === 0 && z < h + trunk) return;
          if (keep !== undefined && hash(x + dx * 7, y + dy * 5 + z, SEED + 13) > keep) return;
          const i = idx(x + dx, y + dy, z);
          if (!vox[i]) vox[i] = leaf;
        };
        const ring = (z, corners) => {
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++) {
              const corner = dx !== 0 && dy !== 0;
              put(dx, dy, z, corner ? corners : undefined);
            }
        };
        const plus = (z) => {
          put(0, 0, z);
          put(1, 0, z); put(-1, 0, z); put(0, 1, z); put(0, -1, z);
        };
        if (pine) {
          ring(h + 2, 0.55);
          plus(h + 3);
          put(0, 0, h + 4);
        } else {
          ring(h + trunk - 2, 0.7);
          ring(h + trunk - 1, 0.7);
          plus(h + trunk);
        }
      }
    }
    return depth;
  }

  function buildFaces(depth) {
    const list = [];
    const half = S / 2;
    const get = (x, y, z) => (x < 0 || y < 0 || x >= N || y >= N || z < 0 || z >= ZMAX ? AIR : vox[idx(x, y, z)]);
    for (let x = 0; x < N; x++) {
      for (let y = 0; y < N; y++) {
        const bx = ox + (x - y) * A;
        const by0 = oy + (x + y) * half;
        if (by0 < horizon || bx < -2 * A || bx > W + 2 * A || by0 - ZMAX * S > H) continue;
        for (let z = 0; z < ZMAX; z++) {
          const m = vox[idx(x, y, z)];
          if (m === AIR) continue;
          const by = by0 - z * S;
          if (by < -3 * S || by > H + 2 * S) continue;
          const v = (hash(x, y * 31 + z, SEED + 2) * 4) | 0;
          const w = m === WATER;
          if (!opaque(get(x, y, z + 1)) && (!w || get(x, y, z + 1) === AIR)) list.push(bx, by, m, 0, w ? depth[x * N + y] * 4 : v, x, y, z);
          if (w) continue;
          if (!opaque(get(x, y + 1, z))) list.push(bx, by, m, 1, v, x, y, z);
          if (!opaque(get(x + 1, y, z))) list.push(bx, by, m, 2, v, x, y, z);
        }
      }
    }
    faces = Float32Array.from(list);
  }

  function buildSky() {
    let r = SEED;
    const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    stars = [];
    const rMax = Math.hypot(W, horizon) * 1.05;
    for (let i = 0; i < 700; i++) {
      stars.push({
        r: Math.sqrt(rnd()) * rMax,
        a: rnd() * Math.PI * 2,
        s: rnd() > 0.8 ? 3 : 2,
        p: rnd() * 6.28,
        f: 0.6 + rnd() * 1.8,
        b: 0.45 + rnd() * 0.55,
        c: rnd() > 0.8 ? [200, 220, 255] : rnd() > 0.6 ? [255, 236, 200] : [255, 255, 255],
      });
    }
    clouds = [];
    for (let i = 0; i < 7; i++) {
      const w = 4 + ((rnd() * 4) | 0), d = 2 + ((rnd() * 2) | 0);
      const grid = new Map();
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < d; y++) {
          if ((x === 0 || x === w - 1) && (y === 0 || y === d - 1) && rnd() > 0.3) continue;
          const hgt = 1 + (rnd() > 0.65 && x > 0 && x < w - 1 ? 1 : 0);
          for (let z = 0; z < hgt; z++) grid.set(x + "," + y + "," + z, [x, y, z]);
        }
      }
      clouds.push({ x: rnd() * (W + 500) - 250, y: H * (0.04 + rnd() * 0.5), v: 10 + rnd() * 14, w, d, grid });
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.max(320, Math.round(rect.width));
    H = Math.max(320, Math.round(rect.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    S = clamp(W / 66, 14, 24);
    A = S * COS30;
    horizon = H * 0.6;
    buildFaces(buildWorld());
    buildSky();
  }

  function lightState(t) {
    const e = -Math.cos(t * Math.PI * 2);
    const dayF = smooth(-0.1, 0.4, e);
    const twi = Math.exp(-Math.pow(e / 0.16, 2));
    const night = 1 - smooth(-0.14, 0.08, e);
    let top = mix3([6, 5, 22], [52, 134, 222], dayF);
    let bot = mix3([24, 18, 60], [172, 216, 250], dayF);
    top = mix3(top, [104, 58, 128], twi * 0.55);
    bot = mix3(bot, [255, 138, 76], twi * 0.85);

    const sunP = (t - 0.25) / 0.5;
    const moonT = (t + 0.5) % 1;
    const moonP = (moonT - 0.25) / 0.5;
    const sunI = smooth(0.0, 0.22, e);
    const moonI = smooth(0.0, 0.3, -e);
    const sunCol = mix3([255, 120, 62], [255, 246, 218], smooth(0.04, 0.5, e));

    const dirFor = (p, el) => {
      const sx = (clamp(p, 0, 1) * 2 - 1) * 0.85;
      let hx = (sx + 0.55) / Math.SQRT2;
      let hy = (-sx + 0.55) / Math.SQRT2;
      const hl = Math.hypot(hx, hy);
      hx /= hl;
      hy /= hl;
      const c = Math.cos(el);
      return [hx * c, hy * c, Math.sin(el)];
    };
    const sunEl = clamp(Math.sin(Math.PI * clamp(sunP, 0, 1)) * 1.15, 0.08, 1.2);
    const moonEl = clamp(Math.sin(Math.PI * clamp(moonP, 0, 1)) * 1.1, 0.12, 1.2);
    const sunUp = e > 0;
    const L = sunUp ? dirFor(sunP, sunEl) : dirFor(moonP, moonEl);
    const amb = mix3([0.2, 0.25, 0.44], [0.5, 0.57, 0.72], dayF);
    amb[0] += twi * 0.1;
    amb[2] -= twi * 0.04;
    const lc = sunUp
      ? [(sunCol[0] / 255) * 0.82 * sunI, (sunCol[1] / 255) * 0.82 * sunI, (sunCol[2] / 255) * 0.82 * sunI]
      : [0.34 * moonI * 0.55, 0.46 * moonI * 0.55, 0.9 * moonI * 0.55];
    const sunPos = sunP >= -0.1 && sunP <= 1.1 ? [W * (0.1 + 0.8 * sunP), horizon + 40 - Math.sin(Math.PI * clamp(sunP, 0, 1)) * horizon * 0.9] : null;
    const moonPos = moonP >= -0.1 && moonP <= 1.1 ? [W * (0.1 + 0.8 * moonP), horizon + 40 - Math.sin(Math.PI * clamp(moonP, 0, 1)) * horizon * 0.9] : null;
    return { e, dayF, twi, night, top, bot, sunCol, sunPos, moonPos, L, amb, lc, sunUp, fog: bot };
  }

  const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

  const NORMALS = [[0, 0, 1], [0, 1, 0], [1, 0, 0]];

  function isLit(x, y, z, face, L) {
    const n = NORMALS[face];
    if (n[0] * L[0] + n[1] * L[1] + n[2] * L[2] <= 0.001) return false;
    let px = x + 0.5 + n[0] * 0.56, py = y + 0.5 + n[1] * 0.56, pz = z + 0.5 + n[2] * 0.56;
    const sx = L[0] * 0.55, sy = L[1] * 0.55, sz = L[2] * 0.55;
    for (let i = 0; i < 30; i++) {
      px += sx; py += sy; pz += sz;
      if (pz >= ZMAX) return true;
      const ix = px | 0, iy = py | 0, iz = pz | 0;
      if (px < 0 || py < 0 || ix >= N || iy >= N) return true;
      const m = vox[idx(ix, iy, iz)];
      if (m !== AIR && m !== WATER) return false;
    }
    return true;
  }

  const FOG_BANDS = 10;
  let colorCache = new Map();

  function faceColor(m, face, lit, variant, band, ls, time, gx, gy) {
    const key = ((((m * 3 + face) * 2 + (lit ? 1 : 0)) * 16 + variant) * FOG_BANDS + band) * 3 + (m === WATER ? ((Math.sin(time * 0.0005 + (gx + gy) * 0.3) + 1) * 1.49) | 0 : 0);
    let c = colorCache.get(key);
    if (c) return c;
    const mat = MAT[m];
    let base = face === 0 || !mat.side ? mat.c : mat.side;
    const shade = face === 0 ? 1 : face === 1 ? 0.9 : 0.82;
    const var_ = m === WATER ? 1.18 - (variant >> 2) * 0.12 + ((key % 3) - 1) * 0.025 : 0.95 + (variant & 3) * 0.035;
    const L = ls.L;
    const d = lit ? Math.max(0, NORMALS[face][0] * L[0] + NORMALS[face][1] * L[1] + NORMALS[face][2] * L[2]) : 0;
    const r = base[0] * var_ * shade * (ls.amb[0] + ls.lc[0] * d);
    const g = base[1] * var_ * shade * (ls.amb[1] + ls.lc[1] * d);
    const b = base[2] * var_ * shade * (ls.amb[2] + ls.lc[2] * d);
    const f = (band / (FOG_BANDS - 1)) * 0.8;
    c = `rgb(${clamp(lerp(r, ls.fog[0], f), 0, 255) | 0},${clamp(lerp(g, ls.fog[1], f), 0, 255) | 0},${clamp(lerp(b, ls.fog[2], f), 0, 255) | 0})`;
    colorCache.set(key, c);
    return c;
  }

  function stripColor(m, face, lit, band, ls) {
    const key = -1 - ((((m * 3 + face) * 2 + (lit ? 1 : 0)) * FOG_BANDS) + band);
    let c = colorCache.get(key);
    if (c) return c;
    const base = MAT[m].strip;
    const shade = face === 1 ? 0.9 : 0.82;
    const L = ls.L;
    const d = lit ? Math.max(0, NORMALS[face][0] * L[0] + NORMALS[face][1] * L[1] + NORMALS[face][2] * L[2]) : 0;
    const f = (band / (FOG_BANDS - 1)) * 0.8;
    const ch = (i) => clamp(lerp(base[i] * shade * (ls.amb[i] + ls.lc[i] * d), ls.fog[i], f), 0, 255) | 0;
    c = `rgb(${ch(0)},${ch(1)},${ch(2)})`;
    colorCache.set(key, c);
    return c;
  }

  function drawSky(ls, time) {
    const g = ctx.createLinearGradient(0, 0, 0, horizon + 60);
    g.addColorStop(0, rgb(ls.top));
    g.addColorStop(1, rgb(ls.bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const starA = clamp((ls.night - 0.15) / 0.85, 0, 1);
    if (starA > 0.01) {
      const ang = (FIXED ? START : (START + time / CYCLE)) * Math.PI * 2 * 0.5;
      const px = W * 0.72, py = horizon * 0.2;
      for (const s of stars) {
        const a = s.a + ang;
        const x = px + Math.cos(a) * s.r, y = py + Math.sin(a) * s.r;
        if (x < 0 || x > W || y < 0 || y > horizon + 40) continue;
        const tw = 0.55 + 0.45 * Math.sin(time * 0.001 * s.f * 2.2 + s.p);
        ctx.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${(Math.min(1, starA * s.b * tw * 1.6)).toFixed(3)})`;
        ctx.fillRect(Math.round(x), Math.round(y), s.s, s.s);
      }
      for (const sh of shooters) {
        const k = sh.age / sh.life;
        const a = (1 - k) * starA;
        const hx = sh.x + sh.vx * sh.age, hy = sh.y + sh.vy * sh.age;
        const tx = hx - sh.vx * 0.22, ty = hy - sh.vy * 0.22;
        const gr = ctx.createLinearGradient(tx, ty, hx, hy);
        gr.addColorStop(0, "rgba(255,255,255,0)");
        gr.addColorStop(1, `rgba(255,255,255,${a.toFixed(3)})`);
        ctx.strokeStyle = gr;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
        ctx.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
      }
    }

    const square = (pos, size, outer, inner) => {
      if (!pos) return;
      const x = Math.round(pos[0] - size / 2), y = Math.round(pos[1] - size / 2);
      ctx.fillStyle = outer;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = inner;
      const pad = size * 0.16;
      ctx.fillRect(Math.round(x + pad), Math.round(y + pad), Math.round(size - pad * 2), Math.round(size - pad * 2));
    };
    square(ls.sunPos, 112, rgb(mix3([255, 190, 50], ls.sunCol, 0.5)), rgb(mix3([255, 246, 200], ls.sunCol, 0.3)));
    if (ls.moonPos) {
      square(ls.moonPos, 56, "rgb(205,212,238)", "rgb(232,236,252)");
      const [mx, my] = ls.moonPos;
      const u = 56 / 8;
      ctx.fillStyle = "rgb(176,184,214)";
      for (const [cx, cy, w, h] of [[1.2, 1.4, 1.6, 1.6], [4.6, 2.2, 1.2, 1.2], [2.4, 4.6, 1.2, 1.2], [5.2, 5.0, 1.6, 1.6]]) {
        ctx.fillRect(Math.round(mx - 28 + cx * u), Math.round(my - 28 + cy * u), Math.round(w * u), Math.round(h * u));
      }
    }
  }

  function drawClouds(ls, dt) {
    const cs = S * 1.1, ca = cs * COS30, ch = cs / 2;
    const k = ls.dayF;
    const base = mix3([60, 68, 120], [255, 255, 255], k);
    const tint = mix3(base, [255, 196, 160], ls.twi * 0.6);
    const shade = [1, 0.88, 0.76];
    const colors = shade.map((m) => `rgb(${(tint[0] * m) | 0},${(tint[1] * m) | 0},${(tint[2] * m) | 0})`);
    ctx.globalAlpha = 0.72;
    for (const c of clouds) {
      c.x += c.v * dt;
      if (c.x > W + 250) c.x = -(c.w + c.d) * ca - 60;
      const solid = (x, y, z) => c.grid.has(x + "," + y + "," + z);
      for (let x = 0; x < c.w; x++) {
        for (let y = 0; y < c.d; y++) {
          for (let z = 0; z < 2; z++) {
            if (!solid(x, y, z)) continue;
            const bx = c.x + (x - y) * ca, by = c.y + (x + y) * ch - z * cs;
            if (!solid(x, y, z + 1)) {
              ctx.fillStyle = colors[0];
              ctx.beginPath();
              ctx.moveTo(bx, by - cs); ctx.lineTo(bx + ca, by - ch); ctx.lineTo(bx, by); ctx.lineTo(bx - ca, by - ch);
              ctx.fill();
            }
            if (!solid(x, y + 1, z)) {
              ctx.fillStyle = colors[1];
              ctx.beginPath();
              ctx.moveTo(bx - ca, by - ch); ctx.lineTo(bx, by); ctx.lineTo(bx, by + cs); ctx.lineTo(bx - ca, by + ch);
              ctx.fill();
            }
            if (!solid(x + 1, y, z)) {
              ctx.fillStyle = colors[2];
              ctx.beginPath();
              ctx.moveTo(bx + ca, by - ch); ctx.lineTo(bx, by); ctx.lineTo(bx, by + cs); ctx.lineTo(bx + ca, by + ch);
              ctx.fill();
            }
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function updateShooters(ls, now, dt) {
    for (const sh of shooters) sh.age += dt;
    shooters = shooters.filter((s) => s.age < s.life);
    if (ls.night > 0.7 && now > nextShooter && !reduced) {
      const dir = Math.random() > 0.5 ? 1 : -1;
      const ang = ((20 + Math.random() * 25) * Math.PI) / 180;
      const sp = 520 + Math.random() * 380;
      shooters.push({
        x: W * (0.15 + Math.random() * 0.7),
        y: Math.random() * horizon * 0.4,
        vx: Math.cos(ang) * sp * dir,
        vy: Math.sin(ang) * sp,
        age: 0,
        life: 0.7 + Math.random() * 0.5,
      });
      nextShooter = now + 5000 + Math.random() * 11000;
    } else if (ls.night <= 0.7) {
      shooters.length = 0;
    }
  }

  function drawTerrain(ls, time) {
    colorCache = new Map();
    const half = S / 2;
    const span = H - horizon;
    const L = ls.L;
    const f = faces;
    ctx.strokeStyle = "rgba(0,0,0,0.16)";
    ctx.lineWidth = 1;
    for (let i = 0; i < f.length; i += 8) {
      const bx = f[i], by = f[i + 1], m = f[i + 2], face = f[i + 3], v = f[i + 4];
      const gx = f[i + 5], gy = f[i + 6], gz = f[i + 7];
      const baseY = by + gz * S;
      const band = clamp(Math.round((1 - smooth(horizon, horizon + span * 0.4, baseY)) * (FOG_BANDS - 1)), 0, FOG_BANDS - 1);
      const lit = isLit(gx, gy, gz, face, L);
      ctx.fillStyle = faceColor(m, face, lit, v, band, ls, time, gx, gy);
      ctx.beginPath();
      if (face === 0) {
        ctx.moveTo(bx, by - S);
        ctx.lineTo(bx + A, by - half);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx - A, by - half);
      } else if (face === 1) {
        ctx.moveTo(bx - A, by - half);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx, by + S);
        ctx.lineTo(bx - A, by + half);
      } else {
        ctx.moveTo(bx + A, by - half);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx, by + S);
        ctx.lineTo(bx + A, by + half);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (face !== 0 && MAT[m].strip) {
        ctx.fillStyle = stripColor(m, face, lit, band, ls);
        ctx.beginPath();
        const h = S * 0.3;
        if (face === 1) {
          ctx.moveTo(bx - A, by - half);
          ctx.lineTo(bx, by);
          ctx.lineTo(bx, by + h);
          ctx.lineTo(bx - A, by - half + h);
        } else {
          ctx.moveTo(bx + A, by - half);
          ctx.lineTo(bx, by);
          ctx.lineTo(bx, by + h);
          ctx.lineTo(bx + A, by - half + h);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  let last = 0;
  let origin = 0;
  let running = false;
  let visible = true;

  function frame(now) {
    if (!origin) origin = now;
    const time = now - origin;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    const t = FIXED ? START : (START + time / CYCLE) % 1;
    const ls = lightState(t);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky(ls, time);
    updateShooters(ls, now, dt);
    drawTerrain(ls, time);
    drawClouds(ls, dt);
  }

  function loop(now) {
    if (!running) return;
    if (now - last >= 33) frame(now);
    requestAnimationFrame(loop);
  }

  function start() {
    if (running || reduced || !visible || document.hidden) return;
    running = true;
    last = 0;
    requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
  }

  function still() {
    origin = 0;
    last = 0;
    frame(performance.now());
  }

  resize();
  if (reduced) still();
  else start();

  let timer = 0;
  addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      resize();
      if (reduced) still();
    }, 150);
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      visible ? start() : stop();
    }).observe(canvas);
  }
  window.__hero = { cubeCheck: () => [Math.hypot(A, S / 2), S] };
})();
