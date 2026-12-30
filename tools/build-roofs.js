// Adds measured roofs to the houses in site/tiles/. Data: 3DBAG by the 3D geoinformation group (TU Delft) and 3DGI, CC BY 4.0.
// Usage: node tools/build-roofs.js [cache.json]   Run it again after tools/build-map.js, which writes the houses without roofs.
// Each house gets r: roof planes, each a list of rings [x, z, y, ...] in whole centimetres (the first ring is the outline, others are holes), and y: the year it was built.
const fs = require('fs'), path = require('path');
const URL_ = 'https://archive.3dbag.nl/v20250903/api/features/collections/pand/items';
const site = path.join(__dirname, '../site'), map = JSON.parse(fs.readFileSync(path.join(site, 'map.json'))), [LAT0, LON0, KY, KX] = map.origin, cache = process.argv[2];
// The source uses the Dutch grid (RD). The village is small enough for a straight conversion, measured out from the origin of the map.
const rd = (lat, lon) => { const f = .36 * (lat - 52.1551744), l = .36 * (lon - 5.38720621); return [155000 + 190094.945 * l - 11832.228 * f * l - 114.221 * f * f * l - 32.391 * l ** 3 - .705 * f - 2.34 * f ** 3 * l - .608 * f * l ** 3 - .008 * l * l + .148 * f * f * l ** 3, 463000 + 309056.544 * f + 3638.893 * l * l + 73.077 * f * f - 157.984 * f * l * l + 59.788 * f ** 3 + .433 * l - 6.439 * f * f * l * l - .032 * f * l + .092 * l ** 4 - .054 * f * l ** 4]; };
const O = rd(LAT0, LON0), E = rd(LAT0, LON0 + 1000 / KX).map((v, i) => (v - O[i]) / 1000), Z = rd(LAT0 - 1000 / KY, LON0).map((v, i) => (v - O[i]) / 1000), D = E[0] * Z[1] - E[1] * Z[0], xz = ([x, y]) => { const a = x - O[0], b = y - O[1]; return [(a * Z[1] - b * Z[0]) / D - .18, (b * E[0] - a * E[1]) / D + .24]; }; // .18 and .24: measured difference with the houses on the map
const pip = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
const area = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };

async function fetchAll() {
  if (cache && fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache));
  const [x0, z0, x1, z1] = map.box, N = 8, M = 6, jobs = [], got = new Map(); for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const p = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, b]) => { const x = x0 + (x1 - x0) * a / N, z = z0 + (z1 - z0) * b / M; return [O[0] + E[0] * x + Z[0] * z, O[1] + E[1] * x + Z[1] * z]; }); jobs.push([Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))].map(Math.round)); }
  const work = async () => { for (let b; b = jobs.shift();) for (let url = `${URL_}?limit=100&bbox=${b}`; url;) {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('3DBAG ' + r.status); const j = await r.json(), m = j.metadata && j.metadata.transform || j.transform;
    for (const f of j.features) { const tr = f.transform || m, at = v => f.vertices[v].map((n, i) => n * tr.scale[i] + tr.translate[i]), a = (Object.values(f.CityObjects).find(o => o.type === 'Building') || {}).attributes || {}, roofs = [];
      for (const o of Object.values(f.CityObjects)) for (const g of o.geometry || []) { if (String(g.lod) !== '2.2') continue; const shells = g.type === 'Solid' ? g.boundaries : [g.boundaries], val = g.type === 'Solid' ? g.semantics.values : [g.semantics.values]; shells.forEach((s, k) => s.forEach((rings, n) => { const u = g.semantics.surfaces[val[k][n]]; if (u && u.type === 'RoofSurface') roofs.push(rings.map(q => q.map(at))); })); }
      got.set(f.id, { id: f.id, year: a.oorspronkelijkbouwjaar, base: a.b3_h_maaiveld, roofs }); }
    const next = (j.links || []).find(l => l.rel === 'next'); url = next && j.features.length ? next.href : null; } };
  await Promise.all([work(), work(), work(), work()]); const all = [...got.values()]; if (cache) fs.writeFileSync(cache, JSON.stringify(all)); return all;
}

(async () => {
  const planes = [], raw = await fetchAll();
  for (const f of raw) for (const poly of f.roofs) {
    const rings = poly.map(r => { const o = [], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > .04; for (const p of r) { const q = [...xz(p), p[2] - f.base]; if (!o.length || far(q, o[o.length - 1])) o.push(q); } while (o.length > 1 && !far(o[0], o[o.length - 1])) o.pop(); return o; }).filter((r, i) => r.length > 2 && (!i || Math.abs(area(r)) > .1)); if (!rings.length || Math.abs(area(rings[0])) < .1) continue;
    const out = rings.map(r => r.flatMap(p => [p[0], p[1], Math.max(.3, p[2])].map(v => Math.round(v * 100)))), A = Math.abs(area(rings[0])); let cx = 0, cz = 0; for (const p of rings[0]) { cx += p[0] / rings[0].length; cz += p[1] / rings[0].length; }
    planes.push({ out, A, cx, cz, id: f.id, year: f.year });
  }
  const pand = new Map(); for (const p of planes) (pand.get(p.id) || pand.set(p.id, []).get(p.id)).push(p); const used = new Set(); let houses = 0, fit = 0, size = 0;
  for (const k of map.tiles) {
    const file = path.join(site, 'tiles', k + '.json'), t = JSON.parse(fs.readFileSync(file));
    for (const b of t.buildings) {
      houses++; delete b.r; delete b.y; if (b.n === 'Sint-Janstoren') continue; const A = Math.abs(area(b.p.reduce((o, v, i) => (i % 2 ? o[o.length - 1].push(v) : o.push([v]), o), []))), mine = [];
      for (const [id, list] of pand) { if (used.has(id) || Math.hypot(list[0].cx - b.p[0], list[0].cz - b.p[1]) > 160) continue; let all = 0, inn = 0; for (const p of list) { all += p.A; if (pip(p.cx, p.cz, b.p)) inn += p.A; } if (inn > all * .6) mine.push([id, list, all]); }
      const sum = mine.reduce((s, m) => s + m[2], 0); if (sum < A * .7 || sum > A * 1.4) continue; fit++; b.r = []; for (const [id, list] of mine) { used.add(id); b.r.push(...list.map(p => p.out)); } b.y = Math.min(...mine.map(m => m[1][0].year)) || undefined;
    }
    const s = JSON.stringify(t); fs.writeFileSync(file, s); size += s.length;
  }
  console.log({ buildings: raw.length, planes: planes.length, houses, withRoof: fit, kB: Math.round(size / 1024) });
})();
