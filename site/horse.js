// The horse of De Metworst: it walks around the village with the king of the race on its back, always after a sausage it never reaches.
'use strict';
const Horse = (() => {
  const T = window.THREE; let g, legs = [], head, tail, bait, at, to, prev, x, z, turn = 0, step = 0, stand = 0, hurry = 0;
  const M = (c, e = 0) => new T.MeshLambertMaterial({ color: c, emissive: e });
  function sausage(len = .5) { const s = new T.Group(), arc = len / .3, m = new T.Mesh(new T.TorusGeometry(.3, .055, 9, 18, arc), M(0x8c3b2a, 0x2a0c06)); m.rotation.z = -Math.PI / 2 - arc / 2; m.position.y = .3; s.add(m); for (const a of [-arc / 2, arc / 2]) { const k = new T.Mesh(new T.SphereGeometry(.035, 7, 6), M(0xe8d3b0)); k.position.set(Math.sin(a) * .3, .3 - Math.cos(a) * .3, 0); s.add(k); } return s; }
  function build() {
    g = new T.Group(); const coat = M(0x7a4a2c), dark = M(0x2b1b14), white = M(0xf0ece2), red = M(0xa8322a, 0x240805), gold = M(0xe0a526, 0x4a3208);
    const ball = (r, sx, sy, sz, m, px, py, pz, p = g) => { const o = new T.Mesh(new T.SphereGeometry(r, 16, 12), m); o.scale.set(sx, sy, sz); o.position.set(px, py, pz); p.add(o); return o; }, rod = (a, b, h, m, px, py, pz, p = g) => { const o = new T.Mesh(new T.CylinderGeometry(a, b, h, 9), m); o.position.set(px, py, pz); p.add(o); return o; };
    ball(.42, .82, .95, 1.9, coat, 0, 1.3, 0); ball(.36, .95, 1, 1, coat, 0, 1.36, -.55);
    for (const [px, pz] of [[-.2, .58], [.2, .58], [-.2, -.62], [.2, -.62]]) { const l = new T.Group(); l.position.set(px, 1.15, pz); rod(.12, .075, .6, coat, 0, -.25, 0, l); rod(.065, .06, .5, white, 0, -.75, 0, l); rod(.085, .1, .13, dark, 0, -1.07, .02, l); g.add(l); legs.push(l); }
    head = new T.Group(); head.position.set(0, 1.5, .68); g.add(head); rod(.15, .25, .85, coat, 0, .3, .2, head).rotation.x = .62; const h = ball(.19, .8, .85, 1.75, coat, 0, .66, .58, head); h.rotation.x = .5; ball(.12, .95, .85, 1.1, dark, 0, .5, .84, head); ball(.05, .8, 2.6, .5, white, 0, .74, .72, head).rotation.x = -.95;
    for (const s of [-1, 1]) { const e = new T.Mesh(new T.ConeGeometry(.05, .17, 7), coat); e.position.set(s * .09, .89, .42); head.add(e); ball(.03, 1, 1, 1, dark, s * .145, .72, .6, head); } for (let i = 0; i < 6; i++) ball(.09, .5, 1.1, 1, dark, 0, .86 - i * .14, .36 - i * .1, head);
    tail = new T.Group(); tail.position.set(0, 1.5, -.92); rod(.07, .02, .85, dark, 0, -.4, -.06, tail); g.add(tail);
    ball(.44, .86, .8, .8, red, 0, 1.4, 0); // blanket
    const king = World.figure({ coat: 0x24483b, trousers: 0xf0ece2, hat: 0xe0a526 }); king.position.set(0, .83, -.05); king.legs.forEach((l, i) => { l.rotation.x = -.75; l.rotation.z = i ? .5 : -.5; }); king.arms[1].rotation.x = -1.35; king.arms[0].rotation.x = -.8; const sash = new T.Mesh(new T.TorusGeometry(.29, .035, 6, 20), gold); sash.position.set(0, 1.2, 0); sash.rotation.set(Math.PI / 2, .7, 0); king.add(sash); for (let i = 0; i < 6; i++) { const c = new T.Mesh(new T.ConeGeometry(.04, .13, 5), gold); c.position.set(Math.cos(i * 1.047) * .15, 2.07, Math.sin(i * 1.047) * .15); king.add(c); } g.add(king);
    const pole = rod(.018, .025, 2, M(0x6b5148), .3, 2.55, 1.15); pole.rotation.x = 1.25; bait = new T.Group(); bait.position.set(.3, 2.86, 2.08); rod(.006, .006, .5, white, 0, -.25, 0, bait); const w = sausage(.55); w.position.y = -.55; w.rotation.y = Math.PI / 2; bait.add(w); g.add(bait);
    at = World.nearestNode(60, -30); to = World.nodes[at].e[0][0]; prev = -1; ({ x, z } = World.nodes[at]); World.scene.add(g);
  }
  function tick(now, dt) {
    if (!g) build(); stand = Math.max(0, stand - dt); hurry = Math.max(0, hurry - dt); const v = stand ? 0 : hurry ? 7 : 1.7; let m = v * dt;
    while (m > 0) {
      const t = World.nodes[to], a = t.x - x, b = t.z - z, L = Math.hypot(a, b); if (L > m) { x += a / L * m; z += b / L * m; turn = Math.atan2(a, b); break; }
      m -= L; x = t.x; z = t.z; prev = at; at = to; const o = t.e.map(e => e[0]).filter(n => n !== prev), near = o.filter(n => { const q = World.nodes[n]; return Math.hypot(q.x - 90, q.z - 60) < 330; }); const c = near.length ? near : [prev]; to = c[Math.floor(Math.random() * c.length)]; if (to === at) break;
    }
    // Keep to the right of the road.
    const d = Math.atan2(Math.sin(turn - g.rotation.y), Math.cos(turn - g.rotation.y)); g.rotation.y += d * Math.min(1, dt * 3); const r = g.rotation.y; g.position.set(x - Math.cos(r) * 1.4, v ? Math.abs(Math.sin(step)) * (hurry ? .1 : .03) : 0, z + Math.sin(r) * 1.4);
    step += v * dt * (hurry ? 1.1 : 1.9); const s = v ? (hurry ? .75 : .42) : 0; legs.forEach((l, i) => l.rotation.x = Math.sin(step + [0, Math.PI, Math.PI, 0][i]) * s); head.rotation.x = Math.sin(step * 2) * .05 + (stand ? .25 : 0); tail.rotation.set(.35 + (hurry ? .7 : 0), 0, Math.sin(now / 420) * .25); bait.rotation.x = Math.sin(now / 520) * .16; bait.rotation.z = Math.sin(now / 390) * .12;
  }
  return { tick, sausage, get x() { return g ? g.position.x : 1e9; }, get z() { return g ? g.position.z : 1e9; }, get speed() { return stand ? 0 : hurry ? 7 : 1.7; }, pet() { stand = 2.5; hurry = 9; } };
})();
