// Live overview of who is playing. It reads the same notice board as "Wie is wor?" in the game and only listens:
// whoever looks at this page is not counted. Private groups and people on their own are numbers here, without a name or place.
'use strict';
(() => {
  const $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg', css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const clock = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }), exact = t => new Date(t).toLocaleTimeString('nl-NL');
  const people = n => Lang.tr(n === 1 ? '1 speuler' : `${n} speulers`);
  const PUB = { x: 198.9, z: 255.9 }, inPub = x => x > 2500; // the inside of De Stip lies far outside the map
  const SITES = [[1, 7, 'Sint-Janstoren'], [13.8, -26.7, 'Duvel van Sambèk'], [178, -341, 'VV Sambeek'], [51.8, 347.1, '’t Wegkruus'], [269.5, 376, 'De Linde van Sambèk'], [1174.6, -466.1, 'Sluis Sambèk'], [1400, -590, 'De Stuw']];
  let map = null, last = null, dots = [], base = null; const samples = [];

  // ---------- places ----------
  function placeName(x, z) {
    if (inPub(x)) return 'De Stip'; let best = 16, name = '';
    if (map) for (const r of map.roads) if (r.n) for (let i = 0; i + 3 < r.p.length; i += 2) { const [a, b, c, d] = r.p.slice(i, i + 4), l = (c - a) ** 2 + (d - b) ** 2, t = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / l)) : 0, q = Math.hypot(x - a - t * (c - a), z - b - t * (d - b)); if (q < best) { best = q; name = r.n; } }
    return name || (SITES.find(s => Math.hypot(s[0] - x, s[1] - z) < 80) || [0, 0, 'Ergens in ’t veld'])[2];
  }
  const everyone = () => last ? [...last.openAt, ...last.groups.flatMap(g => g.at)] : [];
  const tally = at => { const m = new Map(); for (const [x, z] of at) { const p = placeName(x, z); m.set(p, (m.get(p) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };

  // ---------- map ----------
  function drawBase(w, h, s) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = css('--land'); g.fillRect(0, 0, w, h); g.scale(s, s); g.translate(-map.box[0], -map.box[1]);
    const path = p => { for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); }, fill = (l, f) => { g.fillStyle = f; g.beginPath(); for (const p of l) { path(p); g.closePath(); } g.fill('evenodd'); };
    for (const a of map.areas) if (/forest|scrub|pitch|park/.test(a.k)) fill([a.p], css('--green')); for (const w of map.water) fill([...w.o, ...w.i], css('--water'));
    g.strokeStyle = css('--road'); g.lineCap = g.lineJoin = 'round'; for (const r of map.roads) { g.lineWidth = Math.max(/path|foot|track|cycle/.test(r.k) ? 2 : r.w + 2, 1 / s); g.beginPath(); path(r.p); g.stroke(); } return c;
  }
  function drawMap() {
    const cv = $('map'), dpr = devicePixelRatio || 1, W = cv.clientWidth; if (!map || !W) return; const [x0, z0, x1, z1] = map.box, s = W * dpr / (x1 - x0), w = Math.round(W * dpr), h = Math.round((z1 - z0) * s);
    if (!base || base.width !== w) { cv.width = w; cv.height = h; base = drawBase(w, h, s); } const g = cv.getContext('2d'); g.drawImage(base, 0, 0);
    dots = []; for (const [x, z] of everyone()) { const q = inPub(x) ? PUB : { x, z }, px = (Math.max(x0, Math.min(x1, q.x)) - x0) * s / dpr, pz = (Math.max(z0, Math.min(z1, q.z)) - z0) * s / dpr, near = dots.find(d => Math.hypot(d.x - px, d.y - pz) < 20); if (near) near.at.push([x, z]); else dots.push({ x: px, y: pz, at: [[x, z]] }); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; for (const d of dots) { const n = d.at.length, r = n > 1 ? 11 : 6; d.r = r; g.beginPath(); g.arc(d.x * dpr, d.y * dpr, (r + 2) * dpr, 0, 7); g.fillStyle = css('--card'); g.fill(); g.beginPath(); g.arc(d.x * dpr, d.y * dpr, r * dpr, 0, 7); g.fillStyle = css('--mark'); g.fill(); if (n > 1) { g.font = `700 ${14 * dpr}px "Alegreya Sans",sans-serif`; g.fillStyle = css('--on'); g.fillText(n, d.x * dpr, d.y * dpr + dpr); } }
  }
  function tip(el, lines, x, y, box) { el.replaceChildren(...lines.map((t, i) => { const e = document.createElement(i ? 'span' : 'b'); e.textContent = t; return e; })); el.hidden = false; const b = box.getBoundingClientRect(), c = box.parentElement.getBoundingClientRect(); el.style.left = Math.max(4, Math.min(c.width - el.offsetWidth - 4, b.left - c.left + x - el.offsetWidth / 2)) + 'px'; el.style.top = b.top - c.top + y - el.offsetHeight - 14 + 'px'; }
  const place = e => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  for (const t of ['pointermove', 'pointerdown']) $('map').addEventListener(t, e => { const [x, y] = place(e), far = d => Math.hypot(d.x - x, d.y - y), d = dots.filter(d => far(d) < d.r + 12).sort((a, b) => far(a) - far(b))[0]; if (!d) { $('mapTip').hidden = true; return; } tip($('mapTip'), [people(d.at.length), tally(d.at).map(p => Lang.tr(p[0])).join(', ')], d.x, d.y, $('map')); });
  $('map').addEventListener('pointerleave', () => { $('mapTip').hidden = true; });

  // ---------- chart ----------
  // The number stays the same until somebody comes or goes, so the line has steps.
  let plot = null; const PAD = { l: 30, r: 34, t: 14, b: 26 };
  function draw(tag, o, text) { const e = document.createElementNS(NS, tag); for (const k in o) e.setAttribute(k, o[k]); if (text !== undefined) e.textContent = text; $('chart').append(e); return e; }
  function drawChart() {
    const svg = $('chart'), W = svg.clientWidth, H = 190; svg.replaceChildren(); plot = null; if (!samples.length || !W) return; const now = Date.now(), t0 = samples[0].t, t1 = Math.max(now, t0 + 60000), top = Math.max(4, ...samples.map(s => s.n)), step = [1, 2, 5, 10, 20, 50, 100].find(s => top / s <= 4) || 200, max = Math.ceil(top / step) * step;
    const X = t => PAD.l + (t - t0) / (t1 - t0) * (W - PAD.l - PAD.r), Y = n => PAD.t + (1 - n / max) * (H - PAD.t - PAD.b);
    for (let n = 0; n <= max; n += step) { draw('line', { x1: PAD.l, x2: W - PAD.r, y1: Y(n), y2: Y(n), stroke: css('--line') }); draw('text', { x: PAD.l - 8, y: Y(n) + 5, 'text-anchor': 'end' }, n); }
    draw('text', { x: PAD.l, y: H - 4 }, clock(t0)); if (now - t0 > 60000) draw('text', { x: X(now), y: H - 4, 'text-anchor': 'end' }, clock(now));
    let d = `M${X(t0)} ${Y(samples[0].n)}`; for (const s of samples.slice(1)) d += `H${X(s.t)}V${Y(s.n)}`; d += `H${X(now)}`; const end = samples[samples.length - 1].n;
    draw('path', { d: `${d}V${Y(0)}H${X(t0)}Z`, fill: css('--mark'), opacity: .1 }); draw('path', { d, fill: 'none', stroke: css('--mark'), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    draw('circle', { cx: X(now), cy: Y(end), r: 5, fill: css('--mark'), stroke: css('--card'), 'stroke-width': 2 }); draw('text', { x: X(now) + 11, y: Y(end) + 6, class: 'now' }, end);
    plot = { X, Y, t0, t1, now, W, line: draw('line', { y1: PAD.t, y2: H - PAD.b, stroke: css('--soft'), visibility: 'hidden' }) };
  }
  let over = null; function hover() {
    if (!plot || over === null) { $('chartTip').hidden = true; if (plot) plot.line.setAttribute('visibility', 'hidden'); return; }
    const t = Math.max(plot.t0, Math.min(plot.now, plot.t0 + (over - PAD.l) / (plot.W - PAD.l - PAD.r) * (plot.t1 - plot.t0))), s = samples.filter(s => s.t <= t).pop() || samples[0], x = plot.X(t);
    plot.line.setAttribute('x1', x); plot.line.setAttribute('x2', x); plot.line.setAttribute('visibility', 'visible'); tip($('chartTip'), [people(s.n), exact(t)], x, plot.Y(s.n), $('chart'));
  }
  for (const t of ['pointermove', 'pointerdown']) $('chart').addEventListener(t, e => { over = place(e)[0]; hover(); }); $('chart').addEventListener('pointerleave', () => { over = null; hover(); });

  // ---------- numbers and lists ----------
  function rows(body, list, none) { const sig = JSON.stringify(list); if (body.dataset.sig === sig) return; body.dataset.sig = sig; body.replaceChildren(...(list.length ? list : [[none]]).map(l => { const r = document.createElement('tr'); for (const t of l) { const c = document.createElement('td'); c.textContent = t; r.append(c); } return r; })); }
  const numbers = new Map(), number = room => numbers.get(room) || numbers.set(room, numbers.size + 1).get(room); // this page is open to everyone, so a group has a number here and not its maker's name
  // What is said in the open village and in listed groups, from the moment this page is opened. Nothing is kept.
  const talkers = new Map(), talker = who => talkers.get(who) || talkers.set(who, talkers.size + 1).get(who);
  function said(c) {
    const log = $('chatLog'), li = document.createElement('li'), put = (tag, text) => { const e = document.createElement(tag); e.textContent = text; li.append(e); };
    put('time', clock(Date.now())); put('b', Lang.tr(`Speuler ${talker(c.who)}`)); put('small', Lang.tr(c.open ? 'In ’t open durp' : `Groepke ${number(c.room)}`)); put('span', c.text);
    log.prepend(li); while (log.children.length > 200) log.lastChild.remove(); $('chatNone').hidden = true; log.hidden = false;
  }
  // A notification when somebody comes in, for as long as this page is open, also in the background.
  // Whoever changes between alone and a group gets a new id and is briefly counted double or not at all, so the number has to be steady first.
  const BELL = 'sambeek-seintje', bellOk = () => 'Notification' in window && Notification.permission === 'granted'; let bell = false, calm = null, seen = -1, since = 0, bellT;
  try { bell = localStorage.getItem(BELL) === '1' && bellOk(); } catch { }
  function paintBell(note = '') { $('bell').textContent = bell ? 'Seintjes ston aon' : 'Geef ’n seintje as d’r iemes bij kumt'; $('bell').setAttribute('aria-pressed', bell); $('bellNote').textContent = note; $('bellNote').hidden = !note; }
  async function notify(head, body) {
    const text = Lang.tr(head), more = { body: Lang.tr(body), icon: '../icon-192.png', tag: 'sambeek', renotify: true };
    try { const n = new Notification(text, more); n.onclick = () => { window.focus(); n.close(); }; } catch { // Chrome on Android only allows this through a service worker
      await navigator.serviceWorker.register('bell.js'); const late = new Promise((ok, no) => setTimeout(no, 10000)); await (await Promise.race([navigator.serviceWorker.ready, late])).showNotification(text, more);
    }
  }
  $('bell').onclick = async () => {
    if (bell) bell = false; else {
      if (!('Notification' in window)) return paintBell(/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'Op ’n iPhone of iPad kan ’n gewone webpagina gin seintjes geve.' : 'Dizze browser kan gin seintjes geve. Ope dees pagina in Chrome zelf, nie in WhatsApp of ’n aandere app.');
      if (await Notification.requestPermission() !== 'granted') return paintBell('Oew browser hil de seintjes tege. Zet ze aon bij ’t slotje nève ’t adres.');
      try { await notify('De seintjes ston aon', 'Laot dees pagina ope ston.'); bell = true; } catch (e) { return paintBell(`’t Seintje is nie gelukt (${(e && e.name) || 'duurde te lang'}). Laoj de pagina opnij en probeer ’t nog ’s.`); }
    }
    try { localStorage.setItem(BELL, bell ? '1' : '0'); } catch { } paintBell(bell ? 'Laot dees pagina ope ston.' : '');
  };
  function settle() {
    const n = last.total, more = calm === null ? 0 : n - calm; calm = n; since = 0; if (!bell || more < 1) return;
    notify(more === 1 ? 'Nije speuler in Sambèk' : `${more} nije speulers in Sambèk`, n === 1 ? 'Now is d’r 1 speuler in Sambèk.' : `Now zien d’r ${n} speulers in Sambèk.`).catch(() => { });
  }
  function arrivals(n) { if (n === seen) return; const now = Date.now(); seen = n; since = since || now; clearTimeout(bellT); bellT = setTimeout(settle, calm === null ? 9000 : Math.max(0, Math.min(6000, since + 20000 - now))); }
  const restart = () => { calm = null; seen = -1; since = 0; }; addEventListener('online', restart); // after a lost connection everybody seems new
  let beat = Date.now(); setInterval(() => { const now = Date.now(); if (now - beat > 100000) restart(); beat = now; }, 5000); // the same after the computer has slept
  paintBell();
  function show(s) {
    last = s; const st = $('state'), text = s.failed ? 'Gin verbinding. We proberen ’t zo opnij' : s.ready ? 'Live' : 'Efkes verbinding maoke'; if (st.dataset.was !== text) { st.dataset.was = text; st.className = s.failed ? 'bad' : s.ready ? 'ok' : ''; st.textContent = text; } if (!s.ready) return;
    $('total').textContent = s.total; $('totalText').textContent = s.total === 1 ? 'speuler in Sambèk' : 'speulers in Sambèk'; $('nOpen').textContent = s.open; $('nList').textContent = s.groups.reduce((n, g) => n + g.count, 0); $('nPriv').textContent = s.hidden; $('nSolo').textContent = s.solo;
    rows($('places'), tally(everyone()), 'Now niemand mi ’n plek op de kaort'); rows($('groups'), s.groups.map(g => [`Groepke ${number(g.room)}`, g.count]), 'D’r stí nog gin groepke in de lijst.');
    if (!samples.length || samples[samples.length - 1].n !== s.total) { samples.push({ t: Date.now(), n: s.total }); if (samples.length > 3000) samples.shift(); rows($('rows'), samples.slice(-200).reverse().map(p => [exact(p.t), p.n]), ''); drawChart(); hover(); }
    drawMap(); arrivals(s.total);
  }

  // ---------- earlier days ----------
  // Counted by tally.js in the game and kept at GoatCounter, which refreshes these numbers at most every four hours.
  // It answers 404 for something that has not happened yet, and refuses everything until its setting "Allow adding visitor counts on your website" is on.
  const PAST = [['/', 'Bezuukers'], ['game-started', 'Begonne mi speule'], ['game-finished', 'Duvel gepakt, spul uit'], ['play-solo', 'Allinnig gespuld'], ['play-open', 'In ’t open durp gespuld'], ['play-group', 'In ’n groepke gespuld'], ['de-stip', 'In De Stip gewist']];
  const day = back => { const d = new Date(); d.setDate(d.getDate() - back); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  async function count(what, back) { const r = await fetch(`https://danielm.goatcounter.com/counter/${encodeURIComponent(what)}.json?start=${day(back)}`); if (r.status === 404) return '0'; if (!r.ok) throw new Error(r.status); return String((await r.json()).count); }
  async function past() {
    const list = []; try { for (const [what, name] of PAST) { const get = [0, 6, 29].map(b => count(what, b)); list.push([name, ...await Promise.all(list.length ? get.map(p => p.catch(() => '–')) : get)]); } } catch { if ($('past').hidden) $('pastNote').textContent = 'De tellinge zien d’r now efkes nie'; return; }
    rows($('pastRows'), list, ''); $('past').hidden = false; $('pastNote').textContent = 'Zonder name geteld. De getalle kunne ’n paor uur achterlope.';
  }
  past(); setInterval(past, 3600000);

  setInterval(() => { drawChart(); hover(); if (last && last.failed) Multi.watch(show, said); }, 5000); // also tries again when the connection could not be made
  const redraw = () => { base = null; drawMap(); drawChart(); }; addEventListener('resize', redraw); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
  fetch('../map.json').then(r => r.json()).then(m => { map = m; drawMap(); if (last) show(last); }).catch(() => { }); Multi.watch(show, said);
})();
