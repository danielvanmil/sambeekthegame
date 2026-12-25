// Builds the 3D village from map.json. Units are metres: x = east, z = south, origin = near the tower.
'use strict';
const World = (() => {
  const T = THREE;
  let map, scene, camera, renderer, snow, chevrons = [], roadGrid = new Map(), bGrid = new Map(), nodes = [], nodeAt = new Map();
  // The season is chosen before the page loads: SUMMER ? summer value : winter value.
  const SUMMER = document.body.classList.contains('summer');
  const SKY = SUMMER ? 0xe9d8b8 : 0x7481aa, box = [];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cellKey = (a, b) => a + ',' + b;

  // ---------- small geometry helpers ----------
  class Soup { // triangle list with colours and uvs
    constructor() { this.p = []; this.c = []; this.u = []; }
    tri(a, b, c, col, ua = [0, 0], ub = [0, 0], uc = [0, 0]) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); const { r, g, b: l } = col; this.c.push(r, g, l, r, g, l, r, g, l); this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]); }
    quad(a, b, c, d, col, u) { u = u || [[0, 0], [0, 0], [0, 0], [0, 0]]; this.tri(a, b, c, col, u[0], u[1], u[2]); this.tri(a, c, d, col, u[0], u[2], u[3]); }
    geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2)); g.computeVertexNormals(); return g; }
  }
  const col = h => new T.Color(h), pts = p => { const o = []; for (let i = 0; i < p.length; i += 2) o.push([p[i], p[i + 1]]); return o; };
  function pip(x, z, p) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }
  function segDist(x, z, a, b, c, d) { const vx = c - a, vz = d - b, L = vx * vx + vz * vz, t = L ? Math.max(0, Math.min(1, ((x - a) * vx + (z - b) * vz) / L)) : 0; return Math.hypot(x - a - vx * t, z - b - vz * t); }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2; };

  // Ground layers all sit at y = 0. They skip depth writes and are drawn in order, so they never flicker.
  let order = -50;
  function flat(soup, color, opts = {}) { const m = new T.Mesh(soup.geo(), new T.MeshBasicMaterial({ color, side: T.DoubleSide, depthWrite: false, ...opts })); m.renderOrder = order++; m.frustumCulled = false; scene.add(m); return m; }
  const WHITE = col(0xffffff);
  function polySoup(list) { const s = new Soup(); for (const { o, i = [] } of list) { const c = pts(o).map(q => new T.Vector2(...q)), h = i.map(k => pts(k).map(q => new T.Vector2(...q))); if (T.ShapeUtils.isClockWise(c)) c.reverse(); h.forEach(k => { if (!T.ShapeUtils.isClockWise(k)) k.reverse(); }); const all = c.concat(...h); for (const f of T.ShapeUtils.triangulateShape(c, h)) s.tri(...f.map(n => [all[n].x, 0, all[n].y]), WHITE); } return s; }
  function ribbon(s, p, w) {
    for (let i = 0; i < p.length; i += 2) {
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, b = a + Math.PI / 4; s.tri([p[i], 0, p[i + 1]], [p[i] + Math.cos(a) * w / 2, 0, p[i + 1] + Math.sin(a) * w / 2], [p[i] + Math.cos(b) * w / 2, 0, p[i + 1] + Math.sin(b) * w / 2], WHITE); }
      if (i + 3 >= p.length) continue;
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * w / 2, nz = dx / L * w / 2;
      s.quad([p[i] + nx, 0, p[i + 1] + nz], [p[i + 2] + nx, 0, p[i + 3] + nz], [p[i + 2] - nx, 0, p[i + 3] - nz], [p[i] - nx, 0, p[i + 1] - nz], WHITE);
    }
  }
  function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }

  // Wall texture: 8 bays wide. Rows from the top: plain wall, upper floor, ground floor. Drawn twice: colour and glow.
  function wallTextures() {
    const lit = []; for (let r = 0; r < 3; r++) for (let b = 0; b < 8; b++) lit.push(rnd() < (SUMMER ? .16 : r === 2 ? .6 : .38));
    const draw = glow => (g, w) => {
      const S = 128; g.fillStyle = glow ? '#000' : '#fff'; g.fillRect(0, 0, w, S * 3);
      if (!glow) { for (let y = 0; y < S * 3; y += 6) { g.fillStyle = 'rgba(60,40,40,.16)'; g.fillRect(0, y, w, 1); for (let x = (y / 6 % 2) * 8; x < w; x += 16) { g.fillStyle = `rgba(40,10,10,${Math.random() * .16})`; g.fillRect(x, y, 15, 5); } } }
      for (let r = 1; r < 3; r++) for (let b = 0; b < 8; b++) {
        const x = b * S, y = r * S, L = lit[r * 8 + b], door = r === 2 && b % 4 === 1;
        if (door) { if (!glow) { g.fillStyle = '#e9e6df'; g.fillRect(x + 36, y + 26, 56, 102); g.fillStyle = b === 1 ? '#24483b' : '#2d3d5c'; g.fillRect(x + 42, y + 48, 44, 80); if (!SUMMER) { g.strokeStyle = '#3d7a4c'; g.lineWidth = 6; g.beginPath(); g.arc(x + 64, y + 72, 10, 0, 7); g.stroke(); } } g.fillStyle = glow ? '#c99a50' : '#ffe1a0'; g.fillRect(x + 42, y + 31, 44, 13); continue; }
        const ww = r === 2 ? 84 : 58, hh = r === 2 ? 66 : 60, wx = x + (S - ww) / 2, wy = y + 30;
        if (!glow) { g.fillStyle = '#f1eee8'; g.fillRect(wx - 6, wy - 6, ww + 12, hh + 12); g.fillStyle = '#cfd8e4'; g.fillRect(wx - 9, wy + hh + 5, ww + 18, 6); }
        const gr = g.createLinearGradient(0, wy, 0, wy + hh); if (L) { gr.addColorStop(0, glow ? '#e0a552' : '#ffd890'); gr.addColorStop(1, glow ? '#a86a2a' : '#eeb060'); } else { gr.addColorStop(0, glow ? '#050608' : '#3b4866'); gr.addColorStop(1, glow ? '#0a0c12' : '#222b42'); }
        g.fillStyle = gr; g.fillRect(wx, wy, ww, hh);
        if (L && !glow) { g.fillStyle = 'rgba(255,245,225,.75)'; g.fillRect(wx, wy, 9, hh); g.fillRect(wx + ww - 9, wy, 9, hh); if (r === 2 && b % 3 === 0 && !SUMMER) { g.fillStyle = '#1f4a33'; g.beginPath(); g.moveTo(wx + ww / 2, wy + 12); g.lineTo(wx + ww / 2 + 17, wy + hh); g.lineTo(wx + ww / 2 - 17, wy + hh); g.fill(); g.fillStyle = '#ffeaa0'; for (let k = 0; k < 7; k++) g.fillRect(wx + ww / 2 - 9 + (k * 7) % 18, wy + 28 + k * 5, 3, 3); } }
        if (!glow) { g.fillStyle = '#f1eee8'; g.fillRect(wx + ww / 2 - 2, wy, 4, hh); }
      }
    };
    return [canvasTex(1024, 384, draw(false)), canvasTex(1024, 384, draw(true))];
  }

  let wallMat, roofMat; function buildings(list) {
    const walls = new Soup(), roofs = new Soup();
    const bricks = [0xa5523f, 0x94483a, 0xb0654b, 0x8a4a40, 0xb98a6a, 0xd9d2c6, 0x7d4038].map(col), tiles = (SUMMER ? [0xb0583c, 0x94503e, 0x6a6f7c] : [0x6f7890, 0x8d5148, 0x5d6478]).map(col), snowC = col(SUMMER ? 0x8b8b8c : 0xe9eff8), barn = col(0x8b8f98);
    for (const b of list) {
      let p = b.p; if (area(p) < 0) { p = []; for (let i = b.p.length - 2; i >= 0; i -= 2) p.push(b.p[i], b.p[i + 1]); }
      const A = Math.abs(area(p));
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
      for (let i = Math.floor(x0 / 20 - .1); i <= Math.floor(x1 / 20 + .1); i++) for (let j = Math.floor(z0 / 20 - .1); j <= Math.floor(z1 / 20 + .1); j++) { const k = cellKey(i, j); (bGrid.get(k) || bGrid.set(k, []).get(k)).push(b); }
      if (b.n === 'Sint-Janstoren') { tower((x0 + x1) / 2, (z0 + z1) / 2, p); continue; }
      const small = A < 38, big = A > 420, storeys = b.h ? Math.max(1, Math.round(b.h / 3)) : small ? 1 : b.n === 'Duvelshof' ? 3 : big ? 2 : rnd() < .55 ? 2 : 1;
      const fh = small ? 2.5 : 2.9, H = Math.min(storeys, 5) * fh, c = big && !b.n ? barn : bricks[Math.floor(rnd() * bricks.length)], off = Math.floor(rnd() * 8);
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]), bays = Math.max(1, Math.round(L / 3.2));
        for (let s = 0; s < Math.min(storeys, 5); s++) { const row = small || L < 2 || (big && !b.n) ? 2 : s ? 1 : 0, u0 = off / 8, u1 = (off + bays) / 8, v0 = row / 3 + .002, v1 = (row + 1) / 3 - .002; walls.quad([p[i], s * fh, p[i + 1]], [p[j], s * fh, p[j + 1]], [p[j], (s + 1) * fh, p[j + 1]], [p[i], (s + 1) * fh, p[i + 1]], c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
      }
      // Oriented bounding box, aligned with the longest wall, decides if a pitched roof fits.
      let li = 0, best = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); if (L > best) { best = L; li = i; } }
      const lj = (li + 2) % p.length; let ux = (p[lj] - p[li]) / best, uz = (p[lj + 1] - p[li + 1]) / best, a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (let i = 0; i < p.length; i += 2) { const a = p[i] * ux + p[i + 1] * uz, d = -p[i] * uz + p[i + 1] * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const at = (a, d, y) => [a * ux - d * uz, y, a * uz + d * ux];
      if (A / ((a1 - a0) * (b1 - b0)) > .66 && !small) {
        const half = (b1 - b0) / 2, mid = (b0 + b1) / 2, R = H + Math.min(half * (big ? .35 : .85), b.n ? 9 : 5), o = .35, tc = rnd() < .6 && !SUMMER ? snowC : tiles[Math.floor(rnd() * 3)];
        roofs.quad(at(a0 - o, b0 - o, H - .2), at(a1 + o, b0 - o, H - .2), at(a1 + o, mid, R), at(a0 - o, mid, R), tc); roofs.quad(at(a1 + o, b1 + o, H - .2), at(a0 - o, b1 + o, H - .2), at(a0 - o, mid, R), at(a1 + o, mid, R), SUMMER ? tc : snowC);
        const uv = [[.02, .69], [.3, .69], [.16, .98]]; walls.tri(at(a0, b0, H), at(a0, b1, H), at(a0, mid, R), c, ...uv); walls.tri(at(a1, b0, H), at(a1, b1, H), at(a1, mid, R), c, ...uv);
        if (!big && rnd() < .6) { const ca = a0 + (a1 - a0) * (.2 + rnd() * .6), q = .4; for (const [e, f, g, h] of [[-q, -q, q, -q], [q, -q, q, q], [q, q, -q, q], [-q, q, -q, -q]]) roofs.quad(at(ca + e, mid + f, R - 1), at(ca + g, mid + h, R - 1), at(ca + g, mid + h, R + .9), at(ca + e, mid + f, R + .9), bricks[0]); }
      } else { const v = pts(p).map(q => new T.Vector2(...q)); for (const f of T.ShapeUtils.triangulateShape(v, [])) roofs.tri(...f.map(n => [v[n].x, H, v[n].y]), snowC); }
    }
    if (!wallMat) { const [m, e] = wallTextures(); wallMat = new T.MeshLambertMaterial({ map: m, vertexColors: true, side: T.DoubleSide, emissive: SUMMER ? 0x666666 : 0xffffff, emissiveMap: e }); roofMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); }
    if (walls.p.length) scene.add(new T.Mesh(walls.geo(), wallMat)); if (roofs.p.length) scene.add(new T.Mesh(roofs.geo(), roofMat));
  }

  function tower(cx, cz, p) {
    // Three brick tiers with tall pointed niches, tufa bands low down, and a pyramid roof: 47 m in all.
    let ang = 0, best = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); if (L > best) { best = L; ang = Math.atan2(p[j + 1] - p[i + 1], p[j] - p[i]); } }
    const w = Math.min(Math.max(Math.sqrt(Math.abs(area(p))), 8), 11), g = new T.Group(); g.position.set(cx, 0, cz); g.rotation.y = -ang;
    const face = (tier, glow) => canvasTex(256, 384, (c, W, H) => {
      c.fillStyle = glow ? '#000' : '#a4614c'; c.fillRect(0, 0, W, H);
      if (!glow) { for (let y = 0; y < H; y += 5) { c.fillStyle = 'rgba(50,20,20,.2)'; c.fillRect(0, y, W, 1); } if (!tier) for (let y = 20; y < H; y += 46) { c.fillStyle = '#d3c7ae'; c.fillRect(0, y, W, 9); } c.fillStyle = '#d3c7ae'; c.fillRect(0, 0, W, 10); c.fillRect(0, 0, 12, H); c.fillRect(W - 12, 0, 12, H); }
      const arch = (x, ww, top, bot, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(x, bot); c.lineTo(x, top + ww * .8); c.quadraticCurveTo(x, top + ww * .25, x + ww / 2, top); c.quadraticCurveTo(x + ww, top + ww * .25, x + ww, top + ww * .8); c.lineTo(x + ww, bot); c.fill(); };
      if (!tier) { arch(84, 88, 190, H, glow ? '#000' : '#d3c7ae'); arch(94, 68, 206, H, glow ? '#5b3a14' : '#4a2f22'); }
      else for (let i = 0; i < 3; i++) { const x = 28 + i * 70; arch(x, 58, 40, 350, glow ? '#000' : '#d3c7ae'); arch(x + 7, 44, 56, 344, glow ? (tier === 2 && i === 1 ? '#d79a42' : '#120d0a') : '#6e3b30'); if (tier === 2 && i === 1 && !glow) arch(x + 7, 44, 56, 344, '#ffd48a'); }
    });
    [[0, 14, w], [14, 27.5, w * .96], [27.5, 38, w * .92]].forEach(([a, b, s], t) => {
      const m = new T.Mesh(new T.BoxGeometry(s, b - a, s), new T.MeshLambertMaterial({ map: face(t), emissive: 0xffffff, emissiveMap: face(t, true) })); m.position.y = (a + b) / 2; g.add(m);
      const ledge = new T.Mesh(new T.BoxGeometry(s + .7, .5, s + .7), new T.MeshLambertMaterial({ color: SUMMER ? 0xd3c7ae : 0xe6ecf5 })); ledge.position.y = b; g.add(ledge);
    });
    const roof = new T.Mesh(new T.ConeGeometry(w * .68, 9, 4), new T.MeshLambertMaterial({ color: 0x59647e })); roof.position.y = 42.6; roof.rotation.y = Math.PI / 4; g.add(roof);
    const cross = new T.MeshBasicMaterial({ color: 0xffd98a }); const c1 = new T.Mesh(new T.BoxGeometry(.15, 2.4, .15), cross), c2 = new T.Mesh(new T.BoxGeometry(1.2, .15, .15), cross); c1.position.y = 48; c2.position.y = 48.4; g.add(c1, c2); scene.add(g);
  }

  function branchGeo(levels, seedv, spread) {
    let s = seedv; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, soup = new Soup(), bark = col(SUMMER ? 0x6b5140 : 0x4f454c), frost = col(SUMMER ? 0x7a6248 : 0xdfe6f2), leaf = [0x5c9140, 0x6fa84a, 0x4c7f38].map(col);
    const tuft = (c, q) => { const g = leaf[Math.floor(r() * 3)], P = (x, y, z) => [c.x + x * q, c.y + y * q * .8, c.z + z * q], k = [[1, 0], [0, 1], [-1, 0], [0, -1]]; for (let i = 0; i < 4; i++) { const [a, b] = k[i], [d, e] = k[(i + 1) % 4]; soup.tri(P(a, 0, b), P(0, 1, 0), P(d, 0, e), g); soup.tri(P(d, 0, e), P(0, -1, 0), P(a, 0, b), g); } };
    const grow = (o, d, len, rad, lv) => {
      const e = o.clone().addScaledVector(d, len), a = new T.Vector3(1, 0, 0).cross(d); if (a.lengthSq() < .01) a.set(0, 0, 1); a.normalize(); const b = d.clone().cross(a), n = lv === levels ? 6 : 3, P = (c, q, i) => { const t = i / n * Math.PI * 2, v = c.clone().addScaledVector(a, Math.cos(t) * q).addScaledVector(b, Math.sin(t) * q); return [v.x, v.y, v.z]; };
      for (let i = 0; i < n; i++) soup.quad(P(o, rad, i), P(o, rad, i + 1), P(e, rad * .62, i + 1), P(e, rad * .62, i), lv < 2 ? frost : bark);
      if (SUMMER && !lv) tuft(e, levels > 3 ? .3 : .42);
      if (lv) for (let i = 0, k = 3; i < k; i++) { const t = (i + r() * .6) / k * Math.PI * 2, nd = d.clone().multiplyScalar(.75).addScaledVector(a, Math.cos(t) * spread).addScaledVector(b, Math.sin(t) * spread).add(new T.Vector3(0, .12, 0)).normalize(); grow(e.clone().addScaledVector(d, -len * r() * .25), nd, len * (.62 + r() * .2), rad * .55, lv - 1); }
    };
    grow(new T.Vector3(), new T.Vector3(0, 1, 0), 1, .07, levels); return soup.geo();
  }
  const bucket = new Map(), inBucket = (x, z) => { const k = tileKey(x, z); return bucket.get(k) || bucket.set(k, { trees: [], lamps: [] }).get(k); };
  let treeMat, treeGeo; function trees() {
    for (const a of map.areas) if (/forest|scrub|orchard|park|cemetery/.test(a.k)) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); } const n = Math.min(90, (x1 - x0) * (z1 - z0) / (a.k === 'forest' ? 90 : 220)); for (let k = 0; k < n; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (pip(x, z, a.p) && !onRoad(x, z, 1.5)) inBucket(x, z).trees.push([x, z, a.k === 'scrub' ? 1.6 : 3 + rnd() * 2]); } }
    const mat = treeMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); treeGeo = branchGeo(3, 11, .75);
    // The Linde van Sambeek: 7.97 m around, 23 m tall, hung with lights for Christmas.
    const L = new T.Group(); L.position.set(269.5, 0, 376); const big = new T.Mesh(branchGeo(5, 23, .7), mat); big.scale.set(7, 7, 7); big.position.y = .5; L.add(big);
    const trunk = new T.Mesh(new T.CylinderGeometry(.85, 1.35, 5, 14), new T.MeshLambertMaterial({ color: 0x5f5355 })); trunk.position.y = 2.5; L.add(trunk);
    const lp = []; for (let i = 0; i < (SUMMER ? 0 : 220); i++) { const a = rnd() * 7, r = 2 + rnd() * 6; lp.push(Math.cos(a) * r, 6 + rnd() * 12, Math.sin(a) * r); } if (lp.length) L.add(glow(lp, 0xffd27a, .9)); scene.add(L);
  }
  let glowTex; function glow(p, color, size) { glowTex = glowTex || canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); return new T.Points(g, new T.PointsMaterial({ color, size, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); }

  function ground() {
    const g = new Soup(); g.quad([-4000, 0, -4000], [4000, 0, -4000], [4000, 0, 4000], [-4000, 0, 4000], WHITE); flat(g, SUMMER ? 0x8fb35f : 0xc3cfe4);
    const by = re => map.areas.filter(a => re.test(a.k)).map(a => ({ o: a.p }));
    flat(polySoup(by(/farmland/)), SUMMER ? 0xd9bd62 : 0xb7c3da); flat(polySoup(by(/meadow|grass|orchard/)), SUMMER ? 0x9fc76b : 0xc9d5e8); flat(polySoup(by(/forest|scrub/)), SUMMER ? 0x668f4a : 0xa3b1c9); flat(polySoup(by(/pitch/)), SUMMER ? 0x58a84f : 0x9fc0b4);
    flat(polySoup(map.water), SUMMER ? 0x4f93c4 : 0x34466f);
    const st = new Soup(); for (const s of map.streams) ribbon(st, s, 2); flat(st, SUMMER ? 0x4f93c4 : 0x34466f);
    const kerb = new Soup(), brick = new Soup(), tar = new Soup(), dirt = new Soup(), dash = new Soup();
    for (const r of map.roads) {
      const path = /path|track|foot|cycle/.test(r.k); if (path) { ribbon(dirt, r.p, r.w); continue; }
      ribbon(kerb, r.p, r.w + 3); ribbon(/residential|living|pedestrian/.test(r.k) ? brick : tar, r.p, r.w); let acc = 0, side = 1;
      for (let i = 0; i + 3 < r.p.length; i += 2) { const dx = r.p[i + 2] - r.p[i], dz = r.p[i + 3] - r.p[i + 1], L = Math.hypot(dx, dz); if (!L) continue; const X = d => r.p[i] + dx / L * d, Z = d => r.p[i + 1] + dz / L * d;
        if (/secondary|tertiary|unclass/.test(r.k)) for (let d = 2; d + 3 < L; d += 8) ribbon2(dash, X(d), Z(d), X(d + 3), Z(d + 3), .16);
        if (r.k !== 'service') for (let d = 28 - acc; d < L; d += 28) { const o = r.w / 2 + 1; side = -side; const lx = X(d) - dz / L * o * side, lz = Z(d) + dx / L * o * side; inBucket(lx, lz).lamps.push([lx, lz]); } acc = (acc + L) % 28; }
    }
    flat(dirt, SUMMER ? 0xb99d74 : 0x9a9094); flat(kerb, SUMMER ? 0xbdb6a6 : 0xa9b3c6); flat(tar, SUMMER ? 0x73747b : 0x545d74); flat(brick, SUMMER ? 0xa8745f : 0x7d6470); flat(dash, 0xe8edf5);
  }
  function ribbon2(s, a, b, c, d, w) { const L = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / L * w / 2, nz = (c - a) / L * w / 2; s.quad([a + nx, 0, b + nz], [c + nx, 0, d + nz], [c - nx, 0, d - nz], [a - nx, 0, b - nz], WHITE); }

  // ---------- blocks that load on demand ----------
  const tileKey = (x, z) => Math.floor(x / map.tile) + '_' + Math.floor(z / map.tile), tiles = new Map(); let running = 0, onTile = null, queue = [];
  function buildTile(key, data) {
    const [ti, tj] = key.split('_').map(Number), extra = bucket.get(key) || { trees: [], lamps: [] }; seed = (Math.abs(ti * 7919 + tj * 104729) % 100000) + 7; // same houses every time, whatever the order
    buildings(data.buildings);
    const pool = new Soup(), pole = new Soup(), gp = [], C = col(0x2d3850);
    for (const [x, z] of extra.lamps) { if (hitsBuilding(x, z, .3) || onRoad(x, z, -.3)) continue; gp.push(x, 4.6, z); ribbon(pool, [x, z], 9); for (const [a, b, c, d] of [[-.06, 0, .06, 0], [0, -.06, 0, .06]]) pole.quad([x + a, 0, z + b], [x + c, 0, z + d], [x + c, 4.5, z + d], [x + a, 4.5, z + b], C); }
    if (!SUMMER) flat(pool, 0xffb95e, { transparent: true, opacity: .16, blending: T.AdditiveBlending });
    scene.add(new T.Mesh(pole.geo(), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))); if (!SUMMER) scene.add(glow(gp, 0xffcf86, 3.4));
    const h = new Soup(), hc = col(SUMMER ? 0x4f7a3c : 0x5b6472), top = col(SUMMER ? 0x6c9a4d : 0xe4ebf5); for (const l of data.hedges) for (let i = 0; i + 3 < l.length; i += 2) { const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * .4, nz = dx / L * .4, a = l[i], b = l[i + 1], c = l[i + 2], d = l[i + 3], H = 1.3; h.quad([a + nx, 0, b + nz], [c + nx, 0, d + nz], [c + nx, H, d + nz], [a + nx, H, b + nz], hc); h.quad([a - nx, 0, b - nz], [c - nx, 0, d - nz], [c - nx, H, d - nz], [a - nx, H, b - nz], hc); h.quad([a + nx, H, b + nz], [c + nx, H, d + nz], [c - nx, H, d - nz], [a - nx, H, b - nz], top); }
    scene.add(new T.Mesh(h.geo(), new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })));
  
    const list = extra.trees; for (let i = 0; i < data.trees.length; i += 2) list.push([data.trees[i], data.trees[i + 1], 3 + rnd() * 1.6]); const ok = list.filter(t => Math.hypot(t[0] - 269.5, t[1] - 376) >= 12 && !hitsBuilding(t[0], t[1], .5));
    if (ok.length) { const cx = (ti + .5) * map.tile, cz = (tj + .5) * map.tile, g = treeGeo.clone(), M = new T.Matrix4(); g.boundingSphere = new T.Sphere(new T.Vector3(0, 5, 0), map.tile * .72 + 14); const m = new T.InstancedMesh(g, treeMat, ok.length); m.position.set(cx, 0, cz); ok.forEach((t, n) => { M.makeRotationY(rnd() * 6).scale(new T.Vector3(t[2], t[2], t[2])); M.setPosition(t[0] - cx, 0, t[1] - cz); m.setMatrixAt(n, M); }); scene.add(m); }
    onTile && onTile(data.buildings);
  }
  function load(key) {
    let t = tiles.get(key); if (t) return t; running++;
    t = (async () => { try { for (let n = 0; ; n++) try { const r = await fetch('tiles/' + key + '.json'); if (!r.ok) throw new Error(key + ' ' + r.status); const d = await r.json(); buildTile(key, d); return; } catch (e) { if (n >= 2) { tiles.delete(key); console.warn('block', e); return; } await new Promise(ok => setTimeout(ok, 800 * (n + 1))); } } finally { running--; next(); } })();
    tiles.set(key, t); return t;
  }
  const next = () => { while (running < 2 && queue.length) load(queue.shift()); };
  // Asks for the blocks around a point, nearest first. The fog hides everything beyond this distance.
  function around(x, z, reach = 520) { const away = k => { const [i, j] = k.split('_').map(Number), s = map.tile; return Math.hypot(Math.max(i * s - x, 0, x - (i + 1) * s), Math.max(j * s - z, 0, z - (j + 1) * s)); }; queue = map.tiles.filter(k => !tiles.has(k) && away(k) < reach).sort((a, b) => away(a) - away(b)); next(); }
  const at = (x, z) => { const k = tileKey(x, z); return map.tiles.includes(k) ? load(k) : Promise.resolve(); };

  // ---------- road network ----------
  function network() {
    const id = (x, z) => { const k = x + ',' + z; if (!nodeAt.has(k)) { nodeAt.set(k, nodes.length); nodes.push({ x, z, e: [] }); } return nodeAt.get(k); };
    for (const r of map.roads) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const [a, b, c, d] = r.p.slice(i, i + 4), A = id(a, b), B = id(c, d), L = Math.hypot(c - a, d - b); nodes[A].e.push([B, L]); nodes[B].e.push([A, L]);
      const s = { a, b, c, d, w: r.w, n: r.n }, n = Math.ceil(L / 15) + 1, seen = new Set(); for (let k = 0; k <= n; k++) for (let i2 = -1; i2 < 2; i2++) for (let j = -1; j < 2; j++) { const q = cellKey(Math.floor((a + (c - a) * k / n) / 20) + i2, Math.floor((b + (d - b) * k / n) / 20) + j); if (!seen.has(q)) { seen.add(q); (roadGrid.get(q) || roadGrid.set(q, []).get(q)).push(s); } }
    }
    // Keep only nodes joined to the village centre, so routes always exist.
    const st = nearestNode(0, 0, true), q = [st]; nodes[st].ok = true; while (q.length) for (const [n] of nodes[q.pop()].e) if (!nodes[n].ok) { nodes[n].ok = true; q.push(n); }
  }
  const roadsNear = (x, z) => roadGrid.get(cellKey(Math.floor(x / 20), Math.floor(z / 20))) || [];
  const onRoad = (x, z, m = 0) => roadsNear(x, z).some(s => segDist(x, z, s.a, s.b, s.c, s.d) < s.w / 2 + m);
  function streetName(x, z) { let b = 14, n = ''; for (const s of roadsNear(x, z)) if (s.n) { const d = segDist(x, z, s.a, s.b, s.c, s.d); if (d < b) { b = d; n = s.n; } } return n; }
  function hitsBuilding(x, z, m) { for (const b of bGrid.get(cellKey(Math.floor(x / 20), Math.floor(z / 20))) || []) { if (pip(x, z, b.p)) return true; for (let i = 0, j = b.p.length - 2; i < b.p.length; j = i, i += 2) if (segDist(x, z, b.p[j], b.p[j + 1], b.p[i], b.p[i + 1]) < m) return true; } return false; }
  const inWater = (x, z) => map.water.some(w => w.o.some(o => pip(x, z, o)) && !w.i.some(o => pip(x, z, o)));
  let room = null; // walls of the pub, which lies far outside the map
  function blocked(x, z) { if (room && x > 2500) return room(x, z); if (x < box[0] + 5 || x > box[2] - 5 || z < box[1] + 5 || z > box[3] - 5) return 'edge'; if (onRoad(x, z, .3)) return ''; if (Math.hypot(x - 269.5, z - 376) < 1.9) return 'tree'; if (hitsBuilding(x, z, .45)) return 'wall'; return inWater(x, z) ? 'water' : ''; }
  function nearestNode(x, z, any) { let b = 1e18, k = 0; nodes.forEach((n, i) => { if (!any && !n.ok) return; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < b) { b = d; k = i; } }); return k; }
  function route(x, z, tx, tz) {
    const s = nearestNode(x, z), t = nearestNode(tx, tz), D = new Map([[t, 0]]), P = new Map(), heap = [[0, t]], done = new Set(); // searched from the target back
    while (heap.length) { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1; if (l >= heap.length) break; if (l + 1 < heap.length && heap[l + 1][0] < heap[l][0]) l++; if (heap[l][0] >= heap[i][0]) break;[heap[l], heap[i]] = [heap[i], heap[l]]; i = l; } }
      const [d, u] = top; if (done.has(u)) continue; done.add(u); if (u === s) break;
      for (const [v, L] of nodes[u].e) { const nd = d + L; if (nd < (D.has(v) ? D.get(v) : 1e18)) { D.set(v, nd); P.set(v, u); heap.push([nd, v]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break;[heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } } } }
    const out = []; let u = s; while (u !== undefined) { out.push([nodes[u].x, nodes[u].z]); u = P.get(u); }
    // Skip the first node when the player is already past it.
    if (out.length > 1 && segDist(x, z, ...out[0], ...out[1]) < Math.hypot(out[0][0] - x, out[0][1] - z) - .5) out.shift();
    out.push([tx, tz]); return out;
  }
  function showRoute(x, z, path) {
    let need = 5, cx = x, cz = z, n = 0;
    for (const [px, pz] of path) { let L = Math.hypot(px - cx, pz - cz); while (L >= need && n < chevrons.length) { const f = need / L; cx += (px - cx) * f; cz += (pz - cz) * f; L -= need; const c = chevrons[n++]; c.visible = true; c.position.set(cx, .06, cz); c.rotation.y = Math.atan2(-(px - cx || .001), -(pz - cz || .001)); need = 5; } need -= L; cx = px; cz = pz; if (n >= chevrons.length) break; }
    for (; n < chevrons.length; n++) chevrons[n].visible = false;
  }

  // ---------- people and things ----------
  function figure({ coat = 0x35507a, skin = 0xe3b18f, trousers = 0x2a2d3a, hat = 0xa8322a, devil = false, plain = false } = {}) {
    const g = new T.Group(), M = c => new T.MeshLambertMaterial({ color: c }), add = (geo, c, x, y, z) => { const m = new T.Mesh(geo, M(c)); m.position.set(x, y, z); g.add(m); return m; };
    g.legs = [-.13, .13].map(x => { const p = new T.Group(); p.position.set(x, .85, 0); const m = new T.Mesh(new T.CylinderGeometry(.1, .08, .85, 8), M(trousers)); m.position.y = -.42; const s = new T.Mesh(new T.BoxGeometry(.17, .12, .3), M(0x20222b)); s.position.set(0, -.8, .06); p.add(m, s); g.add(p); return p; });
    add(new T.CylinderGeometry(.2, .32, .8, 10), coat, 0, 1.15, 0); g.arms = [-.3, .3].map(x => { const p = new T.Group(); p.position.set(x, 1.45, 0); const m = new T.Mesh(new T.CylinderGeometry(.075, .065, .65, 7), M(coat)); m.position.y = -.3; const h = new T.Mesh(new T.SphereGeometry(.08, 8, 6), M(skin)); h.position.y = -.65; p.add(m, h); p.rotation.z = x > 0 ? .15 : -.15; g.add(p); return p; });
    g.head = add(new T.SphereGeometry(.2, 14, 12), skin, 0, 1.76, 0); if (!plain) add(new T.SphereGeometry(.035, 6, 5), skin, 0, 1.74, .2); if (!plain) for (const x of [-.07, .07]) add(new T.SphereGeometry(.028, 6, 5), devil ? 0xffe27a : 0x1a1a22, x, 1.8, .175);
    if (devil) { for (const s of [-1, 1]) { const h = add(new T.ConeGeometry(.05, .3, 7), 0x211a20, s * .13, 2, 0); h.rotation.z = -s * .4; } add(new T.ConeGeometry(.08, .22, 6), 0x211a20, 0, 1.58, .13).rotation.x = Math.PI; const t = add(new T.TorusGeometry(.4, .03, 6, 14, 3.4), skin, 0, .75, -.45); t.rotation.y = Math.PI / 2; }
    else { add(new T.CylinderGeometry(.15, .21, .17, 12), hat, 0, 1.93, 0); if (SUMMER) add(new T.CylinderGeometry(.33, .34, .025, 18), 0xe6cf8e, 0, 1.87, 0); else add(new T.SphereGeometry(.06, 8, 6), 0xffffff, 0, 2.05, 0); add(new T.TorusGeometry(.15, SUMMER ? .025 : .06, 8, 14), hat, 0, 1.56, 0).rotation.x = Math.PI / 2; }
    g.scale.setScalar(1.02); return g;
  }
  // The player's own figure. With a photo, the face is wrapped around the front of the head.
  function avatar(face, coat = 0x2f6f73) {
    const g = new T.Group(), f = figure({ coat, hat: 0xa8322a, plain: !!face, skin: face ? face.skin : undefined }); g.add(f); g.fig = f;
    if (face) {
      const t = new T.CanvasTexture(face.canvas), m = new T.Mesh(new T.SphereGeometry(.212, 28, 22, Math.PI * .14, Math.PI * .72, Math.PI * .2, Math.PI * .68), new T.MeshBasicMaterial({ map: t, transparent: true, color: 0xe6e6ee }));
      f.head.scale.set(1.12, 1.25, 1.12); m.scale.set(1.12, 1.25, 1.12); m.position.set(0, 1.76, 0); const cap = new T.Mesh(new T.SphereGeometry(.216, 20, 14, Math.PI * .97, Math.PI * 1.06, 0, Math.PI * .72), new T.MeshLambertMaterial({ color: 0xa8322a, side: T.DoubleSide })); cap.scale.copy(m.scale); cap.position.copy(m.position); const h = [null, ...f.children.slice(-3)]; h[1].position.y += .06; h[2].position.y += .06; h[1].scale.set(1.15, 1, 1.15); h[3].position.y -= .04; f.add(m, cap);
    }
    const b = g.bike = new T.Group(), M = new T.MeshLambertMaterial({ color: 0x1d2433 }), wheel = z => { const w = new T.Mesh(new T.TorusGeometry(.34, .03, 6, 22), M); w.rotation.y = Math.PI / 2; w.position.set(0, .36, z); b.add(w); }, bar = (y1, z1, y2, z2, c = M) => { const L = Math.hypot(y2 - y1, z2 - z1), r = new T.Mesh(new T.CylinderGeometry(.025, .025, L, 6), c); r.position.set(0, (y1 + y2) / 2, (z1 + z2) / 2); r.rotation.x = Math.atan2(z2 - z1, y2 - y1); b.add(r); }, red = new T.MeshLambertMaterial({ color: 0xa8322a });
    wheel(-.55); wheel(.55); bar(.36, -.55, .85, -.2, red); bar(.36, -.55, .36, 0, red); bar(.36, 0, .85, -.2, red); bar(.36, 0, .85, .42, red); bar(.36, .55, 1.12, .4, red); const hb = new T.Mesh(new T.BoxGeometry(.6, .04, .04), M), sd = new T.Mesh(new T.BoxGeometry(.18, .06, .28), M); hb.position.set(0, 1.12, .38); sd.position.set(0, .9, -.2); b.add(hb, sd); g.add(b);
    g.traverse(o => o.frustumCulled = false); return g;
  }
  function nameTag(text, y = 2.6) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), F = '700 44px "Alegreya Sans",sans-serif'; g.font = F; c.width = Math.ceil(g.measureText(text).width) + 40; c.height = 64; g.font = F; g.fillStyle = '#f7f9fc'; g.fillRect(0, 0, c.width, 64); g.fillStyle = '#1d2433'; g.fillText(text, 20, 47);
    const t = new T.CanvasTexture(c); t.minFilter = T.LinearFilter; const s = new T.Sprite(new T.SpriteMaterial({ map: t, fog: false })); s.scale.set(c.width / 64 * .34, .34, 1); s.position.y = y; return s;
  }
  function remove(o) { scene.remove(o); o.traverse(m => { m.geometry && m.geometry !== T.Sprite.prototype.geometry && !m.isSprite && m.geometry.dispose(); if (m.material) { m.material.map && m.material.map !== glowTex && m.material.map.dispose(); m.material.dispose(); } }); }
  function bell(s = 1) { const g = new T.Group(), m = new T.MeshLambertMaterial({ color: 0xd9a441, emissive: 0x4a3208, side: T.DoubleSide }); g.add(new T.Mesh(new T.LatheGeometry([[0, 1], [.25, .98], [.33, .8], [.38, .4], [.5, .12], [.62, 0]].map(p => new T.Vector2(...p)), 18), m)); const c = new T.Mesh(new T.SphereGeometry(.12, 10, 8), m); g.add(c); g.scale.setScalar(s); return g; }
  function props() {
    const M = (c, e = 0) => new T.MeshLambertMaterial({ color: c, emissive: e }), add = (geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); scene.add(o); return o; };
    // Statue of the devil on its plinth
    add(new T.CylinderGeometry(.8, 1, .9, 8), M(0x8d93a3), 13.8, .45, -26.7); const d = figure({ coat: 0x4b6b62, skin: 0x5a7f74, trousers: 0x3f5b53, devil: true }); d.position.set(13.8, .9, -26.7); d.scale.setScalar(1.15); d.arms[1].rotation.x = -2.6; scene.add(d); const b = bell(.5); b.position.set(14.2, 3.4, -26.3); scene.add(b);
    // Wayside cross
    const wood = M(0x6b5148), cx = 51.8, cz = 347.1; add(new T.BoxGeometry(.22, 3.4, .22), wood, cx, 1.7, cz); add(new T.BoxGeometry(1.7, .2, .2), wood, cx, 2.7, cz); add(new T.CylinderGeometry(.7, .8, .5, 8), M(0xa3a9b8), cx, .25, cz); scene.add(glow([cx, .8, cz + .6, cx + .4, .7, cz + .5], 0xff8a50, 1.6));
    // Football goals on the main pitch
    const pole = M(0xffffff, 0x555555), P = [[151.8, -455.4], [79.4, -474.4]]; const pit = map.areas.filter(a => a.k === 'pitch').sort((a, q) => Math.abs(area(q.p)) - Math.abs(area(a.p)))[0];
    if (pit) { const v = pts(pit.p); let e = v.map((p, i) => [p, v[(i + 1) % v.length]]).map(([p, q]) => ({ p, q, L: Math.hypot(q[0] - p[0], q[1] - p[1]) })).sort((p, q) => q.L - p.L).slice(2, 4); for (const { p, q, L } of e) { const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, g = new T.Group(); for (const s of [-3.66, 3.66]) { const m = new T.Mesh(new T.BoxGeometry(.12, 2.44, .12), pole); m.position.set(s, 1.22, 0); g.add(m); } const t = new T.Mesh(new T.BoxGeometry(7.4, .12, .12), pole); t.position.y = 2.44; g.add(t); g.position.set(x, 0, z); g.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); scene.add(g); } }
    // Barge waiting near the locks
    const ship = new T.Group(), hull = new T.Mesh(new T.BoxGeometry(60, 3, 9), M(0x2c3142)), cab = new T.Mesh(new T.BoxGeometry(8, 4, 7), M(0xf0f0ee, 0x332a18)), hold = new T.Mesh(new T.BoxGeometry(42, 1, 7), M(0xa8322a)); hull.position.y = .8; cab.position.set(-23, 4, 0); hold.position.set(5, 2.7, 0); ship.add(hull, cab, hold); ship.position.set(1010, 0, -640); ship.rotation.y = -.55; scene.add(ship);
  }
  // Small secrets: a name carved into the lime tree, on the side you do not see from the road, and a shy snowman.
  const secrets = {};
  function hide() {
    const n = nodes[nearestNode(269.5, 376)], a = Math.atan2(269.5 - n.x, 376 - n.z), t = canvasTex(256, 160, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#e8d3b0'; g.lineCap = 'round'; g.lineWidth = 9; g.beginPath(); for (const [x, y, u, v] of [[40, 110, 40, 45], [40, 45, 72, 58], [72, 58, 42, 80], [48, 80, 78, 110], [112, 45, 112, 110], [146, 110, 150, 45], [150, 45, 176, 84], [176, 84, 202, 45], [202, 45, 208, 110], [40, 134, 206, 130]]) { g.moveTo(x, y); g.lineTo(u, v); } g.stroke(); });
    const c = new T.Mesh(new T.CylinderGeometry(1.17, 1.24, .8, 12, 1, true, a - .5, 1), new T.MeshBasicMaterial({ map: t, transparent: true })); c.position.set(269.5, 1.6, 376); scene.add(c); secrets.carving = a;
    const s = nodes[nearestNode(-150, 150)], q = [-74.7, 173.4];
    const g = new T.Group(), W = new T.MeshLambertMaterial({ color: 0xffffff }), K = new T.MeshLambertMaterial({ color: 0x1d2433 }), ball = (r, y, m, x = 0, z = 0) => { const o = new T.Mesh(new T.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); g.add(o); }; ball(.55, .45, W); ball(.4, 1.2, W); ball(.27, 1.75, W); for (const x of [-.09, .09]) ball(.035, 1.82, K, x, .245); for (const y of [1.1, 1.3]) ball(.04, y, K, 0, .4);
    const nose = new T.Mesh(new T.ConeGeometry(.05, .3, 8), new T.MeshLambertMaterial({ color: 0xe07b2c })); nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.74, .4); const hat = new T.Mesh(new T.CylinderGeometry(.2, .2, .32, 14), K), brim = new T.Mesh(new T.CylinderGeometry(.34, .34, .04, 14), K); hat.position.y = 2.13; brim.position.y = 1.97; g.add(nose, hat, brim); g.position.set(q[0], 0, q[1]); g.rotation.y = Math.atan2(s.x - q[0], s.z - q[1]); scene.add(g);
    if (SUMMER) { g.children.forEach(o => o.visible = o === nose || o === hat || o === brim); nose.position.set(.35, .08, .35); hat.position.set(-.2, .24, 0); brim.position.set(-.2, .08, 0); const pool = new T.Mesh(new T.CircleGeometry(1, 22), new T.MeshLambertMaterial({ color: 0xbfe0f2 })); pool.rotation.x = -Math.PI / 2; pool.scale.set(1.1, .8, 1); pool.position.y = .04; g.add(pool); } secrets.snowman = { x: q[0], z: q[1] };
  }
  // The way over the lock gates to the island with the weir. It is not in the map data; without it nobody could walk back from there.
  const GATES = { k: 'path', w: 2.4, n: '', p: [1240.5, -436.7, 1246, -454, 1254, -468, 1261, -480, 1269, -494, 1346, -507, 1354, -521, 1378, -546, 1376, -562, 1362, -572, 1352, -581] };
  // Things to see at the shortcuts: the weir in the Maas (simplified) and the playground 't Bruuske.
  function sights() {
    const M = (c, e = 0) => new T.MeshLambertMaterial({ color: c, emissive: e }), stone = M(0x9aa0ab), steel = M(0x3f6f8f, 0x0a141c), red = M(0xa8322a), yellow = M(0xe0a526, 0x2a1c05), wood = M(0x6b5148);
    const box = (g, w, h, d, m, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; }, tube = (g, r, a, b, m) => { const p = new T.Vector3(...a), q = new T.Vector3(...b), o = new T.Mesh(new T.CylinderGeometry(r, r, p.distanceTo(q), 8), m); o.position.copy(p).add(q).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize()); g.add(o); };
    const w = new T.Group(), L = 98, foam = M(0xf4f8fc, 0x39424e); for (let i = 0; i <= 4; i++) { const x = -L / 2 + i * L / 4; box(w, 4, 9, 11, stone, x, 3, 0); box(w, 2.4, 7, 3, stone, x, 11, 0); } box(w, L + 4, .7, 4, steel, 0, 14.6, 0); box(w, L + 4, .5, 3, stone, 0, 7.6, 3.4); for (let i = 0; i < 4; i++) { const x = -L / 2 + (i + .5) * L / 4; box(w, L / 4 - 4, 4.6, .8, steel, x, 2.2, 0); box(w, L / 4 - 4, .5, 5, foam, x, .1, -3.6); }
    { const p = []; for (let i = 0; i <= 8; i++) p.push(-L / 2 + i * L / 8, 8.6, 4.4); w.add(glow(p, 0xffd9a0, 1.6)); } w.position.set(1431, 0, -605); w.rotation.y = Math.atan2(79, 54); scene.add(w);
    const s = new T.Group(); for (const x of [-2.2, 2.2]) for (const z of [-1, 1]) tube(s, .06, [x, 2.5, 0], [x, 0, z], red); tube(s, .06, [-2.2, 2.5, 0], [2.2, 2.5, 0], red); for (const x of [-1, 1]) { for (const d of [-.25, .25]) tube(s, .015, [x + d, 2.5, 0], [x + d, .55, 0], steel); box(s, .62, .06, .28, wood, x, .55, 0); } s.position.set(388, 0, 201); s.rotation.y = 1.2; scene.add(s);
    const g = new T.Group(); for (const x of [-.45, .45]) { tube(g, .05, [x, 0, -.5], [x, 2.6, 0], yellow); tube(g, .05, [x, 1.9, 0], [x, .25, 3.4], red); } for (let i = 1; i < 6; i++) tube(g, .035, [-.45, i * .36, -.5 + i * .09], [.45, i * .36, -.5 + i * .09], yellow); const b = box(g, .86, .05, 3.8, steel, 0, 1.06, 1.7); b.rotation.x = Math.atan2(1.65, 3.4); g.position.set(387, 0, 210); g.rotation.y = -1; scene.add(g);
  }
  // Billboards along the road. Each entry: x, z, direction, ground colour, letter colour, big line, small line, and 'ball' for a football field or 'music' for a concert behind the text.
  const BOARDS = [
    [63.2, -74.7, 2, '#a8322a', '#ffe9c2', 'Bakkerij RIM', SUMMER ? 'Verse aardbeievlaai' : 'Verse oliebolle, elken dag'],
    [104.8, 110, -2.57, '#1f5c4a', '#f7f9fc', 'Stem RIM', 'Lijst 1: mir sneeuw vur Sambèk'],
    [181.6, 238.1, -2.47, '#ffd27a', '#1d2433', 'Café De Kauwe RIM', 'Kom d’r in, dan kunde d’r uit kieke'],
    [129.8, -235.4, -1.15, '#22488a', '#ffd27a', 'RIM Fietse', 'Ok vur oew velge. Rap, rapper, RIM'],
    [455.3, -242.9, -1.23, '#7a2f5d', '#ffe3f1', 'RIM’s IJs', SUMMER ? 'Rap, vur ie smilt' : 'Ok lekker mi Kerst'],
    [843, -480.9, -2.19, '#f7f9fc', '#a8322a', 'VERMIST: klökske', 'Gezien? Zeg ’t tege RIM'],
    [-57.9, 123.3, 2.78, '#2d3850', '#ffffff', 'RIM Sneeuwpoppe', SUMMER ? 'Uitverkaup: alles smilt' : 'Kiek achterum, bij de vijver'],
    [-116.9, 243.4, 2.7, '#7a2f22', '#ffe9c2', 'De Metworst', 'Carnavalsmondag, op ’t Vortums Veld'],
    [327.9, 112.9, .5, '#ffd27a', '#7a2f22', 'Vrijgezel? Mi ’n pèrd?', 'Riej mee um de Metworst!'],
    [274.5, -54.6, 2.12, '#24483b', '#ffe9c2', 'Te ruil: pèrd', 'Vur ’n metworst meugde ’m hebbe'],
    [-27.8, -197.2, -2.69, '#f7f9fc', '#7a2f22', 'RIM’s Metworst', 'Per meter, want ’t is nog wijd'],
    [260.5, 323.8, -2.6, '#22488a', '#ffd27a', 'Pas op: pèrd!', 'Hij löpt achter z’n metworst aon'],
    [61.7, 30.1, -2.74, '#7a2f22', '#ffd27a', 'Koning van de Metworst', 'Drie keer winne? Dan zedde keizer'],
    [159, -297, Math.atan2(147.4 - 159, -307.4 + 297), '#5b3a24', '#ffe9c2', 'Sam-Sam', 'Hier kortbij ston vruuger ’t houte jeugdhuus'],
    [129, 105, Math.atan2(117 - 129, 113 - 105), '#22488a', '#ffd27a', 'De Bolster', 'De basisschool van Sambèk'],
    [386, 193, Math.atan2(366 - 386, 206 - 193), '#ffd27a', '#7a2f22', '’t Bruuske', 'Ok vur grote kender'],
    [88.2, -1.1, .38, '#1f7a3d', '#ffffff', 'Sambeek All Stars', 'Aanstaonde zaoterdag: voetballe!', 'ball'],
    ...(SUMMER ? [] : [[31, -13, -2.6, '#6e1420', '#ffe9c2', 'Kerstconcert', 'Harmonie Semper Unitas', 'music'], [85, 80, -2.5, '#6e1420', '#ffe9c2', 'Kerstconcert', 'Harmonie Semper Unitas', 'music']])
  ];
  // The big sign for the Lindefeesten on the Pastoor de Vochtplein, with a cloth banner for the band under it.
  function festival() {
    const g = new T.Group(), wood = new T.MeshLambertMaterial({ color: 0x4a3b38 }), F = '"Grenze Gotisch",Georgia,serif', S = '"Alegreya Sans",sans-serif', bar = (w, h, d, x, y) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), wood); m.position.set(x, y, 0); g.add(m); };
    const put = (c, text, size, font, x, y, max) => { text = Lang.tr(text); c.font = `600 ${size}px ${font}`; c.font = `600 ${Math.floor(size * Math.min(1, max / c.measureText(text).width))}px ${font}`; c.fillText(text, x, y); };
    const poster = canvasTex(1024, 512, (c, w, h) => {
      const l = c.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#2a1650'); l.addColorStop(1, '#8a2a63'); c.fillStyle = l; c.fillRect(0, 0, w, h);
      for (const [x, a, f] of [[120, .25, '#ffd27a'], [380, -.18, '#7fe0c8'], [660, .16, '#ff9ac0'], [910, -.28, '#ffd27a']]) { c.save(); c.translate(x, h); c.rotate(a); c.globalAlpha = .2; c.fillStyle = f; c.beginPath(); c.moveTo(-8, 0); c.lineTo(-90, -620); c.lineTo(90, -620); c.lineTo(8, 0); c.fill(); c.restore(); }
      c.fillStyle = '#5b3a24'; c.fillRect(152, 250, 36, 190); c.fillStyle = '#4f9a3c'; for (const [x, y, r] of [[170, 160, 92], [100, 215, 62], [240, 215, 62]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } c.fillStyle = '#ffe9a8'; for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(170 + Math.cos(i * 2.4) * (24 + i * 3.6), 185 + Math.sin(i * 2.4) * (16 + i * 2.8), 5, 0, 7); c.fill(); }
      c.textAlign = 'center'; c.fillStyle = '#ffe9c2'; put(c, 'De Lindefeesten', 150, F, 645, 215, 680); c.fillStyle = '#fff'; put(c, 'Hil Sambèk viert fist', 66, S, 645, 315, 640); c.fillStyle = '#ffd27a'; put(c, 'Muziek, dansen en ’n pilske', 46, S, 645, 392, 640);
      c.fillStyle = '#1b0f36'; for (let x = 0; x < w; x += 34) { c.beginPath(); c.arc(x + 17, h - 12, 19 + (x * 7 % 9), 0, 7); c.fill(); if (x % 3 === 0) c.fillRect(x + 28, h - 66, 7, 60); }
    });
    const cloth = canvasTex(1024, 220, (c, w, h) => { c.fillStyle = '#f4efe2'; c.fillRect(0, 0, w, h); c.fillStyle = '#c23a30'; c.fillRect(0, 0, w, 16); c.fillRect(0, h - 16, w, 16); c.textAlign = 'center'; c.fillStyle = '#1b0f36'; put(c, 'THE HODGE', 142, S, 640, 146, 700); c.fillStyle = '#c23a30'; put(c, 'Live op ’t podium!', 40, S, 640, 192, 600); c.save(); c.translate(150, 112); c.rotate(-.6); c.beginPath(); c.ellipse(-30, 0, 44, 36, 0, 0, 7); c.ellipse(22, 0, 32, 27, 0, 0, 7); c.fill(); c.fillStyle = '#1b0f36'; c.beginPath(); c.arc(-4, 0, 12, 0, 7); c.fill(); c.fillRect(40, -6, 118, 12); c.fillRect(150, -13, 34, 26); c.restore(); });
    const mat = m => new T.MeshBasicMaterial({ map: m, color: 0xf2f2f2 }); const pm = mat(poster), cm = mat(cloth);
    for (const s of [1, -1]) { const p = new T.Mesh(new T.PlaneGeometry(6.4, 3.2), pm); p.position.set(0, 4.15, s * .09); p.rotation.y = s > 0 ? 0 : Math.PI; const q = new T.PlaneGeometry(6, 1.29, 24, 1), a = q.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 2.1) * .05); const b = new T.Mesh(q, cm); b.position.set(0, 1.82, s * .1); b.rotation.y = p.rotation.y; g.add(p, b); }
    bar(6.7, 3.45, .12, 0, 4.15); bar(.2, 6, .2, -3.35, 3); bar(.2, 6, .2, 3.35, 3);
    const lp = []; for (let i = 0; i <= 14; i++) for (const y of [2.5, 5.85]) lp.push(-3.3 + i * .471, y, .16, -3.3 + i * .471, y, -.16); g.add(glow(lp, 0xffd27a, .55)); g.position.set(FEST[0], 0, FEST[1]); g.rotation.y = FEST[2]; scene.add(g);
  }
  const FEST = [77.5, 3.2, .38];
  let hang = () => { }; function boards() {
    const wood = new T.MeshLambertMaterial({ color: 0x4a3b38 }), box = (w, h, d, x, y, g) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), wood); m.position.set(x, y, 0); g.add(m); };
    const paint = ([x, z, a, bg, ink, big, small, extra]) => {
      const t = canvasTex(768, 400, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 8; g.strokeRect(18, 18, w - 36, h - 36);
        if (extra === 'ball') {
          g.fillStyle = '#ffffff14'; for (let i = 0; i < 6; i += 2) g.fillRect(22 + i * 121, 22, 121, h - 44); g.strokeStyle = '#ffffff40'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, 22); g.lineTo(w / 2, h - 22); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, 105, 0, 7); g.stroke();
          g.save(); g.translate(w / 2, 72); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 38, 0, 7); g.fill(); g.clip(); g.fillStyle = '#1d2433'; const five = (cx, cy, r, t) => { g.beginPath(); for (let i = 0; i < 5; i++) g.lineTo(cx + Math.cos(t + i * 1.2566) * r, cy + Math.sin(t + i * 1.2566) * r); g.fill(); }; five(0, 0, 14, -1.57); for (let i = 0; i < 5; i++) { const t = -1.57 + i * 1.2566; five(Math.cos(t) * 37, Math.sin(t) * 37, 14, t + Math.PI); } g.restore();
          g.fillStyle = '#ffd27a'; g.font = '700 52px sans-serif'; g.textAlign = 'center'; for (const x of [-210, -130, 130, 210]) g.fillText('★', w / 2 + x, 90);
        }
        if (extra === 'music') {
          const l = g.createRadialGradient(w / 2, 60, 20, w / 2, 60, 420); l.addColorStop(0, '#c23a3a'); l.addColorStop(1, '#c23a3a00'); g.fillStyle = l; g.fillRect(22, 22, w - 44, h - 44); g.strokeStyle = '#ffd27a55'; g.lineWidth = 3; for (let i = 0; i < 5; i++) { g.beginPath(); for (let x = 24; x <= w - 24; x += 12) g.lineTo(x, 48 + i * 13 + Math.sin(x / 95) * 12); g.stroke(); }
          g.fillStyle = g.strokeStyle = '#ffd27a'; g.lineWidth = 6; [90, 180, 275, 480, 580, 675].forEach((x, i) => { const y = 92 - (i * 29 % 34) + Math.sin(x / 95) * 12; g.beginPath(); g.ellipse(x, y, 13, 9, -.35, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + 11, y - 3); g.lineTo(x + 11, y - 46); if (i % 2) g.quadraticCurveTo(x + 32, y - 34, x + 24, y - 14); g.stroke(); });
          g.font = '700 74px sans-serif'; g.textAlign = 'center'; g.fillText('★', w / 2, 100);
        }
        g.fillStyle = ink; g.textAlign = 'center'; const line = (text, size, weight, family, y) => { text = Lang.tr(text); g.font = `${weight} ${size}px ${family}`; g.font = `${weight} ${Math.floor(size * Math.min(1, (w - 90) / g.measureText(text).width))}px ${family}`; g.fillText(text, w / 2, y); }; line(big, 136, 600, '"Grenze Gotisch",Georgia,serif', 210); line(small, 56, 700, '"Alegreya Sans",sans-serif', 315); });
      const g = new T.Group(), m = new T.MeshBasicMaterial({ map: t, color: 0xe4e4ea }); for (const r of [0, Math.PI]) { const f = new T.Mesh(new T.PlaneGeometry(3.6, 1.88), m); f.rotation.y = r; f.position.set(0, 2.25, r ? -.07 : .07); g.add(f); } box(3.76, 2.04, .1, 0, 2.25, g); box(.14, 1.4, .14, -1.4, .7, g); box(.14, 1.4, .14, 1.4, .7, g); const snowy = new T.Mesh(new T.BoxGeometry(3.8, .1, .24), new T.MeshLambertMaterial({ color: SUMMER ? 0x4a3b38 : 0xffffff })); snowy.position.y = 3.31; g.add(snowy); g.position.set(x, 0, z); g.rotation.y = a; scene.add(g); };
    // Painted one by one when a player comes near. The lettering needs the web fonts; without them after 3 seconds, ordinary letters will do.
    const todo = [[...FEST, 'fest'], ...BOARDS]; let fonts; hang = (px, pz) => { const far = b => Math.hypot(b[0] - px, b[1] - pz); let i = -1; todo.forEach((b, k) => { if (far(b) < (i < 0 ? 260 : far(todo[i]))) i = k; }); if (i < 0) return; const [b] = todo.splice(i, 1); (fonts ??= Promise.race([Promise.all([document.fonts.load('600 40px "Grenze Gotisch"', 'RIM'), document.fonts.load('700 40px "Alegreya Sans"', 'RIM')]), new Promise(ok => setTimeout(ok, 3000))]).catch(() => { })).then(() => b[3] === 'fest' ? festival() : paint(b)); };
  }
  const goldSnow = on => { snow.material.color.set(on ? 0xffd25e : 0xffffff); snow.material.size = on ? .2 : .09; };
  const markers = [];
  function marker(x, z) { const g = new T.Group(), m = new T.MeshBasicMaterial({ color: 0xa8322a }), pin = new T.Mesh(new T.SphereGeometry(.45, 16, 12), m), tip = new T.Mesh(new T.ConeGeometry(.4, .95, 16), m), dot = new T.Mesh(new T.SphereGeometry(.2, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff })); tip.rotation.x = Math.PI; tip.position.y = -.65; g.add(pin, tip); for (const s of [-1, 1]) { const d = dot.clone(); d.position.z = s * .32; g.add(d); } g.position.set(x, 4, z); scene.add(g); markers.push(g); return g; }

  function init(data, canvas) {
    data.roads.push(GATES); map = data; box.push(...map.box); scene = new T.Scene(); scene.background = canvasTex(4, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); (SUMMER ? [[0, '#3d83c4'], [.28, '#8fc0e2'], [.43, '#f3d9a8'], [.5, '#e9d8b8'], [1, '#e9d8b8']] : [[0, '#1b2348'], [.3, '#3d4a7c'], [.5, '#7481aa'], [1, '#7481aa']]).forEach(c => l.addColorStop(...c)); g.fillStyle = l; g.fillRect(0, 0, w, h); });
    scene.fog = new T.FogExp2(SKY, .0027); camera = new T.PerspectiveCamera(70, 1, .1, 1600); camera.rotation.order = 'YXZ';
    renderer = new T.WebGLRenderer({ canvas, antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.4 : 1.75));
    scene.add(SUMMER ? new T.HemisphereLight(0xfff6e6, 0x93a272, .82) : new T.HemisphereLight(0xcfdcff, 0x8a90b0, .85)); const moon = new T.DirectionalLight(SUMMER ? 0xffd9a0 : 0xe6ecff, SUMMER ? .6 : .45); moon.position.set(-300, SUMMER ? 220 : 400, 200); scene.add(moon);
    network(); ground(); trees(); props(); sights(); hide(); boards();
    const sh = new T.Shape(); [[0, 1], [.95, 0], [.95, -.5], [0, .45], [-.95, -.5], [-.95, 0]].forEach((p, i) => i ? sh.lineTo(...p) : sh.moveTo(...p)); const cg = new T.ShapeGeometry(sh); cg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 7; i++) { const c = new T.Mesh(cg, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .92 - i * .1, side: T.DoubleSide, fog: false, depthWrite: false })); c.visible = false; c.renderOrder = 2; scene.add(c); chevrons.push(c); }
    const sp = []; for (let i = 0; i < (SUMMER ? 160 : matchMedia('(pointer: coarse)').matches ? 700 : 1400); i++) sp.push(rnd() * 60 - 30, rnd() * 24, rnd() * 60 - 30); snow = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(sp, 3)), new T.PointsMaterial({ color: 0xffffff, size: .09, transparent: true, opacity: .85 })); snow.frustumCulled = false; scene.add(snow);
    addEventListener('resize', resize); resize();
  }
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  // Slow phones get fewer pixels instead of a jerky picture; it recovers when there is room again.
  let slow = 0, frames = 0; const best = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.6 : 1.75);
  function pace(ms) { if (ms > 250) return; slow += ms; if (++frames < 45) return; const avg = slow / frames, r = renderer.getPixelRatio(); slow = frames = 0; const to = avg > 30 ? Math.max(.8, r * .85) : avg < 18 ? Math.min(best, r * 1.08) : r; if (Math.abs(to - r) > .02) { renderer.setPixelRatio(to); resize(); } }
  function render(dt) { const a = snow.geometry.attributes.position; for (let i = 1; i < a.array.length; i += 3) { a.array[i] -= dt * (SUMMER ? .2 : 1.7); if (a.array[i] < 0) a.array[i] += 24; } a.needsUpdate = true; snow.visible = camera.position.x < 2500; snow.position.set(Math.round(camera.position.x / 8) * 8, 0, Math.round(camera.position.z / 8) * 8); renderer.render(scene, camera); }
  function pick(px, py) { const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), camera); const d = r.ray.direction, o = r.ray.origin; if (d.y > -.01) return null; const t = -o.y / d.y; return t > 70 ? null : [o.x + d.x * t, o.z + d.z * t]; }
  const toLL = (x, z) => ({ lat: map.origin[0] - z / map.origin[2], lng: map.origin[1] + x / map.origin[3] }), toXZ = (lat, lng) => [(lng - map.origin[1]) * map.origin[3], -(lat - map.origin[0]) * map.origin[2]];
  return { init, summer: SUMMER, canvasTex, glow, set room(f) { room = f; }, hang: (x, z) => hang(x, z), around, at, set onTile(f) { onTile = f; }, all: () => around(500, 100, 1e5), secrets, goldSnow, render, pace, pick, blocked, route, showRoute, streetName, figure, avatar, nameTag, remove, bell, marker, markers, toLL, toXZ, nearestNode, get nodes() { return nodes; }, get scene() { return scene; }, get camera() { return camera; }, get map() { return map; }, get renderer() { return renderer; } };
})();
