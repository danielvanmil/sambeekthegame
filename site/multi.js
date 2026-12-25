// Playing together without accounts.
// Positions travel through free public MQTT servers. Everything is encrypted with a key made from the group code,
// so only people with the link can read a private group. The open village uses a code that everybody has.
// Nothing that arrives is trusted: every field is checked and cut to size before it is used.
'use strict';
const Multi = (() => {
  const LIB = 'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js', SRI = 'sha384-u4uqeACkFcoKl57rBQJHVGDd1pqhW4w8X3WjTu1ZksPdxoLqdt34jpoNkJisE25W';
  const SERVERS = (window.SAMBEEK_CONFIG || {}).servers || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const OPEN = 'zammek', MAX = 40, GONE = 15000, FACE_MAX = 45000, enc = new TextEncoder(), dec = new TextDecoder();
  const COATS = [0x2f6f73, 0x8a3f6b, 0xb5722a, 0x3f5fa0, 0x5b7f3a, 0x7a4fa3, 0x9c3b34, 0x4b5563];
  const players = new Map(); let clients = [], key, topic, id, room = null, seq = 0, timer, getMe, on = {}, lastSent = '', lastAt = 0, faceT = 0, run = 0, nid;
  const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  // Three kinds of rooms: the open village, listed groups ('open:' + code) and private groups (just the code).
  // Strangers can only send these; free text exists in private groups alone. Add new ones at the end: players send the number.
  const PHRASES = ['Hoi!', 'Houdoe!', 'Kom hier hin', 'Wor bende?', 'Ik gao nor den toren', 'Lôpte mi?', 'Pak den duvel!', 'Goed gedaon!', 'Wocht efkes', 'Zalig Kerstmis!'];
  const isPrivate = r => /^[a-z0-9]{10}$/.test(r || '');
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
  const clean = (s, max) => String(s || '').slice(0, 1000).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max), cleanName = s => clean(s, 16);

  function lib() { return window.mqtt ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = LIB; s.integrity = SRI; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('load')); }; document.head.append(s); }); }
  async function secrets(code) {
    const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('duvelsklokske-van-zammek'), iterations: 150000 }, base, 384));
    return { key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), topic: 'duvelsklokske/1/' + hex(bits.slice(32, 48)) };
  }
  // The sender's id is part of the seal, so a message cannot be passed off as someone else's.
  async function seal(o, who, k = key) { const iv = crypto.getRandomValues(new Uint8Array(12)), d = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(who) }, k, enc.encode(JSON.stringify(o)))), b = new Uint8Array(12 + d.length); b.set(iv); b.set(d, 12); return b; }
  async function unseal(b, who, k = key) { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: enc.encode(who) }, k, b.slice(12)))); }
  async function send(o) { if (!room) return; const t = topic + '/' + id, b = await seal({ ...o, n: ++seq }, id); for (const c of clients) if (c.connected) c.publish(t, b, { qos: 0 }); }

  // The notice board: people in the open village or a listed group say so every few seconds, with their place in the game to the nearest 10 metres.
  // A private group is only counted: no name, no place, and an id that is used for nothing else.
  let board = null, title = '', noticeAt = 0, watcher = null; const theBoard = () => board = board || secrets('aonplakbord');
  async function notice() { if (!room) return; const r = room, who = nid, m = getMe(), round = v => Math.round(v / 10) * 10, b = await theBoard(), d = await seal(isPrivate(r) ? { g: 'priv', n: Date.now() } : { g: r, t: title, x: round(m.x), z: round(m.z), n: Date.now() }, who, b.key); if (r === room) for (const c of clients) if (c.connected) c.publish(b.topic + '/' + who, d, { qos: 0 }); }
  // The dashboard shows what is said in the open village and in listed groups. Only the number of a fixed phrase goes there, never free text,
  // and nothing at all from a private group. Players do not listen to this, so it has a topic of its own.
  async function aloud(q) { const r = room, who = nid; if (!r || isPrivate(r)) return; const b = await theBoard(), d = await seal({ g: r, q, n: Date.now() }, who, b.key); if (r === room) for (const c of clients) if (c.connected) c.publish(b.topic + '/' + who + '/c', d, { qos: 0 }); }
  let hear = null; const heard = new Map();
  async function overhear(b, who, raw) {
    if (!hear || raw.length > 200 || !/^[0-9a-f]{16}$/.test(who)) return; let o; try { o = await unseal(new Uint8Array(raw), who, b.key); } catch { return; }
    if (!o || typeof o.n !== 'number' || Math.abs(Date.now() - o.n) > 6e5 || !Number.isInteger(o.q) || !PHRASES[o.q] || (o.g !== OPEN && !/^open:[a-z0-9]{10}$/.test(o.g))) return;
    if (o.n - (heard.get(who) || 0) < 600) return; if (heard.size > 500) heard.clear(); heard.set(who, o.n); hear({ who, room: o.g, open: o.g === OPEN, text: PHRASES[o.q] }); // the second server delivers the same message again
  }
  // One connection to the board serves everybody who looks at it: the counter on the screen and the lists.
  // Somebody who plays alone is counted too, once count() is called: again no name and no place.
  const shows = new Set(); let counting = false; const sid = hex(crypto.getRandomValues(new Uint8Array(8)));
  function count(show) { counting = true; watch(show); }
  async function solo(w, gone) { if (!counting || (room && !gone) || !w.cs.some(c => c.connected)) return; const b = await theBoard(), d = await seal({ g: gone ? null : 'solo', n: Date.now() }, sid, b.key); if (watcher === w) for (const c of w.cs) if (c.connected) c.publish(b.topic + '/' + sid, d, { qos: 0 }); }
  function watch(show, said) {
    if (said) hear = said; if (show) shows.add(show); if (watcher && !watcher.dead) return watcher.list(); close(); const w = watcher = { people: new Map(), cs: [], ok: false }; const list = () => {
      const now = Date.now(), g = new Map(); for (const [k, p] of w.people) { if (now - p.at > 14000) { w.people.delete(k); continue; } const e = g.get(p.g) || g.set(p.g, { room: p.g, title: '', count: 0, at: [] }).get(p.g); e.count++; if (p.x !== null) e.at.push([p.x, p.z]); e.title = e.title || p.t; }
      for (const show of shows) show({ solo: (g.get('solo') || { count: 0 }).count, ready: w.ok, failed: w.failed, total: w.people.size, hidden: (g.get('priv') || { count: 0 }).count, open: (g.get(OPEN) || { count: 0 }).count, openAt: (g.get(OPEN) || { at: [] }).at, groups: [...g.values()].filter(e => e.room !== OPEN && e.room !== 'priv' && e.room !== 'solo').sort((a, b) => b.count - a.count).slice(0, 30) });
    };
    w.list = list; (async () => {
      if (!window.crypto?.subtle) throw 0; await lib(); const b = await theBoard(); if (watcher !== w) return; w.late = setTimeout(() => { if (!w.ok) { w.failed = true; list(); } }, 12000);
      w.cs = SERVERS.map(u => { const c = mqtt.connect(u, { clientId: 'dkb' + hex(crypto.getRandomValues(new Uint8Array(8))), keepalive: 20, reconnectPeriod: 4000, connectTimeout: 9000 }); c.on('connect', () => c.subscribe(hear ? [b.topic + '/+', b.topic + '/+/c'] : b.topic + '/+', { qos: 0 }, e => { if (!e && watcher === w) { w.ok = true; w.failed = false; list(); solo(w); } })); c.on('error', () => { });
        c.on('message', async (t, raw) => { const who = t.slice(b.topic.length + 1); if (who.endsWith('/c')) return overhear(b, who.slice(0, -2), raw); if (raw.length > 600 || !/^[0-9a-f]{16}$/.test(who) || (w.people.size > 300 && !w.people.has(who))) return; let o; try { o = await unseal(new Uint8Array(raw), who, b.key); } catch { return; } if (!o || typeof o.n !== 'number' || Math.abs(Date.now() - o.n) > 6e5) return; const old = w.people.get(who); if (old && o.n <= old.n) return; if (o.g === null) { if (old) old.at = 0; return list(); } if (o.g !== OPEN && o.g !== 'priv' && o.g !== 'solo' && !/^open:[a-z0-9]{10}$/.test(o.g)) return; const priv = o.g === 'priv' || o.g === 'solo', x = priv ? null : num(o.x, -5000, 5000), z = num(o.z, -5000, 5000); w.people.set(who, { g: o.g, t: priv ? '' : cleanName(o.t), x: z === null ? null : x, z, at: Date.now(), n: o.n }); list(); }); return c; });
      let was = false; w.timer = setInterval(() => { list(); if (!room) solo(w); else if (!was) solo(w, true); was = !!room; }, 3000);
    })().catch(() => { if (watcher === w) { w.failed = w.dead = true; list(); } }); list();
  }
  function unwatch(show) { shows.delete(show); if (!shows.size) close(); }
  function close() { const w = watcher; watcher = null; if (!w) return; clearInterval(w.timer); clearTimeout(w.late); w.cs.forEach(c => c.end(true)); }

  function join(code, me, handlers, name = '') {
    leave(); const mine = ++run; getMe = me; on = handlers; room = code || OPEN; title = cleanName(name); noticeAt = 0; id = hex(crypto.getRandomValues(new Uint8Array(8))); nid = hex(crypto.getRandomValues(new Uint8Array(8))); seq = 0; lastSent = '';
    return (async () => {
      if (!window.crypto?.subtle) throw new Error('secure'); await lib(); const sec = await secrets(room); if (mine !== run) return; key = sec.key; topic = sec.topic; const bye = await seal({ t: 'bye', n: 1e12 }, id); if (mine !== run) return;
      await new Promise((ok, no) => {
        const fail = setTimeout(() => no(new Error('offline')), 12000);
        clients = SERVERS.map(u => { const c = mqtt.connect(u, { clientId: 'dkz' + id + Math.random().toString(16).slice(2, 6), clean: true, keepalive: 20, reconnectPeriod: 4000, connectTimeout: 9000, will: { topic: topic + '/' + id, payload: bye, qos: 0, retain: false } }); c.on('connect', () => c.subscribe(topic + '/+', { qos: 0 }, e => { if (e || mine !== run) return; clearTimeout(fail); ok(); send({ t: 'hi' }); lastSent = ''; })); c.on('message', (t, b) => { if (mine === run) receive(t, b); }); c.on('error', () => { }); return c; });
      });
      if (mine === run) timer = setInterval(tick, 300);
    })().catch(e => { if (mine === run) leave(); throw e; });
  }
  function leave() { if (room && clients.length) { const cs = clients, t = topic + '/' + id, me = nid; theBoard().then(async b => { const d = await seal({ g: null, n: Date.now() + 1 }, me, b.key); cs.forEach(c => { if (c.connected) c.publish(b.topic + '/' + me, d); }); }); seal({ t: 'bye', n: 1e12 }, id).then(b => cs.forEach(c => { if (c.connected) c.publish(t, b); setTimeout(() => c.end(), 250); })).catch(() => { }); } run++; clearInterval(timer); clients = []; room = null; for (const k of [...players.keys()]) drop(k); }
  function drop(k) { const p = players.get(k); if (!p) return; players.delete(k); on.left && on.left(p); }

  function tick() { const m = getMe(), now = Date.now(), s = JSON.stringify(m); if (s !== lastSent || now - lastAt > 4000) { lastSent = s; lastAt = now; send({ t: 'p', ...m, ...(title ? { gt: title } : {}) }); } if (now - noticeAt > 5000) { noticeAt = now; notice(); } for (const [k, p] of players) if (now - p.seen > GONE) drop(k); }
  // Someone new needs to see our face. Several newcomers at once get one answer.
  function shareFace() { clearTimeout(faceT); faceT = setTimeout(() => { const u = isPrivate(room) && on.face && on.face(); if (u && u.length < FACE_MAX) send({ t: 'f', u }); }, 700 + Math.random() * 800); }
  const num = (v, a, b) => typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : null;
  async function receive(t, raw) {
    const who = t.slice(topic.length + 1); if (who === id || !/^[0-9a-f]{16}$/.test(who) || raw.length > FACE_MAX + 400) return;
    let p = players.get(who); const at = performance.now(); if (p) { p.bucket = Math.min(40, p.bucket + (at - p.bt) / 1000 * 14); p.bt = at; if (p.bucket < 1) return; p.bucket--; }
    let o; try { o = await unseal(new Uint8Array(raw), who); } catch { return; } p = players.get(who); if (!o || typeof o.n !== 'number' || (p && o.n <= p.n)) return; // the second server delivers the same message again
    if (o.t === 'bye') return drop(who); if (o.t === 'hi') { lastSent = ''; return shareFace(); }
    if (o.t === 'p') {
      const x = num(o.x, -5000, 5000), z = num(o.z, -5000, 5000), h = num(o.h, -1e4, 1e4); if (x === null || z === null || h === null) return;
      if (!title && o.gt && !isPrivate(room) && room !== OPEN) { title = cleanName(o.gt); noticeAt = 0; }
      const isNew = !p; if (isNew) { if (players.size >= MAX) return; p = { id: who, coat: COATS[parseInt(who.slice(0, 4), 16) % COATS.length], x, z, h, face: null, bucket: 40, bt: at, wave: 0 }; players.set(who, p); }
      Object.assign(p, { n: o.n, seen: Date.now(), tx: x, tz: z, th: h, ride: !!o.r, mount: Math.round(num(o.m, 0, 4) || 0), beers: Math.round(num(o.b, 0, 99) || 0), name: cleanName(o.name) || 'Iemes' }); if (isNew) { on.joined && on.joined(p); shareFace(); lastSent = ''; } return;
    }
    if (!p) return; p.n = o.n; p.seen = Date.now();
    if (o.t === 'c') { if (at - (p.said || -1e9) < 600) return; p.said = at; const m = Number.isInteger(o.q) && PHRASES[o.q] ? PHRASES[o.q] : isPrivate(room) && typeof o.m === 'string' ? clean(o.m, 200) : ''; if (m) on.chat && on.chat(p, m); return; }
    if (o.t === 'r') { if (at - (p.treat || -1e9) < 2500) return; p.treat = at; on.treated && on.treated(p); return; }
    if (o.t === 'w') { p.wave = performance.now(); on.waved && on.waved(p); }
    if (o.t === 'f' && isPrivate(room) && typeof o.u === 'string' && o.u.length < FACE_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(o.u) && o.u !== p.faceUrl) { p.faceUrl = o.u; const i = new Image(); i.onload = () => { if (players.get(who) === p && i.width <= 400 && i.height <= 500) { p.face = i; on.faced && on.faced(p); } }; i.src = o.u; }
  }
  addEventListener('pagehide', () => { if (watcher && !room) solo(watcher, true); if (room) leave(); });
  return { join, leave, players, newCode, cleanName, shareFace, watch, unwatch, count, isPrivate, PHRASES,
    say(v) { const m = typeof v === 'number' ? PHRASES[v] : isPrivate(room) ? clean(v, 200) : ''; if (m) { send(typeof v === 'number' ? { t: 'c', q: v } : { t: 'c', m }); if (typeof v === 'number') aloud(v); } return m; },
    wave: () => send({ t: 'w' }), treat: () => send({ t: 'r' }), get room() { return room; }, get isOpen() { return room === OPEN; } };
})();
