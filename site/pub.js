// De Stip: the village pub as a walkable room, far outside the map but in the same world, so that players can meet in it.
'use strict';
const Pub = (() => {
  const T = window.THREE, CX = 3000, CZ = 3000, OUT = { x: 198.9, z: 255.9 }; // OUT: in front of Grotestraat 87
  const TABLES = [[-2.6, .9], [1.1, 1.7], [3.7, 2.5]];
  let built = false, camel, folk = [], serve = () => { }, slate = null, slateSig = ''; const served = [];
  const inside = x => x > 2500;
  // Walls and furniture, in metres from the middle of the room.
  function hit(wx, wz) {
    const x = wx - CX, z = wz - CZ; if (Math.abs(x) > 5.6 || z > 4.1 || z < -2.1) return 'wall';
    if (x > 4.7 && Math.abs(z + .3) < 1.2) return 'tree'; if (Math.hypot(x + 4.1, z - 3.9) < 1.25) return 'tree';
    return TABLES.some(t => Math.hypot(x - t[0], z - t[1]) < .95) ? 'tree' : '';
  }
  const tex = (w, h, f) => World.canvasTex(w, h, f), F1 = '"Grenze Gotisch",Georgia,serif', F2 = '"Alegreya Sans",sans-serif';
  const warm = (c, o = {}) => new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .42, ...o });
  const pic = (map, o = {}) => new T.MeshBasicMaterial({ map, color: 0xe8dcc8, ...o });
  function words(g, text, x, y, size, font, max) { text = Lang.tr(text); g.font = `${size}px ${font}`; g.font = `600 ${Math.floor(size * Math.min(1, max / g.measureText(text).width))}px ${font}`; g.fillText(text, x, y); }

  // Drawings that hang in the frames until there are real photos in stip/.
  const DRAW = [
    ['Café De Stip', g => { g.fillRect(90, 190, 340, 170); g.beginPath(); g.moveTo(70, 195); g.lineTo(150, 95); g.lineTo(370, 95); g.lineTo(450, 195); g.fill(); g.fillStyle = '#f3d79a'; for (const x of [120, 200, 330]) g.fillRect(x, 230, 52, 60); g.fillStyle = '#a8322a'; g.beginPath(); g.arc(260, 145, 24, 0, 7); g.fill(); }],
    ['Den toren', g => { g.fillRect(215, 110, 90, 250); g.beginPath(); g.moveTo(205, 112); g.lineTo(260, 30); g.lineTo(315, 112); g.fill(); g.fillStyle = '#f3d79a'; for (const y of [140, 220]) { g.fillRect(236, y, 16, 50); g.fillRect(268, y, 16, 50); } }],
    ['De kameel in De Stip', g => { g.beginPath(); g.ellipse(250, 240, 105, 48, 0, 0, 7); g.fill(); for (const x of [215, 285]) { g.beginPath(); g.ellipse(x, 195, 30, 44, 0, 0, 7); g.fill(); } for (const x of [165, 200, 300, 330]) g.fillRect(x, 260, 15, 100); g.lineWidth = 26; g.beginPath(); g.moveTo(345, 235); g.quadraticCurveTo(400, 240, 398, 150); g.stroke(); g.beginPath(); g.ellipse(418, 142, 36, 17, .2, 0, 7); g.fill(); }],
    ['’t Duvelsklökske', g => { g.beginPath(); g.moveTo(190, 310); g.quadraticCurveTo(212, 280, 214, 200); g.quadraticCurveTo(218, 130, 260, 125); g.quadraticCurveTo(302, 130, 306, 200); g.quadraticCurveTo(308, 280, 330, 310); g.fill(); g.beginPath(); g.arc(260, 322, 17, 0, 7); g.fill(); }],
    ['De dikke linde', g => { g.fillRect(238, 220, 44, 140); for (const [x, y, r] of [[260, 130, 85], [190, 175, 60], [330, 175, 60]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }],
    ['Koning van de Metworst', g => { g.beginPath(); g.ellipse(245, 225, 100, 46, 0, 0, 7); g.fill(); for (const x of [165, 195, 290, 320]) g.fillRect(x, 245, 14, 112); g.lineWidth = 40; g.beginPath(); g.moveTo(325, 210); g.lineTo(375, 130); g.stroke(); g.beginPath(); g.ellipse(402, 130, 42, 19, .5, 0, 7); g.fill(); g.fillStyle = '#24483b'; g.fillRect(222, 90, 46, 95); g.beginPath(); g.arc(245, 72, 23, 0, 7); g.fill(); g.fillStyle = '#c98a1c'; g.fillRect(224, 36, 42, 16); g.strokeStyle = '#8c3b2a'; g.lineWidth = 15; g.lineCap = 'round'; g.beginPath(); g.arc(470, 90, 34, .4, 2.7); g.stroke(); }],
    ['Rim, vaste klant', g => { g.fillStyle = '#fff'; for (const [y, r] of [[290, 72], [185, 50], [108, 34]]) { g.beginPath(); g.arc(260, y, r, 0, 7); g.fill(); } g.fillStyle = '#3a2a22'; g.fillRect(222, 70, 76, 10); g.fillRect(236, 30, 48, 42); for (const x of [248, 272]) { g.beginPath(); g.arc(x, 104, 4, 0, 7); g.fill(); } g.fillStyle = '#d0762c'; g.fillRect(260, 113, 30, 6); }]
  ];
  const drawing = i => tex(520, 400, (g, w, h) => { const [name, f] = DRAW[i % DRAW.length]; g.fillStyle = '#d9c39a'; g.fillRect(0, 0, w, h); g.fillStyle = '#c4aa7c'; g.fillRect(0, 335, w, 65); g.fillStyle = g.strokeStyle = '#5a4030'; f(g); g.fillStyle = '#3a2a22'; g.textAlign = 'center'; words(g, name, w / 2, 388, 34, F2, 480); });

  function build() {
    if (built) return; built = true;
    const R = new T.Group(); R.position.set(CX, 0, CZ); World.scene.add(R);
    const box = (w, h, d, m, x, y, z, p = R) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
    const cyl = (a, b, h, m, x, y, z, p = R) => { const o = new T.Mesh(new T.CylinderGeometry(a, b, h, 14), m); o.position.set(x, y, z); p.add(o); return o; };
    const flat = (w, h, m, x, y, z, ry = 0) => { const o = new T.Mesh(new T.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.y = ry; R.add(o); return o; };
    const dark = warm(0x4a2c1c), wood = warm(0x7a4a2a), brass = warm(0xc99a3c), glass = warm(0xe8a93a, { transparent: true, opacity: .85 }), foam = warm(0xfff6e0), green = warm(0x24483b), red = warm(0xa8322a);
    // Floor, walls, ceiling
    const boards = tex(512, 512, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = ['#6b4429', '#74492c', '#643e25', '#7a4e30'][i * 3 % 4]; g.fillRect(0, i * 64, w, 64); g.fillStyle = '#3c2415'; g.fillRect(0, i * 64, w, 3); g.fillRect((i * 197) % w, i * 64, 3, 64); } }); boards.repeat.set(3, 2);
    const floor = new T.Mesh(new T.PlaneGeometry(12, 9), pic(boards, { color: 0xb8a48e })); floor.rotation.x = -Math.PI / 2; floor.position.y = .02; R.add(floor);
    const wall = tex(512, 512, (g, w, h) => { g.fillStyle = '#c79a5b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = i % 2 ? '#d1a5662e' : '#a97b402e'; g.fillRect(Math.random() * w, Math.random() * 320, 14, 9); } g.fillStyle = '#5b3722'; g.fillRect(0, 325, w, 187); for (let x = 0; x < w; x += 64) { g.fillStyle = '#442715'; g.fillRect(x, 340, 4, 172); g.fillStyle = '#6d452c'; g.fillRect(x + 6, 340, 3, 172); } g.fillStyle = '#3a2012'; g.fillRect(0, 318, w, 14); });
    const side = (len, x, z, ry) => { const t = wall.clone(); t.needsUpdate = true; t.repeat.set(len / 3, 1); flat(len, 3, pic(t, { color: 0xd8c8b0 }), x, 1.5, z, ry); };
    side(12, 0, -4.5, 0); side(12, 0, 4.5, Math.PI); side(9, -6, 0, Math.PI / 2); side(9, 6, 0, -Math.PI / 2);
    const top = new T.Mesh(new T.PlaneGeometry(12, 9), warm(0x9c7a52)); top.rotation.x = Math.PI / 2; top.position.y = 3; R.add(top); for (let x = -5; x <= 5; x += 2) box(.18, .2, 9, dark, x, 2.9, 0);
    // The bar
    box(8.6, 1.05, .6, wood, -.6, .53, -2.8); box(8.8, .08, .85, dark, -.6, 1.1, -2.75); for (let x = -4.4; x < 3.5; x += 1.1) box(.9, .7, .03, dark, x + .2, .55, -2.49); box(8.6, .05, .05, brass, -.6, .2, -2.35);
    for (const x of [-1.2, -.8, -.4]) { cyl(.03, .04, .42, brass, x, 1.34, -2.8); box(.05, .05, .2, brass, x, 1.5, -2.7); cyl(.025, .025, .16, x === -.8 ? red : dark, x, 1.66, -2.8); }
    for (const y of [1.45, 1.95, 2.4]) { box(6, .05, .3, dark, -1.2, y, -4.33); for (let i = 0; i < 26; i++) { const c = [0x3e6b3f, 0x8a5a20, 0xb9c4c9, 0x7a2f2a, 0xc9a13a][(i * 7 + y * 20 | 0) % 5], x = -4 + i * .225; cyl(.045, .05, .22, warm(c), x, y + .14, -4.33); cyl(.018, .02, .1, warm(c), x, y + .3, -4.33); } }
    for (let i = 0; i < 5; i++) { const x = -4 + i * 1.35; cyl(.19, .19, .06, red, x, .78, -1.95); cyl(.03, .03, .75, brass, x, .4, -1.95); cyl(.2, .22, .04, dark, x, .03, -1.95); }
    const beer = (x, y, z) => { cyl(.045, .035, .16, glass, x, y + .08, z); cyl(.046, .046, .035, foam, x, y + .175, z); }; beer(.6, 1.14, -2.6); beer(1.05, 1.14, -2.7); beer(-2.9, 1.14, -2.6);
    // Sausages above the bar, for the riders of De Metworst
    for (let i = 0; i < 7; i++) { const x = -4.3 + i * .42, w = Horse.sausage(.55); cyl(.006, .006, .25, foam, x, 2.68, -2.3); w.position.set(x, 2.32, -2.3); w.rotation.y = .5; R.add(w); }
    // Tables with candles
    const lights = []; for (const [x, z] of TABLES) { cyl(.55, .55, .05, dark, x, .75, z); cyl(.05, .06, .72, dark, x, .37, z); cyl(.3, .34, .04, dark, x, .04, z); cyl(.03, .03, .12, foam, x, .84, z); lights.push(x, .95, z); beer(x + .25, .78, z + .1); beer(x - .22, .78, z - .15); for (const a of [.5, 2.6, 4.7]) { const sx = x + Math.cos(a) * .8, sz = z + Math.sin(a) * .8; cyl(.19, .17, .05, wood, sx, .48, sz); for (const b of [0, 2.1, 4.2]) cyl(.02, .025, .47, dark, sx + Math.cos(b) * .12, .23, sz + Math.sin(b) * .12); } }
    // Ine tafel: the second table, with a name card. Orders are put down here.
    const [ix, iz] = TABLES[1], card = pic(tex(256, 128, (g, w, h) => { g.fillStyle = '#fbf3df'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a8322a'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#a8322a'; g.textAlign = 'center'; words(g, 'Ine tafel', w / 2, 86, 64, F1, 220); }), { color: 0xffffff });
    for (const s of [1, -1]) { const c = flat(.34, .17, card, ix, .97, iz + s * .012, s > 0 ? 0 : Math.PI); c.scale.set(1.15, 1.15, 1); }
    const crust = warm(0xc98a3e), end = warm(0x8c3b2a); let n = 0;
    const juice = warm(0xf08a24, { transparent: true, opacity: .9 }); serve = kind => { const roll = kind === 1; const a = n * 2.4 + 1.2, d = .27 + (n % 3) * .08, x = ix + Math.cos(a) * d, z = iz + Math.sin(a) * d, o = new T.Group(); n++; o.position.set(x, .775, z); R.add(o); if (roll) { cyl(.11, .09, .015, foam, 0, .01, 0, o); const b = new T.Mesh(new T.CylinderGeometry(.035, .035, .15, 12), crust); b.rotation.z = Math.PI / 2; b.position.y = .05; o.add(b); for (const s of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(.035, 10, 8), crust), m = new T.Mesh(new T.SphereGeometry(.02, 8, 6), end); e.position.set(s * .075, .05, 0); m.position.set(s * .1, .05, 0); o.add(e, m); } o.rotation.y = a; } else { cyl(.045, .035, .16, kind === 2 ? juice : glass, 0, .08, 0, o); if (kind !== 2) cyl(.046, .046, .035, foam, 0, .175, 0, o); } served.push(o); if (served.length > 14) World.scene && R.remove(served.shift()); };
    // Fireplace
    box(.7, 1.5, 2, warm(0x8a4a3a), 5.65, .75, -.3); box(.9, .12, 2.3, dark, 5.6, 1.55, -.3); box(.1, .9, 1.2, warm(0x1a0f0c), 5.29, .5, -.3); for (let i = 0; i < 4; i++) { const l = cyl(.07, .07, .8, dark, 5.2, .12 + (i % 2) * .1, -.5 + i * .13); l.rotation.x = Math.PI / 2; } lights.push(5.1, .4, -.3, 5.1, .45, -.55, 5.1, .4, 0); for (let z = -1.2; z < .8; z += .45) cyl(.05, .05, .1, [red, green, brass][Math.round(z * 10 + 20) % 3], 5.4, 1.66, z);
    // Lamps above the bar and the tables
    for (const [x, z] of [[-3.2, -2.6], [-.6, -2.6], [2, -2.6], ...TABLES]) { cyl(.012, .012, .7, dark, x, 2.65, z); const s = cyl(.07, .26, .2, green, x, 2.25, z); s.material.side = T.DoubleSide; lights.push(x, 2.13, z); }
    R.add(World.glow(lights, 0xffb45a, 1));
    // Windows with the snowy night behind them
    const night = tex(256, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); const Z = World.summer; l.addColorStop(0, Z ? '#5a9ad2' : '#1b2348'); l.addColorStop(1, Z ? '#f3d9a8' : '#6d7cab'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.fillStyle = Z ? '#a55b45' : '#2b2f45'; g.fillRect(20, 130, 90, 80); g.fillRect(140, 110, 100, 100); g.fillStyle = '#ffd27a'; for (const [x, y] of [[40, 155], [75, 155], [160, 140], [205, 140]]) g.fillRect(x, y, 18, 24); g.fillStyle = Z ? '#7fae55' : '#eef3fb'; g.fillRect(0, 205, w, 51); if (Z) g.fillStyle = '#7a3f30'; g.fillRect(15, 122, 100, 12); g.fillRect(135, 102, 110, 12); for (let i = 0; i < (Z ? 0 : 70); i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 3); g.fillStyle = '#3a2012'; g.fillRect(124, 0, 8, h); g.fillRect(0, 86, w, 8); g.lineWidth = 16; g.strokeStyle = '#3a2012'; g.strokeRect(0, 0, w, h); });
    for (const x of [.6, 3.9]) { flat(1.6, 1.5, pic(night, { color: 0xffffff }), x, 1.65, 4.46, Math.PI); box(1.9, .12, .1, red, x, 2.48, 4.4); for (const s of [-.88, .88]) box(.2, 1.6, .08, red, x + s, 1.7, 4.4); }
    // Door, with a camel in it
    box(1.5, 2.45, .1, dark, -4.1, 1.22, 4.45); flat(1.25, 2.3, new T.MeshBasicMaterial({ color: World.summer ? 0x8fc0e2 : 0x232c52 }), -4.1, 1.15, 4.39, Math.PI);
    const fur = warm(0xb98a55), fur2 = warm(0x8e6537), C = camel = new T.Group(); C.position.set(-4.1, 0, 4.3); C.rotation.y = Math.PI; R.add(C);
    const chest = new T.Mesh(new T.SphereGeometry(.42, 14, 12), fur); chest.scale.set(.85, 1, 1.2); chest.position.set(0, 1.25, .1); C.add(chest); for (const x of [-.18, .18]) { cyl(.075, .06, 1.1, fur, x, .55, .2, C); cyl(.1, .11, .08, fur2, x, .05, .23, C); }
    const neck = new T.CatmullRomCurve3([[0, 1.3, .4], [0, 1.2, .72], [0, 1.45, .92], [0, 1.85, .92]].map(p => new T.Vector3(...p))); C.add(new T.Mesh(new T.TubeGeometry(neck, 12, .12, 9), fur)); const H = C.head = new T.Group(); H.position.set(0, 1.92, .95); C.add(H);
    const sk = new T.Mesh(new T.SphereGeometry(.15, 12, 10), fur); sk.scale.set(.9, .95, 1.2); H.add(sk); const mu = C.jaw = new T.Mesh(new T.SphereGeometry(.1, 12, 10), fur2); mu.scale.set(.95, .75, 1.35); mu.position.set(0, -.06, .2); H.add(mu); for (const s of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(.028, 8, 6), warm(0x1a1010)); e.position.set(s * .12, .04, .09); const r = new T.Mesh(new T.ConeGeometry(.045, .13, 7), fur2); r.position.set(s * .11, .15, -.06); r.rotation.z = -s * .5; H.add(e, r); } cyl(.13, .17, .13, red, 0, .19, -.02, H); const pom = new T.Mesh(new T.SphereGeometry(.05, 8, 6), foam); pom.position.y = .29; H.add(pom);
    // Dartboard, blackboard, name of the house
    const dart = tex(256, 256, g => { for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#e8dcb8' : '#1c1a1a'; g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 118, i * .314, (i + 1) * .314); g.fill(); } for (const r of [112, 68]) { g.lineWidth = 9; for (let i = 0; i < 20; i++) { g.strokeStyle = i % 2 ? '#2f7a45' : '#b03a30'; g.beginPath(); g.arc(128, 128, r, i * .314, (i + 1) * .314); g.stroke(); } } g.fillStyle = '#2f7a45'; g.beginPath(); g.arc(128, 128, 14, 0, 7); g.fill(); g.fillStyle = '#b03a30'; g.beginPath(); g.arc(128, 128, 7, 0, 7); g.fill(); }); const d = new T.Mesh(new T.CircleGeometry(.36, 30), pic(dart)); d.position.set(-5.95, 1.73, 2.75); d.rotation.y = Math.PI / 2; R.add(d);
    slate = pic(board([])); flat(1.5, 1.15, slate, 3, 1.95, -4.46);
    flat(3, .62, pic(sign(), { color: 0xffffff }), -1.2, 2.72, -4.1);
    // Photos on the wall
    const walls = [], frames = [[-5.93, -1.5, 1], [-5.93, -.1, 1], [-5.93, 1.3, 1], [5.93, -3.1, -1], [5.93, 2.1, -1], [5.93, 3.5, -1], [-1.1, 4.43, 0], [2.25, 4.43, 0]].map(([x, z, s], i) => { const ry = s ? s * Math.PI / 2 : Math.PI, m = pic(drawing(i)), f = flat(1.04, .8, m, x, 1.85, z, ry); const b = new T.Mesh(new T.BoxGeometry(1.16, .92, .05), dark); b.position.z = -.03; f.add(b); walls.push(f); return m; });
    (function photo(i) { if (i < frames.length) new T.TextureLoader().load(`stip/${i + 1}.jpg`, t => { t.colorSpace = T.SRGBColorSpace; const r = t.image.width / t.image.height; const w = Math.max(.7, Math.min(1.5, r)), big = i ? 1 : 1.3; if (r > w) { t.repeat.x = w / r; t.offset.x = (1 - t.repeat.x) / 2; } else { t.repeat.y = r / w; t.offset.y = (1 - t.repeat.y) / 2; } walls[i].scale.set(w / 1.3 * big, big, 1); /* the frame takes the shape of the photo, and the first one hangs large */ frames[i].map.dispose(); frames[i].map = t; frames[i].color.set(0xffffff); frames[i].needsUpdate = true; photo(i + 1); }, undefined, () => { }); })(0);
    // A notice under the photos: send in your own
    flat(2.5, .36, pic(tex(1250, 180, (g, w, h) => { g.fillStyle = '#fbf3df'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a8322a'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); g.textAlign = 'center'; g.fillStyle = '#a8322a'; words(g, 'Oew foto aon de wand?', w / 2, 84, 74, F1, w - 60); g.fillStyle = '#1d2433'; words(g, 'Stuur ’n berichtje nor dvanmil@gmail.com', w / 2, 146, 54, F2, w - 60); }), { color: 0xffffff }), -5.93, 1.19, .6, Math.PI / 2);
    // The landlord and three regulars
    const man = (o, x, z, ry, sit) => { const f = World.figure(o); f.position.set(x, sit ? -.36 : 0, z); f.rotation.y = ry; if (sit) f.legs.forEach(l => l.rotation.x = -1.45); R.add(f); folk.push(f); f.sit = sit; return f; };
    man({ coat: 0xe8e2d4, trousers: 0x2a2d3a, hat: 0x3b2f2a }, -.1, -3.5, 0); for (const [i, t, a, o] of [[0, 0, 2.6, { coat: 0x4b6b3a, hat: 0x5d4a2a }], [1, 1, .5, { coat: 0x7a3f5d, hat: 0x2d3d5c }], [2, 1, 2.6, { coat: 0x35507a, hat: 0xd08a2e }]]) { const [x, z] = TABLES[t], sx = x + Math.cos(a) * .8, sz = z + Math.sin(a) * .8; man(o, sx, sz, Math.atan2(x - sx, z - sz), true); }
  }
  // The slate: who earned most, with the regulars below. Names are drawn as they are, never translated.
  const FILL = ['Den duvel: 6 pilskes', 'De kameel: 1 emmer water', 'RIM: 2 pilskes, mi ijs'];
  const board = rows => tex(520, 400, (g, w, h) => { g.fillStyle = '#6d452c'; g.fillRect(0, 0, w, h); g.fillStyle = '#26302c'; g.fillRect(16, 16, w - 32, h - 32); g.fillStyle = '#f2efe4'; g.textAlign = 'center'; words(g, 'Op de lat', w / 2, 78, 58, F1, 440); const n = Math.min(5, rows.length), step = n > 2 ? 56 : 72; rows.slice(0, n).forEach((r, i) => { const y = 142 + i * step; g.textAlign = 'right'; words(g, String(r.beers), w - 46, y, 42, F2, 90); g.textAlign = 'left'; words(g, r.name + '\u200b', 46, y, 42, F2, 330); }); g.textAlign = 'left'; g.fillStyle = '#b9c2b4'; FILL.slice(0, Math.max(0, (n > 2 ? 5 : 3) - n)).forEach((t, i) => words(g, t, 46, 142 + (n + i) * step, 38, F2, 430)); });
  function standings(rows) { const sig = rows.map(r => r.name + r.beers).join('|'); if (!slate || sig === slateSig) return; slateSig = sig; slate.map.dispose(); slate.map = board(rows); slate.needsUpdate = true; }
  const sign = () => tex(1024, 212, (g, w, h) => { g.fillStyle = '#24483b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffd27a'; g.lineWidth = 9; g.strokeRect(12, 12, w - 24, h - 24); g.fillStyle = '#ffe9c2'; g.textAlign = 'left'; words(g, 'Café De Stip', 210, 146, 130, F1, 760); g.fillStyle = '#c23a30'; g.beginPath(); g.arc(118, h / 2, 48, 0, 7); g.fill(); });
  // The sign on the real address in the village.
  let hung = false; function outside() { if (hung) return; hung = true; const a = Math.atan2(.8, -.6), m = new T.Mesh(new T.PlaneGeometry(4.4, .91), new T.MeshBasicMaterial({ map: sign() })); m.position.set(197.25 + .8 * .12, 2.95, 257.1 - .6 * .12); m.rotation.y = a; World.scene.add(m, World.glow([198.2, 3.5, 256.4, 199.4, 3.2, 258, 197, 3.2, 254.8], 0xffb45a, 2)); }
  function tick(now) {
    if (!built) return; folk.forEach((f, i) => { f.head.rotation.y = Math.sin(now / 1900 + i * 2) * .5; const drink = f.sit && (now / 1000 + i * 5) % 11 < 1.6; f.arms[1].rotation.x = drink ? -2.1 : f.sit ? -.9 : -.6 + Math.sin(now / 500) * .25; f.arms[0].rotation.x = f.sit ? -.8 : -.5; });
    camel.head.rotation.y = Math.sin(now / 1500) * .35; camel.jaw.position.x = Math.sin(now / 260) * .025;
  }
  const VERBS = { pubIn: 'De Stip in gaon', pubBar: 'Iets bestelle', pubCamel: 'De kameel aoie', pubPhotos: 'De foto’s bekieke' };
  function near(wx, wz) { const x = wx - CX, z = wz - CZ; return Math.hypot(x + 4.1, z - 3.6) < 2 ? 'pubCamel' : z < -1 && x < 3.8 ? 'pubBar' : x < -4.3 && z < 2 ? 'pubPhotos' : null; }
  const spot = () => ({ x: CX - 1.2 + Math.random() * 1.6, z: CZ + 2.9 + Math.random() * .7 });
  return { build, standings, serve: k => serve(k), outside, tick, hit, inside, near, spot, VERBS, OUT };
})();
