// Story, tasks, controls and mini-games.
'use strict';
window.sambeekLoaded = typeof THREE !== 'undefined' && typeof World !== 'undefined' && typeof GoogleMode !== 'undefined' && typeof Multi !== 'undefined' && typeof Zammeks !== 'undefined' && typeof Pub !== 'undefined' && typeof Horse !== 'undefined' && typeof STORIES !== 'undefined' && typeof Lang !== 'undefined';
if (window.sambeekLoaded) (async () => {
  const $ = id => document.getElementById(id), KEY = 'sambeek-bell-1';
  const fresh = () => ({ stage: 'intro', done: [], stories: [], spent: 0, horse: false, rim: [], time: 0, late: false, bike: false, riding: false, mount: 0, x: 3, z: 14, yaw: .35, track: null });
  let S = fresh(), playing = false, google = false, busy = false, sound = true, pos = { x: 3, z: 14 }, yaw = .35, pitch = .06, walkTo = null, near = null, route = [], routeT = 0, lap = null, boost = 0, devil = null, reach = {}, bob = 0, moving = false;
  const TIME = 27 * 60; // seconds until midnight. The pub, the introduction and the end do not count. Nobody loses when it runs out.
  const keys = new Set(); let stick = null;

  // Winter plays on Christmas night, summer on the evening of Sint-Jan. The story and the saved game are the same.
  const Z = World.summer, WISH = Z ? '’n Schôn Sint-Jan' : '’n Zalig Kerstmis';

  // ---------- places ----------
  const SITES = {
    tower: { x: 1, z: 7, r: 13, name: 'Sint-Janstoren', ll: [51.63575, 5.96463] },
    statue: { x: 13.8, z: -26.7, r: 13, name: 'Duvel van Sambèk', task: 'Lees ’t verhaol bij den duvel', verb: '’t Bord leze', ll: [51.63594, 5.9649] },
    football: { x: 178, z: -341, r: 24, name: 'VV Sambeek', task: 'Win ’n fiets bij de voetbal', verb: 'Penalty’s schiete', ll: [51.63877, 5.96727] },
    cross: { x: 51.8, z: 347.1, r: 10, name: '’t Wegkruus', task: 'Zuuk de wurd op ’t wegkruus', verb: '’t Kruus leze', ll: [51.632584, 5.965453] },
    linde: { x: 269.5, z: 376, r: 11, name: 'De Linde van Sambèk', task: 'Haol ’n tekske van de dikke linde', verb: 'Den boom bekieke', ll: [51.632324, 5.968604] },
    lock: { x: 1174.6, z: -466.1, r: 26, name: 'Sluis Sambèk', task: 'Haol Maoswater bij de sluis', verb: 'Mi de sluiswachter praote', ll: [51.63989, 5.9817] }
  };
  const TASKS = ['statue', 'football', 'cross', 'linde', 'lock'];
  // Where the devil hides in Street View mode, where he cannot run along the road.
  const HIDES = [[51.6382, 5.9629], [51.6342, 5.9668], [51.6316, 5.9695]];

  // ---------- sound ----------
  let ac; const audio = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { } };
  function ring(f, vol = .25, len = 2.6) { if (!sound || !ac) return; const t = ac.currentTime; for (const [m, v] of [[1, 1], [2, .5], [2.4, .35], [3, .22], [4.2, .12]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(vol * v, t); g.gain.exponentialRampToValueAtTime(.0004, t + len / Math.sqrt(m)); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); } }
  function crunch() { if (!sound || !ac) return; const n = ac.sampleRate * .09, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 700; g.gain.value = .07; s.buffer = b; s.connect(f).connect(g).connect(ac.destination); s.start(); }

  // ---------- saving ----------
  function save() { S.x = pos.x; S.z = pos.z; S.yaw = yaw; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } }
  function load() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.stage && Array.isArray(o.done)) return { ...fresh(), ...o, mount: Horse.KINDS[o.mount - 1] ? o.mount : 0 }; } catch { } return null; }

  // ---------- phone controls ----------
  const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch { } };
  // Keeps the screen on while playing. Browsers drop this when the page is hidden, so it is asked for again.
  let awake = null; async function stayAwake() { try { if (playing && !document.hidden && navigator.wakeLock && (!awake || awake.released)) awake = await navigator.wakeLock.request('screen'); } catch { } } document.addEventListener('visibilitychange', stayAwake);
  if (document.fullscreenEnabled) { $('bFull').hidden = false; $('bFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { }); document.addEventListener('fullscreenchange', () => { $('bFull').textContent = document.fullscreenElement ? 'Klèn scherm' : 'Hil scherm'; }); }
  const phone = matchMedia('(pointer: coarse), (max-width: 640px)'), onPhone = () => document.body.classList.toggle('desk', !phone.matches); phone.addEventListener('change', onPhone); onPhone();
  function menu(on) { $('bar').classList.toggle('open', on); $('bMenu').setAttribute('aria-expanded', on); $('bMenu').title = on ? 'Dicht' : 'Menu'; $('bMenu').setAttribute('aria-label', $('bMenu').title); }
  function dropStick() { stick = null; $('stick').firstElementChild.style.transform = ''; }
  { const st = $('stick'), knob = st.firstElementChild; let id = null; // push the knob a little to walk, all the way to run
    const move = e => { if (e.pointerId !== id || busy) return; const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .75), y = (e.clientY - r.top - R) / (R * .75); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick = l < .15 ? null : { x, y }; knob.style.transform = `translate(${x * R * .6}px,${y * R * .6}px)`; };
    st.addEventListener('pointerdown', e => { e.preventDefault(); audio(); id = e.pointerId; try { st.setPointerCapture(id); } catch { } move(e); }); st.addEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) st.addEventListener(t, e => { if (e.pointerId === id) { id = null; dropStick(); } }); st.addEventListener('contextmenu', e => e.preventDefault()); }
  $('bMenu').onclick = () => menu(!$('bar').classList.contains('open')); $('bar').addEventListener('click', () => menu(false));
  $('quest').addEventListener('click', e => { if (!e.target.closest('li')) $('quest').classList.toggle('open'); });

  // ---------- dialogs ----------
  let toastT; function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 3200); }
  function open(build) { busy = true; walkTo = null; keys.clear(); dropStick(); menu(false); showChat(false); $('card').replaceChildren(); $('dlg').hidden = false; $('act').hidden = true; return new Promise(res => build($('card'), v => { $('dlg').hidden = true; busy = false; save(); res(v); })); }
  const el = (tag, text, parent, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; parent && parent.append(e); return e; };
  // Shows a card with paragraphs and buttons. Resolves with the index of the button pressed.
  function say(title, text, buttons = ['Wijer'], site) { return open((c, end) => { el('h2', title, c); for (const t of [].concat(text)) el('p', t, c); if (site) { const a = el('a', 'Bekiek dees plek in Google Street View', el('p', '', c)); a.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${site.ll.join(',')}`; a.target = '_blank'; a.rel = 'noopener'; } const r = el('div', '', c, 'row'); buttons.forEach((b, i) => { const x = el('button', b, r); x.onclick = () => end(i); if (!i) x.focus({ preventScroll: true }); }); }); }
  async function quiz(title, text, options, right, hint, site) { let t = text; for (; ;) { const order = options.map((_, i) => i).sort(() => Math.random() - .5), n = await say(title, t, order.map(i => options[i]), site); if (order[n] === right) return; t = [hint, ...[].concat(text).slice(-1)]; } }

  function finish(id, msg) { S.done.push(id); msg += ' (+2 pilskes)'; ring(660, .2); buzz([60, 60, 120]); if (TASKS.every(t => S.done.includes(t))) { S.stage = 'chase'; toast(msg); setTimeout(startChase, 1800); } else { S.track = null; toast(msg); } refresh(); save(); }

  // ---------- tasks ----------
  const ACT = {
    async tower() {
      if (S.stage === 'intro') {
        await say('De koster', [`“Hé, gij daor! ’t Is ${Z ? 'Sint-Jan' : 'Kerstnacht'}, en ons klènste klökske is nog altijd weg. De pastoor was vergete um ’t te wije, en toen kos den duvel ’t zo meepakke. Da’s ’t Duvelsklökske.”`, '“Dizzen toren stí hier al sinds 1486. Den bliksem hi ’m nie klein gekrege, en den oorlog ok nie, al is de kerk toen wel kapot gegaon. Dan krigt den duvel ’m ok nie klein.”'], ['Hoe krieg ik ’t klökske truug?'], SITES.tower);
        await say('De koster', ['“Um ’n klok te wije hedde drie dinger nodig: ’n tekske van de dikke linde, water uit de Maos, en de wurd van ’t aauw wegkruus. En lees ok ’t verhaol bij ’t beeld, dan witte mi wie ge te doen het.”', '“De sluis is ’n hil end lôpe. Bij de voetbal kunde ’n fiets winne. Haol die mar irst.”', '“In dit spul is ’t now 27 minute vur twelf, hoe laat ’t bij ow thuis ok is. Bove ziede hoeveul speultijd ge nog het.”'], ['Ik gao al']);
        S.stage = 'gather'; S.track = 'statue'; refresh(); save(); toast('De klok lupt! Ge het 27 minute speultijd');
      } else if (S.stage === 'bless') await finale();
      else await say('De koster', S.stage === 'end' ? [`“Heur ’m ’s luije. ${WISH} van hil Sambèk.”`] : ['“Nog nie, jong. Haol irst alles wa op oew lijstje stí, dan pakke we dieje duvel wel.”'], ['Houdoe'], SITES.tower);
    },
    async statue() {
      await quiz('Duvel van Sambèk', ['Op ’t bord bij ’t beeld stí ’t verhaol. Den toren kreeg z’n klokke, mar de pastoor vergaat um de klènste te wije. Den duvel greep ’m en smeet ’m in ’t moeras Luneven, onder Boxmeer. As ’t stil is mi Kerstnacht, zegge ze, dan kunde ’m nog heure luije.', 'Wurrum kos den duvel ’t klökske meepakke?'], ['’t Was nie gewijd', '’t Was van goud', 'Niemand ha d’r vur betaold'], 0, 'Neeje. Lees ’t nog ’s: wa was de pastoor vergete?', SITES.statue);
      finish('statue', 'Now kende ’t verhaol');
    },
    async cross() {
      await quiz('’t Wegkruus', [(Z ? 'D’r zit mos' : 'D’r lee sneeuw') + ' op d’n aauwe tekst. Ge veegt ’m d’r af, mar één wurd is zo versleete dagge ’t nie mir kunt leze:', '“Dit deedt ik voor u. Wat deedt gij voor ____?”'], ['mij', 'ons', 'Sambèk'], 0, 'Da klopt nie. Hij aon ’t kruus hi ’t over z’n eige.', SITES.cross);
      finish('cross', 'Ge kent de wurd');
    },
    async linde() {
      if (google) { await quiz('De Linde van Sambèk', ['Dit is de dikste linde van hil Nederland. Ze stí hier al eeuwe.', 'Hoe dik is de stam, as ge d’r umhene mit?'], ['Bekant 8 meter', '’n Meter of 3', '’n Meter of 15'], 0, 'Kiek nog ’s goed. D’r zien zowa vijf man nodig um ’m hand in hand te umarme.', SITES.linde); finish('linde', 'D’r valt ’n tekske in oew hand'); return; }
      await say('De Linde van Sambèk', ['Dit is de dikste linde van hil Nederland: bekant 8 meter rond en 23 meter hoog. Ze stí hier al eeuwe.', 'Mar ge krigt nie zomar ’n tekske. Lôp irst ’n hil rondje um de stam, en blijf d’r kort bij.'], ['Rondje lôpe'], SITES.linde);
      lap = { last: Math.atan2(pos.z - 376, pos.x - 269.5), sum: 0 }; toast('Lôp ’n hil rondje um den boom');
    },
    async football() { if (await penalties()) { S.bike = true; S.riding = true; S.mount = 0; finish('football', 'Ge het ’n fiets gewonne'); } },
    async lock() { if (await lockGame()) finish('lock', 'Ge het ’n fleske Maoswater'); },
    async devil() {
      if (google && S.hide < HIDES.length - 1) { S.hide++; toast('Weg is ie! Gao op z’n gelach af nor de volgende plek'); ring(180, .2); refresh(); return; }
      if (devil) { World.scene.remove(devil.g); devil = null; }
      buzz([80, 50, 80, 50, 160]); await say('Hebbes!', ['“Ho mar, ho mar!” hijgt den duvel. “Mar vur niks gí de zon op. Twee vraoge over Sambèk. Witte ze allebei, dan is ’t klökske van ow.”'], ['Vraog mar op']);
      await quiz('D’n irste vraog van den duvel', ['“Uit welk jaor is ’t aauwste stuk van den toren?”'], ['1486', '1294', '1702'], 0, '“Mis! Da jaor heurt bij ’n aander verhaol.” Denk ’s truug aon wa de koster zin.');
      await quiz('De twidde vraog van den duvel', ['“De naom Sambeek komt van ’nen aauwere naom. Welke was da?”'], ['Zandbeek', 'Sint-Jansbeek', 'Samenbeek'], 0, '“Ha! Mis. Denk ’s aon wa ge tusse oew tenen krigt aon de kant van de Maos.”');
      S.stage = 'bless'; S.track = 'tower'; toast('Ge het ’t klökske. Breng ’t nor den toren (+3 pilskes)'); ring(880, .3); refresh(); save();
    }
  };
  function startChase() { if (S.stage !== 'chase' || S.pub) return; S.hide = 0; S.track = 'devil'; ring(140, .3); if (!google) { let best = 0, bd = 1e9; World.nodes.forEach((n, i) => { if (!n.ok) return; const d = Math.abs(Math.hypot(n.x - pos.x, n.z - pos.z) - 90); if (d < bd) { bd = d; best = i; } }); const n = World.nodes[best]; if (devil) World.scene.remove(devil.g); devil = { g: World.figure({ coat: 0x9c2020, skin: 0xc23a2e, trousers: 0x4a1418, devil: true }), at: best, to: best, prev: -1, x: n.x, z: n.z, tired: 0, run: 0 }; const b = World.bell(.6); b.position.set(.45, .5, .2); devil.g.add(b); World.scene.add(devil.g); } toast('D’r luit ’n klökske, hier kortbij. Pak den duvel!'); refresh(); }

  // ---------- mini-games ----------
  function penalties() {
    return open((c, end) => {
      el('h2', 'Drie goals vur ’n fiets', c); const p = el('p', 'De bal gí hin en wir. Schiet as de keeper ergens aanders stí.', c), cv = el('canvas', '', c); cv.width = 1000; cv.height = 460; const r = el('div', '', c, 'row'), shoot = el('button', 'Schiete', r), quit = el('button', 'Ik kom straks truug', r), g = cv.getContext('2d');
      let t = 0, last = performance.now(), aim = 0, ball = null, goals = 0, live = true; const keeper = () => 500 + Math.sin(t * 1.9) * 250 + Math.sin(t * 3.7) * 60;
      const kick = () => { if (!ball && live) { audio(); ball = { x: aim, k: 0 }; } }; shoot.onclick = cv.onclick = kick; quit.onclick = () => { live = false; end(false); }; shoot.focus();
      (function draw(now) {
        if (!live) return; const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; t += dt; if (!ball) aim = 500 + Math.sin(t * 1.25 + 1) * 330;
        g.fillStyle = '#3d4a7c'; g.fillRect(0, 0, 1000, 220); g.fillStyle = '#9fc0b4'; g.fillRect(0, 220, 1000, 240); g.strokeStyle = '#c9d5e8'; g.lineWidth = 1.5; g.beginPath(); for (let x = 130; x <= 870; x += 24) { g.moveTo(x, 50); g.lineTo(x, 235); } for (let y = 50; y < 235; y += 24) { g.moveTo(130, y); g.lineTo(870, y); } g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 10; g.strokeRect(130, 50, 740, 190); g.fillStyle = '#9fc0b4'; g.fillRect(120, 236, 760, 10);
        const k = keeper(); g.fillStyle = '#ffd27a'; g.fillRect(k - 24, 130, 48, 66); g.fillStyle = '#1d2433'; g.fillRect(k - 22, 196, 17, 44); g.fillRect(k + 5, 196, 17, 44); g.strokeStyle = '#ffd27a'; g.lineWidth = 15; g.lineCap = 'round'; g.beginPath(); g.moveTo(k - 20, 140); g.lineTo(k - 62, 108); g.moveTo(k + 20, 140); g.lineTo(k + 62, 108); g.stroke(); g.fillStyle = '#e3b18f'; g.beginPath(); g.arc(k, 108, 20, 0, 7); g.fill();
        let bx = aim, by = 410, R = 26; if (ball) { ball.k += dt * 2.4; bx = ball.x; by = 410 - ball.k * 250; R = 26 - ball.k * 11; if (ball.k >= 1) { const saved = Math.abs(keeper() - ball.x) < 78, wide = ball.x < 150 || ball.x > 850; if (!saved && !wide) { goals++; ring(520 + goals * 120, .2, 1); } p.textContent = goals >= 3 ? 'Drie goals! De fiets is van ow.' : (saved ? 'Gepakt! ' : wide ? 'Op de paol! ' : 'Goal! ') + `Ge het ’r ${goals} van de 3.`; ball = null; if (goals >= 3) { live = false; shoot.textContent = 'Pak de fiets'; quit.remove(); cv.onclick = null; shoot.onclick = () => end(true); shoot.focus(); return; } } }
        g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, R, 0, 7); g.fill(); g.fillStyle = '#1d2433'; g.beginPath(); g.arc(bx, by, R * .35, 0, 7); g.fill(); if (!ball) { g.strokeStyle = '#a8322a'; g.lineWidth = 5; g.beginPath(); g.moveTo(aim, 370); g.lineTo(aim, 330); g.moveTo(aim - 11, 343); g.lineTo(aim, 329); g.lineTo(aim + 11, 343); g.stroke(); } requestAnimationFrame(draw);
      })(last);
    });
  }
  function lockGame() {
    return open((c, end) => {
      el('h2', '’t Leste schip van de nacht', c); const p = el('p', '“Help mijn ’s um dees schip stroomop te krijge: van ’t lege water links nor ’t hoge water rechts. Dan meugde oew fleske vulle. Doe wel alles op de goeie volgorde.”', c), cv = el('canvas', '', c); cv.width = 1000; cv.height = 380; const g = cv.getContext('2d'), r = el('div', '', c, 'row');
      const st = { lo: 0, hi: 0, lv: 0, x: 120, tx: 120, tv: 0, L: 0, H: 0 }; let live = true, last = performance.now(), won = false; const LOW = 260, HIGH = 160;
      const tell = t => { p.textContent = t; }, idle = () => Math.abs(st.x - st.tx) < 3 && Math.abs(st.lv - st.tv) < .01, B = (t, f) => { const b = el('button', t, r); b.onclick = () => { if (won) return; if (!idle()) return tell('Wacht efkes tot ’t water en ’t schip stil zien.'); f(); }; return b; };
      B('Lege deur', () => { if (st.lv > .02) return tell('’t Water in de kolk stí nog te hoog. Laot ’t d’r irst uit lôpe.'); if (st.tx === 120 || st.tx === 500) { st.L = st.L ? 0 : 1; tell(st.L ? 'De lege deur is ope.' : 'De lege deur is dicht.'); } });
      B('Schip vaore', () => { if (st.tx === 120) { if (!st.L) return tell('De lege deur is dicht. ’t Schip kan d’r nie in.'); st.tx = 500; tell('’t Schip vaort de kolk in.'); } else if (st.H) { st.tx = 1200; won = true; tell('De schipper zwaait en vaort wijer, op Vortum-Mullem aon. Goed gedaon!'); r.replaceChildren(); const b = el('button', '’t Fleske vulle', r); b.onclick = () => { live = false; end(true); }; b.focus(); } else tell('De hoge deur is dicht. ’t Schip mot wachte.'); });
      B('Water d’rin', () => { if (st.L) return tell('De lege deur stí ope. Zo lupt ’t water d’r krek zo hard wir uit.'); st.tv = 1; tell('De kolk lupt vol en ’t schip gí umhoog.'); });
      B('Water d’ruit', () => { if (st.H) return tell('De hoge deur stí ope. Zo lupt de hil Maos leeg.'); st.tv = 0; tell('De kolk lupt leeg.'); });
      B('Hoge deur', () => { if (st.lv < .98) return tell('De Maos stí hoger as de kolk. Laot de kolk irst vol lôpe.'); st.H = st.H ? 0 : 1; tell(st.H ? 'De hoge deur is ope.' : 'De hoge deur is dicht.'); }); B('Ik kom straks truug', () => { live = false; end(false); });
      (function draw(now) {
        if (!live) return; const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; const mv = (a, b, s) => Math.abs(a - b) < s ? b : a + Math.sign(b - a) * s; st.x = mv(st.x, st.tx, dt * 220); st.lv = mv(st.lv, st.tv, dt * .45); st.lo = mv(st.lo, st.L, dt * 2); st.hi = mv(st.hi, st.H, dt * 2);
        const wy = LOW + (HIGH - LOW) * st.lv; g.fillStyle = '#7481aa'; g.fillRect(0, 0, 1000, 380); g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) g.fillRect((i * 137) % 1000, (i * 71 + now / 30) % 330, 3, 3);
        const sy = st.x < 300 ? LOW : st.x > 720 ? HIGH : wy; g.fillStyle = '#2c3142'; g.beginPath(); g.moveTo(st.x - 125, sy - 24); g.lineTo(st.x + 135, sy - 24); g.lineTo(st.x + 112, sy + 24); g.lineTo(st.x - 118, sy + 24); g.fill(); g.fillStyle = '#a8322a'; g.fillRect(st.x - 50, sy - 38, 150, 14); g.fillStyle = '#f7f9fc'; g.fillRect(st.x - 112, sy - 62, 46, 38); g.fillStyle = '#ffd27a'; g.fillRect(st.x - 104, sy - 54, 30, 14);
        g.fillStyle = '#34466fe0'; g.fillRect(0, LOW, 290, 120); g.fillRect(290, wy, 430, 380 - wy); g.fillRect(720, HIGH, 280, 220); g.fillStyle = '#8d93a3'; g.fillRect(0, 340, 1000, 40); g.fillStyle = '#ffd27a'; g.fillRect(280, 120 + st.lo * 215, 20, 220 - st.lo * 215); g.fillRect(710, 120 + st.hi * 215, 20, 220 - st.hi * 215); g.fillStyle = '#fff'; const F = phone.matches && innerWidth < 700 ? 44 : 24; g.font = `700 ${F}px "Alegreya Sans",sans-serif`; g.fillText(Lang.tr('Leeg water'), 20, 328); g.textAlign = 'right'; g.fillText(Lang.tr('Hoog water'), 984, 328); g.textAlign = 'left'; requestAnimationFrame(draw);
      })(last);
    });
  }
  function carillon() {
    return open((c, end) => {
      el('h2', 'Luij ’m nor huus', c); const p = el('p', 'Luster nor de klokke en speult ’t krek zo nao. Mi de toetse 1 tot 4 gí ’t ok.', c), r = el('div', '', c, 'row bells'), F = [392, 494, 587, 784], C = ['#e9b44c', '#d9775f', '#8fb7a5', '#9fb0dd'], tune = [0, 1, 2, 3, 2, 0].map(() => Math.floor(Math.random() * 4)); let round = 3, at = 0, listen = false;
      const bs = F.map((f, i) => { const b = el('button', String(i + 1), r); b.style.background = C[i]; b.onclick = () => hit(i); return b; }), flash = i => { bs[i].classList.add('lit'); ring(F[i], .25, 1.8); setTimeout(() => bs[i].classList.remove('lit'), 330); };
      const play = () => { listen = false; at = 0; tune.slice(0, round).forEach((n, i) => setTimeout(() => flash(n), 700 + i * 620)); setTimeout(() => { listen = true; p.textContent = `Now gij: ${round} klanke.`; }, 700 + round * 620); };
      const hit = i => { if (!listen) return; flash(i); if (i !== tune[at]) { listen = false; p.textContent = 'Krek nie. Luster nog ’s.'; setTimeout(play, 700); return; } if (++at === round) { listen = false; if (round === 6) { p.textContent = 'Hil ’t durp heurt ’t.'; removeEventListener('keydown', onKey); setTimeout(() => end(true), 1500); } else { round = Math.min(6, round + 1); p.textContent = 'Goed zo. Now ene mir.'; setTimeout(play, 600); } } };
      const onKey = e => { if (/^[1-4]$/.test(e.key) && !e.repeat) hit(e.key - 1); }; addEventListener('keydown', onKey); play();
    });
  }
  async function finale() {
    await say('’t Wije', ['De koster doupt ’t lindetekske in ’t Maoswater, sprenkelt ’t over ’t klökske, en zeet de wurd van ’t kruus. ’t Klökske wordt werm in oew hand.', '“Now is ’t van Sambèk. Umhoog d’r mee, den toren in, en luij ’m zelf mar.”'], ['’t Klökske luije']);
    await carillon(); S.stage = 'end'; tally('game-finished', 'Game finished');S.track = null; [0, 400, 800, 1200, 1700].forEach((t, i) => setTimeout(() => ring([392, 494, 587, 784, 392][i], .3, 4), t));
    const m = Math.max(1, Math.round(S.time / 60)); refresh(); save();
    await say('’t Klökske is thuis', [`Ge het ’t Duvelsklökske in ${m} ${m > 1 ? 'minute' : 'minuut'} truug gebrocht, en ${S.stories.length} van de 15 verhaole geleze. Oewe rang: ${rankOf(earned())}.`, S.time <= TIME ? 'Ge waart op tijd, vur twelf uur!' : '’t Waar al nao twelf uur, mar da vertelle we nie.', `Den duvel stampt mopperend truug nor ’t Luneven, en hil de Grotestraot dur gaon de raomkes ope um te lustere. ${WISH}!`], ['Nog efkes rondlôpe']);
  }

  // ---------- your own face ----------
  // The photo is cut out in the browser and kept in localStorage. It is never sent anywhere.
  const FACE = 'sambeek-face'; let face = null, me = null, heading = 0, third = false;
  function setThird(on) { third = on; $('bCam').textContent = on ? 'Dur oew eige ogen' : 'Oew eige zien'; }
  function buildMe() { if (!World.scene) return; if (me) World.scene.remove(me); me = World.avatar(face, /^rim$/i.test(pref.name) ? 0xe0a526 : undefined); me.visible = false; const tag = Multi.cleanName(pref.name) && World.nameTag(Multi.cleanName(pref.name), 2.62); if (tag) me.add(tag); me.tag = tag; World.scene.add(me); GoogleMode.setFace(face ? face.badge : null); }
  function makeFace(src) { // src: 240 x 300 canvas or image with the face filling it
    const c = document.createElement('canvas'); c.width = 240; c.height = 300; const g = c.getContext('2d'); g.drawImage(src, 0, 0, 240, 300);
    const d = g.getImageData(60, 120, 120, 60).data; let r = 0, gr = 0, b = 0, n = d.length / 4; for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; } const skin = (Math.round(r / n) << 16) | (Math.round(gr / n) << 8) | Math.round(b / n);
    g.globalCompositeOperation = 'destination-in'; g.save(); g.translate(120, 150); g.scale(1, 1.25); const m = g.createRadialGradient(0, 0, 88, 0, 0, 119); m.addColorStop(0, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(-120, -120, 240, 240); g.restore();
    const q = document.createElement('canvas'); q.width = q.height = 96; const k = q.getContext('2d'); k.beginPath(); k.arc(48, 48, 44, 0, 7); k.save(); k.clip(); k.drawImage(src, 0, src.height * .1, src.width, src.width, 0, 0, 96, 96); k.restore(); k.lineWidth = 6; k.strokeStyle = '#fff'; k.stroke();
    return { canvas: c, skin, badgeC: q, badge: q.toDataURL() };
  }
  function loadFace() { return new Promise(ok => { let u; try { u = localStorage.getItem(FACE); } catch { } if (!u) return ok(); const i = new Image(); i.onload = () => { try { face = makeFace(i); } catch { } ok(); }; i.onerror = () => ok(); i.src = u; }); }
  function facePicker() {
    if (busy) return; return open((c, end) => {
      el('h2', 'Oew eige gezicht', c); const p = el('p', `${phone.matches ? 'Maok of kies' : 'Kies'} ’n foto van oew eige, recht van vurre. De foto blieft op dit apparaot en wordt nörges hin gestuurd.`, c), src = el('div', '', c, 'row'), picker = (id, label) => { const f = el('input', '', c), b = el('button', label, src); f.type = 'file'; f.accept = 'image/*'; f.id = id; f.hidden = true; b.onclick = () => { f.value = ''; f.click(); }; f.onchange = () => read(f.files[0]); return b; };
      // On a phone this opens the selfie camera. Computers ignore 'capture', so the button is only shown on phones.
      if (phone.matches) { picker('faceCam', 'Foto maoke'); $('faceCam').setAttribute('capture', 'user'); } const file = picker('faceFile', 'Foto kieze');
      const nl = el('label', 'Hoe hiet ge?', c), nm = el('input', '', nl); nm.type = 'text'; nm.maxLength = 16; nm.id = 'faceName'; nm.autocomplete = 'off'; nm.placeholder = 'Bijnaam'; nm.value = pref.name; nm.onchange = () => { pref.name = Multi.cleanName(nm.value); savePref(); buildMe(); }; const cv = el('canvas', '', c, 'face'); cv.width = 480; cv.height = 600; cv.hidden = true; const lab = el('label', 'Grotter of klènder', c); lab.hidden = true; const z = el('input', '', lab); z.type = 'range'; z.min = 1; z.max = 5; z.step = .01; z.id = 'faceZoom';
      const r = el('div', '', c, 'row'), ok = el('button', 'Dees gebruike', r); ok.disabled = true; if (face) el('button', 'Gezicht weghaole', r).onclick = () => { try { localStorage.removeItem(FACE); } catch { } face = null; pref.share = false; savePref(); buildMe(); end(); }; el('button', 'Truug', r).onclick = () => end();
      let img = null, x = 0, y = 0, d = null; const g = cv.getContext('2d'), fit = () => Math.max(480 / img.width, 600 / img.height) * z.value;
      const paint = guide => { const s = fit(), mx = Math.max(0, (img.width * s - 480) / 2), my = Math.max(0, (img.height * s - 600) / 2); x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); g.fillStyle = '#ccc'; g.fillRect(0, 0, 480, 600); g.drawImage(img, 240 + x - img.width * s / 2, 300 + y - img.height * s / 2, img.width * s, img.height * s); if (!guide) return; g.fillStyle = '#1d243399'; g.beginPath(); g.rect(0, 0, 480, 600); g.moveTo(445, 300); g.ellipse(240, 300, 205, 262, 0, 0, Math.PI * 2, true); g.fill('evenodd'); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.ellipse(240, 300, 205, 262, 0, 0, 7); g.stroke(); };
      const read = f => { if (!f) return; const u = URL.createObjectURL(f), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); const q = Math.min(1, 1400 / Math.max(i.width, i.height)); img = document.createElement('canvas'); img.width = Math.round(i.width * q); img.height = Math.round(i.height * q); img.getContext('2d').drawImage(i, 0, 0, img.width, img.height); x = y = 0; old = 1; z.value = 1; cv.hidden = lab.hidden = false; ok.disabled = false; p.textContent = 'Sleep en maok grotter tot oew gezicht krek in ’t ovaol past.'; paint(true); }; i.onerror = () => { URL.revokeObjectURL(u); p.textContent = 'Dees foto kan ik nie leze. Probeer ’ne JPG of PNG.'; }; i.src = u; };
      let old = 1; z.oninput = () => { x *= z.value / old; y *= z.value / old; old = z.value; paint(true); };
      cv.onpointerdown = e => { d = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); }; cv.onpointermove = e => { if (!d) return; const k = 480 / cv.clientWidth; x += (e.clientX - d[0]) * k; y += (e.clientY - d[1]) * k; d = [e.clientX, e.clientY]; paint(true); }; cv.onpointerup = cv.onpointercancel = () => d = null;
      ok.onclick = () => { paint(false); const s = document.createElement('canvas'); s.width = 240; s.height = 300; s.getContext('2d').drawImage(cv, 0, 0, 240, 300); face = makeFace(s); let kept = true; try { localStorage.setItem(FACE, s.toDataURL('image/jpeg', .86)); } catch { kept = false; } buildMe(); setThird(true); heading = yaw; end(); if (Multi.room) Multi.shareFace(); toast(kept ? 'Da bende gij! Drej rond um oew eige te zien' : 'Da bende gij! Mar bewaore lukt hier nie'); };
      file.focus({ preventScroll: true });
    });
  }
  function drawMe(dt) { // figure and camera for the view from behind
    const cam = World.camera; me.visible = third; if (!third && !S.mount) { drawSteed(0, dt); return; } if (moving) { const t = Math.atan2(lastMove[0], lastMove[1]), d = Math.atan2(Math.sin(t - heading), Math.cos(t - heading)); heading += d * Math.min(1, dt * 10); } const up = drawSteed(S.mount, dt); if (!third) return; me.position.set(pos.x, up, pos.z); me.rotation.y = heading; if (me.tag) me.tag.position.y = 2.62 + (S.mount ? steed.seat : 0);
    const f = me.fig, w = moving ? Math.sin(bob * (S.riding ? 1.1 : 2.8)) : 0; me.bike.visible = S.riding; f.position.set(0, S.riding ? .16 : 0, S.riding ? -.18 : 0); f.legs.forEach((l, i) => l.rotation.x = S.riding ? -.65 + (i ? w : -w) * .4 : (i ? w : -w) * .6); f.arms.forEach((a, i) => a.rotation.x = S.riding ? -1 : (i ? -w : w) * .5); { const t = performance.now(), v = t - myWave < 1800; f.arms[1].rotation.z = v ? 2.7 + Math.sin(t / 90) * .35 : .15; if (S.mount) sit(f, steed); else f.legs.forEach(l => l.rotation.z = 0); if (v) f.arms[1].rotation.x = 0; }
    const p = pitch - .16, dx = Math.sin(yaw) * Math.cos(p), dz = Math.cos(yaw) * Math.cos(p); let D = .8; while (D < (S.mount ? 6.4 : S.riding ? 5 : 3.8) && World.blocked(pos.x + dx * (D + .5), pos.z + dz * (D + .5)) !== 'wall') D += .2; cam.position.set(pos.x + dx * D, Math.max(.35, 1.85 + (S.mount ? steed.seat : 0) - Math.sin(p) * D), pos.z + dz * D); cam.rotation.set(p, yaw, 0);
  }
  let lastMove = [0, -1];

  // ---------- riding a horse of De Metworst ----------
  // S.mount is 0 on foot or by bike, else 1 + the place in Horse.KINDS. Others get it as m in the position message.
  let steed = null, wind = 1, blown = false, eatT = 0, eating = 0; const kind = () => Horse.KINDS[S.mount - 1];
  const sit = (f, h) => { f.position.set(0, h.seat, -.05); f.legs.forEach((l, i) => { l.rotation.x = -.75; l.rotation.z = i ? .5 : -.5; }); f.arms.forEach(a => a.rotation.x = -.95); };
  const swap = (h, n) => { if (h && h.n === n) return h; if (h) World.remove(h.g); if (!n) return null; h = Horse.make(Horse.KINDS[n - 1]); h.n = n; h.g.traverse(o => o.frustumCulled = false); World.scene.add(h.g); return h; };
  function drawSteed(n) { steed = swap(steed, n); if (!steed) return 0; const v = moving && !busy ? pace : 0, up = steed.pose(bob * (v > 6 ? .75 : 1.5), v, performance.now(), eating > 0 ? 1.15 : 0); steed.g.position.set(pos.x, up, pos.z); steed.g.rotation.y = heading; if (v) hoof(v, .07); return up; }
  let pace = 0;
  // A gallop costs breath. An exhausted horse only walks until it has half of it back. Friedientje stops for grass whenever it likes.
  function horsePace(run, dt) {
    const k = kind(); if (eating > 0) { eating -= dt; return 0; } if (k.eats && moving && (eatT += dt) > 28) { eatT = Math.random() * 12; eating = 2.2; toast(k.name + ' vreet irst efkes ’n hapke'); return 0; }
    const fast = run && !blown; wind = Math.max(0, Math.min(1, wind + (fast && moving ? -dt / k.wind : dt / 9))); if (!wind) { blown = true; toast('Oew pèrd is buite aosem. Efkes kalm aon'); } else if (wind > .5) blown = false; return fast ? k.run : k.walk;
  }
  const tally = (what, title) => { if (window.Tally) Tally(what, title); }; // counted without names, see tally.js
  function mount(n) { S.mount = n; if (n) { const k = ['volbloed', 'halfbloed', 'friedientje', 'knol'][n - 1]; tally('horse-' + k, 'Horse: ' + k); } if (n) S.riding = false; wind = 1; blown = false; eatT = eating = 0; walkTo = null; heading = yaw + Math.PI; refresh(); save(); if (!n) return toast('Ge stot wir mi de bene op de grond'); buzz([20, 60, 20]); [880, 990, 780, 660].forEach((f, i) => setTimeout(() => ring(f, .07, .25), i * 90)); toast(`Ge zit op ${['de volbloed', 'de halfbloed', 'Friedientje', 'de knol'][n - 1]}. Vort!`); }
  async function stable() {
    if (busy || google || S.pub) return; const n = await open((c, end) => {
      el('h2', 'Te pèrd!', c); el('p', 'De Metworst hi vier pèrd staon. Wellek wilde gij?', c); const box = el('div', '', c, 'horses'), pics = Horse.pictures();
      Horse.KINDS.forEach((k, i) => { const b = el('button', '', box); if (pics[i]) { const m = el('img', '', b); m.src = pics[i]; m.alt = ''; } el('b', k.name, b); el('span', k.text, b); b.setAttribute('aria-pressed', S.mount === i + 1); b.onclick = () => end(i + 1); });
      el('button', 'Truug', el('div', '', c, 'row')).onclick = () => end(0);
    }); if (n) mount(n);
  }

  function credit() { const p = el('p', '© 2026 Daniel van Mil, ', $('card'), 'small'), a = el('a', 'dvanmil@gmail.com', p); a.href = 'mailto:dvanmil@gmail.com'; }

  // ---------- playing together ----------
  const PREF = 'sambeek-multi'; let pref = { name: '', share: false }; try { pref = { ...pref, ...JSON.parse(localStorage.getItem(PREF)) }; } catch { }
  const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch { } }, groupInUrl = () => { const m = location.hash.match(/^#(groep|lijst)-([a-z0-9]{10})$/); return m ? (m[1] === 'lijst' ? 'open:' : '') + m[2] : undefined; };
  const coatBadge = p => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#' + p.coat.toString(16).padStart(6, '0'); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '700 50px "Alegreya Sans",sans-serif'; g.textAlign = 'center'; g.fillText([...p.name][0].toUpperCase(), 48, 65); return c; };
  function dress(p) { if (/^rim$/i.test(p.name)) p.coat = 0xe0a526; if (p.g) World.remove(p.g); const f = p.face ? makeFace(p.face) : null; p.g = World.avatar(f, p.coat); p.tag = World.nameTag(p.name); p.g.add(p.tag); p.shown = p.name; p.badgeC = f ? f.badgeC : coatBadge(p); p.badge = p.badgeC.toDataURL(); World.scene.add(p.g); }
  function countUp() { const n = Multi.players.size; $('bMulti').textContent = Multi.room ? `Same speule (${n + 1})` : 'Same speule'; $('bMulti').hidden = $('bWave').hidden = $('bChat').hidden = !Multi.room; $('bJoin').hidden = !!Multi.room; if (!Multi.room) endChat(); }
  const events = {
    face: () => { if (!pref.share || !face) return null; try { return localStorage.getItem(FACE); } catch { return null; } },
    chat: (p, m) => { chatLine(p.name, m); balloon(p, m); ring(620, .08, .5); if (!chatOpen()) { unread++; chatButton(); toast(`${p.name}: ${/chat\.whatsapp\.com/.test(m) ? 'WhatsApp-groepke' : m.length > 80 ? m.slice(0, 79) + '…' : m}`); } },
    joined: p => { dress(p); chatLine('', `${p.name} is d’r bij`); toast(`${p.name} löpt ok in Sambèk`); ring(740, .1, .9); countUp(); }, left: p => { if (p.g) World.remove(p.g); p.steed = swap(p.steed, 0); if (p.say) World.remove(p.say); chatLine('', `${p.name} is nor huus`); toast(`${p.name} is nor huus`); countUp(); }, faced: dress,
    treated: p => { if (!S.pub || !Pub.inside(p.tx)) return; Pub.serve(0); ring(740, .14, .7); buzz([20, 40, 20]); toast(`${p.name} gí ’n rundje. Proost!`); },
    waved: p => { const d = Math.hypot(p.tx - pos.x, p.tz - pos.z); if (d < 80) { toast(`${p.name} zwaait nor ow`); ring(880, .12, .8); } }
  };
  // Street View can walk out of the village. Others then keep seeing the last place inside it.
  let shownAt = { x: 0, z: 14 }; const myState = () => (S.pub || inVillage(pos.x, pos.z) ? shownAt = { x: pos.x, z: pos.z } : 0, { x: Math.round(shownAt.x * 10) / 10, z: Math.round(shownAt.z * 10) / 10, h: Math.round((google ? Math.PI - GoogleMode.heading() * Math.PI / 180 : third ? heading : yaw + Math.PI) * 100) / 100, r: S.riding && !google, m: google ? 0 : S.mount, b: earned(), name: pref.name });
  // Chat: a panel, plus a balloon above the head of whoever speaks.
  let unread = 0, lastSaid = -1e9; const chatOpen = () => !$('chat').hidden;
  function chatButton() { $('bChat').textContent = unread ? `Proate (${unread})` : 'Proate'; $('bChat').classList.toggle('dot', unread > 0); }
  function chatLine(who, text, mine) {
    const log = $('chatLog'), li = el('li', '', log, mine ? 'mine' : ''); if (who) el('b', who, li);
    // Only WhatsApp group invites become a link. Everything else stays plain text.
    const m = text.match(/https:\/\/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})/); if (m) { const a = el('a', 'WhatsApp-groepke ope doen', li, 'btn wa'); a.href = 'https://chat.whatsapp.com/' + m[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; } else el('span', text, li);
    while (log.children.length > 60) log.firstChild.remove(); log.scrollTop = log.scrollHeight;
  }
  function balloon(p, text) { if (p.say) World.remove(p.say); p.say = World.nameTag(text.length > 34 ? text.slice(0, 33) + '…' : text); p.sayT = performance.now(); World.scene.add(p.say); }
  function say2(v) { if (!Multi.room || performance.now() - lastSaid < 800) return false; const m = Multi.say(v); if (!m) return false; lastSaid = performance.now(); chatLine(pref.name, m, true); return true; }
  function showChat(onNow) {
    if (onNow && !Multi.room) return; $('chat').hidden = !onNow; document.body.classList.toggle('chatting', onNow); keys.clear(); dropStick(); $('chatWarn').hidden = true; if (!onNow) { $('chatIn').blur(); return; } unread = 0; chatButton(); const free = Multi.isPrivate(Multi.room); $('chatForm').hidden = !free;
    $('chatQuick').replaceChildren(...Multi.PHRASES.slice(0, free ? 4 : 10).map((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { say2(i); b.blur(); }; return b; })); $('chatLog').scrollTop = 1e6; if (free && !phone.matches) $('chatIn').focus();
  }
  function endChat() { showChat(false); $('chatLog').replaceChildren(); unread = 0; chatButton(); }
  $('bChat').onclick = () => showChat(!chatOpen()); $('chatX').onclick = () => showChat(false);
  $('chatForm').onsubmit = e => { e.preventDefault(); const i = $('chatIn'); if (!i.value.trim()) return showChat(false); const z = Zammeks.check(i.value); if (z.ok) return sendChat(i.value);
    $('chatWarn').hidden = false; $('chatWarn').querySelector('span').textContent = `Bedoelde: “${z.better}”`; $('warnFix').onclick = () => sendChat(z.better); $('warnSend').onclick = () => sendChat($('chatIn').value); $('chatLog').scrollTop = 1e6; };
  function sendChat(t) { if (!say2(t)) return; $('chatIn').value = ''; $('chatWarn').hidden = true; if (!phone.matches) $('chatIn').focus(); }
  $('chatIn').addEventListener('input', () => { $('chatWarn').hidden = true; });
  $('chatIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') showChat(false); });

  let myWave = -1e9; function wave() { if (!Multi.room || performance.now() - myWave < 1500) return; myWave = performance.now(); Multi.wave(); toast('Ge zwaait'); }
  // A group in the address bar: #groep-code is private, #lijst-code is on the public list.
  const hashOf = room => Multi.isPrivate(room) ? '#groep-' + room : room.startsWith('open:') ? '#lijst-' + room.slice(5) : '', setHash = room => history.replaceState(null, '', location.pathname + location.search + hashOf(room || ''));
  async function connect(room, title) { toast('Efkes verbinding maoke'); try { await Multi.join(room, myState, events, title); if (Multi.isOpen) tally('play-open', 'Playing in the open village'); else tally('play-group', 'Playing in a group'); toast(Multi.isOpen ? 'Ge zit in ’t open durp' : 'Ge zit in ’t groepke'); } catch (e) { toast(e.message === 'secure' ? 'Same speule kan allinnig via https' : 'Same speule lukt hier nie. Ge kunt wel allinnig speule'); } countUp(); }
  function shareLink(c) {
    const pr = Multi.isPrivate(Multi.room); el('p', pr ? 'Stuur dees link nor oew vriende. Allinnig wie de link hi, ziet ow.' : 'Dit groepke stí in de lijst, dus iederein kan meedoen. Ge kunt ok de link sture.', c);
    const i = el('input', '', c); i.type = 'text'; i.readOnly = true; i.value = location.href.split('#')[0] + hashOf(Multi.room); i.setAttribute('aria-label', 'Link van ’t groepke'); i.onfocus = () => i.select();
    if (/^(localhost|127\.)/.test(location.hostname)) el('p', 'Let op: dees link werkt allinnig op dizzen computer. Zet ’t spul irst online.', c);
    const r = el('div', '', c, 'row'), text = Lang.tr('Kom same mi mijn dur Sambèk lôpe en ’t Duvelsklökske zuke!'), wa = el('a', 'Stuur via WhatsApp', r, 'btn wa'); wa.href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + i.value); wa.target = '_blank'; wa.rel = 'noopener';
    const b = el('button', 'Link kopiëre', r); b.onclick = async () => { try { await navigator.clipboard.writeText(i.value); b.textContent = 'Gekopieerd'; } catch { i.select(); } };
    if (navigator.share) el('button', 'Aanders dele', r).onclick = () => navigator.share({ title: document.title, text, url: i.value }).catch(() => { });
  }
  function together() {
    if (busy) return; return open((c, end) => {
      el('h2', 'Same speule', c);
      if (Multi.room) {
        const names = [...Multi.players.values()].map(p => p.name); el('p', names.length ? `Now in Sambèk: ${names.join(', ')} en gij.` : 'D’r is nog niemand aanders.', c); if (!Multi.isOpen) shareLink(c);
        const r = el('div', '', c, 'row'); el('button', 'Wijer speule', r).onclick = () => end(); el('button', 'Stoppe mi same speule', r).onclick = () => { Multi.leave(); setHash(''); countUp(); end(); }; return;
      }
      const done = () => { Multi.unwatch(paint); end(); }, invited = groupInUrl();
      el('p', 'Ge ziet mekaor dur Sambèk lôpe. Ge hoeft oew eige nörges aon te melde.', c); const l = el('label', 'Hoe hiet ge?', c), n = el('input', '', l); n.type = 'text'; n.maxLength = 16; n.id = 'mpName'; n.autocomplete = 'off'; n.value = pref.name; n.placeholder = 'Bijnaam'; const warn = el('p', '', c, 'warn');
      let share = null; const go = async (room, title) => { const name = Multi.cleanName(n.value); if (!name) { warn.textContent = 'Vul irst ’ne naam in.'; n.focus(); return; } pref = { name, share: share ? share.checked : pref.share }; savePref(); done(); setHash(room); buildMe(); await connect(room, title === true ? name : title); if (/^rim$/i.test(name)) rim('naam', 'Welkom, Rim! D’aandere zien ow in ’t goud.'); if (Multi.room && (title === true || (Multi.isPrivate(room) && room !== invited))) together(); };
      if (invited) { const r = el('div', '', c, 'row'); el('button', 'Nor ’t groepke van de link', r).onclick = () => go(invited); }
      el('h3', 'Wie is d’r al aon ’t speule?', c); const box = el('ul', '', c, 'groups'); let shown = '';
      const row = (title, count, act) => { const li = el('li', '', box); el('span', title, li); el('span', count === 1 ? '1 speuler' : count + ' speulers', li, 'n'); el('button', 'Doe mi', li).onclick = act; };
      const paint = s => { const sig = JSON.stringify(s); if (sig === shown) return; shown = sig; box.replaceChildren(); if (s.failed) { el('li', 'De lijst is hier nie te krijge.', box); return; } row('’t Open durp', s.open, () => go('')); for (const g of s.groups) row(g.title ? 'Groepke van ' + g.title : 'Groepke', g.count, () => go(g.room, g.title)); if (!s.ready) el('li', 'Efkes kieke wie d’r is', box); else if (!s.groups.length) el('li', 'D’r stí nog gin groepke in de lijst.', box); };
      el('h3', 'Zelf ’n groepke maoke', c); const tick = (id, text, on) => { const q = el('label', '', c), b = el('input', '', q); b.type = 'checkbox'; b.id = id; b.checked = on; el('span', text, q); return b; };
      const listed = tick('mpList', 'Zet ’t in de lijst, dan kan iederein meedoen', false); if (face) share = tick('mpShare', 'Mijn foto laote zien (allinnig in ’n groepke dè nie in de lijst stí)', pref.share);
      const r = el('div', '', c, 'row'); el('button', 'Nij groepke maoke', r).onclick = () => listed.checked ? go('open:' + Multi.newCode(), true) : go(Multi.newCode()); el('button', 'Truug', r).onclick = done;
      el('p', 'In ’n eige groepke kunde vrij mi mekaor proate. In ’t open durp en in de groepkes op de lijst zien d’r allinnig vaste zinnekes, en kan iederein oew bijnaam en oew plek in ’t spul zien. Die zinnekes ston ok op ’t dashboard, zonder oewe naam. Gebruik dus nie oew echte naam. Oew echte plek wordt nooit gedild.', c, 'small'); Multi.watch(paint);
    });
  }
  function moveOthers(dt, now) {
    for (const p of Multi.players.values()) { if (!p.g) continue; if (p.shown !== p.name) dress(p); const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz), k = d > 60 ? 1 : 1 - Math.exp(-dt * 5); p.x += dx * k; p.z += dz * k; p.h += Math.atan2(Math.sin(p.th - p.h), Math.cos(p.th - p.h)) * (1 - Math.exp(-dt * 8)); const walking = d > .25 && d < 60; p.step = (p.step || 0) + dt * (walking ? 11 : 0); const w = walking ? Math.sin(p.step) : 0, f = p.g.fig;
      p.g.position.set(p.x, 0, p.z); p.g.rotation.y = p.h; p.g.bike.visible = p.ride; f.position.set(0, p.ride ? .16 : 0, p.ride ? -.18 : 0); f.legs.forEach((l, i) => l.rotation.x = p.ride ? -.65 + (i ? w : -w) * .4 : (i ? w : -w) * .6); f.arms.forEach((a, i) => { a.rotation.x = p.ride ? -1 : (i ? -w : w) * .5; }); const wv = p.wave && now - p.wave < 1800; f.arms[1].rotation.z = wv ? 2.7 + Math.sin(now / 90) * .35 : .15; p.steed = swap(p.steed, p.mount); const lift = p.steed ? p.steed.seat : 0; if (p.steed) { const up = p.steed.pose(p.step * .8, walking ? Math.max(2, d * 5) : 0, now); p.steed.g.position.set(p.x, up, p.z); p.steed.g.rotation.y = p.h; p.g.position.y = up; sit(f, p.steed); } else f.legs.forEach(l => l.rotation.z = 0); if (wv) f.arms[1].rotation.x = 0;
      const far = Math.hypot(p.x - pos.x, p.z - pos.z), cam = World.camera.position; p.g.visible = Math.hypot(p.x - cam.x, p.z - cam.z) > 1.1; p.tag.visible = far < 160; const z = Math.max(1, far / 14); p.tag.scale.set(p.tag.material.map.image.width / 64 * .34 * z, .34 * z, 1); p.tag.position.y = 2.45 + lift + .17 * z;
      if (p.say) { if (now - p.sayT > 7000 || far > 160) { World.remove(p.say); p.say = null; } else { const im = p.say.material.map.image; p.say.scale.set(im.width / 64 * .34 * z, .34 * z, 1); p.say.position.set(p.x, 2.45 + lift + .6 * z, p.z); } } }
  }

  // ---------- secrets ----------
  // Shh. Four things here have to do with Rim. They are not in the help on purpose.
  function rim(id, text) { const nieuw = !S.rim.includes(id); if (nieuw) { S.rim.push(id); buzz([30, 40, 30, 40, 90]); [523, 659, 784].forEach((f, i) => setTimeout(() => ring(f, .15, 1), i * 130)); save(); } const n = S.rim.length; toast(nieuw ? `${text} Geheim ${n} van 4${n === 4 ? ': ge kent Rim now hillemaol!' : ''} (+1 pilske)` : text); paintLat(); }
  let goldT; function gold() { World.goldSnow(true); clearTimeout(goldT); goldT = setTimeout(() => World.goldSnow(false), 20000); rim('sneeuw', 'Rim löt ’t goud sneeuwe!'); }
  let typed = '', taps = [], carved = false;
  function secretKey(k) { typed = (typed + k.toLowerCase()).slice(-3); if (typed === 'rim') { typed = ''; gold(); } }
  $('clock').onclick = () => { const t = performance.now(); taps = [...taps, t].filter(x => t - x < 1500); if (taps.length === 1) toast(S.stage === 'intro' ? 'Den tijd lupt pas as de koster ow de taak hi gegeve' : 'Zoveul speultijd hedde nog. ’t Is nie den echte tijd. In De Stip stí ie stil'); if (taps.length >= 3) { taps = []; gold(); } };
  function lookForRim() {
    const dx = pos.x - 269.5, dz = pos.z - 376, on = Math.hypot(dx, dz) < 4.5 && Math.cos(Math.atan2(dx, dz) - World.secrets.carving) > .8 && !lap; if (on && !carved) rim('boom', 'In de bast stí gekrast: RIM.'); carved = on;
    const s = World.secrets.snowman; return Math.hypot(pos.x - s.x, pos.z - s.z) < 4;
  }
  const JOKES = Z ? ['“Blub. Ik ben Rim. ’t Is mijn hier veuls te werm.”', '“Kom mi Kerst mar wir truug, dan ben ik d’r wir hillemaol.”', '“Hedde gij toevallig ’n vriezer bij ow?”'] : ['“Psst. Ik ben Rim. Nie wijer vertelle, dè ik proate kan.”', '“Wir gij? Rim hi ’t hier goed naor z’n zin, zolang ’t mar nie dooit.”', '“Witte wa Rim gèr it? Ijs.”'];
  async function snowman() { const n = S.rim.includes('sneeuwpop') ? 1 + Math.floor(Math.random() * 2) : 0; await say(Z ? 'Wa d’r van Rim over is' : 'De sneeuwpop', [JOKES[n]], ['Houdoe, Rim']); rim('sneeuwpop', n ? 'Rim knipoogt.' : 'Ge het Rim gevonde.'); }

  // ---------- a break in De Stip ----------
  // S.pub keeps the place, direction, bike and view the player came from, also after a reload. The clock and the devil wait.
  World.room = Pub.hit;
  function showPub() { const on = !!S.pub; document.body.classList.toggle('pub', on); $('pubBox').hidden = !on; menu(false); if (!on) return; Pub.build(); $('pubBack').textContent = S.pub.street ? 'Truug nor ' + S.pub.street : 'Truug nor wor ik waar'; pubWho(); }
  function pubWho() { const l = [...Multi.players.values()].filter(p => Pub.inside(p.tx)).map(p => p.name), t = (l.length ? `Ok hier: ${l.join(', ')}. ` : '') + 'De klok stí stil. Blief mar zo lang as ge wilt.'; if (whoWas !== t) $('pubWho').textContent = whoWas = t; const rows = [...Multi.players.values()].map(p => ({ name: p.name, beers: p.beers || 0 })); if (Multi.room) rows.push({ name: pref.name, beers: earned() }); Pub.standings(rows.sort((a, b) => b.beers - a.beers)); }
  let whoWas = '';
  function toPub() {
    if (S.pub || busy || !playing) return; if (!$('big').hidden) bigMap(false);
    const from = { x: pos.x, z: pos.z, yaw: google ? -GoogleMode.heading() * Math.PI / 180 : yaw, pitch, riding: S.riding, mount: S.mount, google, street: World.streetName(pos.x, pos.z) }; if (google) setMode(false);
    S.pub = from; S.riding = false; S.mount = 0; pos = Pub.spot(); yaw = -.12; pitch = 0; heading = yaw + Math.PI; walkTo = null; near = null; keys.clear(); dropStick(); showPub(); save(); tally('de-stip', 'De Stip visited'); toast('Welkom in De Stip!');
  }
  async function leavePub() {
    const b = S.pub; if (!b || busy || $('pubBack').disabled) return; $('pubBack').disabled = true; await Promise.race([World.at(b.x, b.z), new Promise(ok => setTimeout(ok, 6000))]); $('pubBack').disabled = false;
    S.pub = null; pos = { x: b.x, z: b.z }; yaw = b.yaw; pitch = b.pitch || 0; heading = yaw + Math.PI; S.riding = !!b.riding; S.mount = b.mount || 0; walkTo = null; near = null; keys.clear(); dropStick(); World.around(pos.x, pos.z); showPub(); refresh(); save(); toast(b.street ? `Wir truug: ${b.street}` : 'Ge zit wir truug');
    if (b.google) setMode(true); else if (S.stage === 'chase' && !devil) startChase();
  }
  async function order() { const n = await say('Aon den toog', '“Wa zal ’t zien?”', ['’n Pilske', '’n Worstebrôdje', '’n Ranja', '’n Bekske koffie', 'Niks, ik kiek mar efkes']); if (n < 3) return table(n); if (n < 4) ring(560, .14, .7); toast(n < 4 ? 'Hier zie, mi ’n kuukske d’rbij. Van ’t huus' : 'Kieke kost niks'); }
  // Ine tafel: whatever you order appears on it, and costs one pilske. A round costs one for every other player in the pub.
  const SERVED = [['Proost!', 'Nog ene, um ’t af te lere', 'Op Sambèk!', 'Kalm aon, hè', 'Den duvel is d’r niks bij'], ['’n Werm worstebrôdje, pas uit den ove', 'Smakelijk ete!', 'Mi ’n bietje mosterd?', 'Beter as bij oew moeder, mar nie vertelle', 'Bewaor d’r ene vur de kameel'], ['’n Ranja, goed vur oew', 'Mi ’n rietje', 'Den duvel lust ’t ok']], had = [0, 0, 0];
  const inPub = () => [...Multi.players.values()].filter(p => Pub.inside(p.tx)), pay = n => { if (left() < n) { toast(left() ? `Da kost ${glasses(n)}, zoveul hedde nie` : 'Oew pilskes zien op. Zuuk irst ’n verhaol in ’t durp'); return false; } S.spent += n; save(); paintLat(); return true; };
  let roundT = -1e9; function treatAll() { if (!S.pub || busy || performance.now() - roundT < 3000) return; const l = inPub(), n = Math.max(1, l.length); if (!pay(n)) return; roundT = performance.now(); if (l.length) Multi.treat(); for (let i = 0; i <= Math.min(4, l.length); i++) setTimeout(() => Pub.serve(0), i * 180); if (sound) { audio(); ring(740, .14, .7); ring(990, .1, .7); } buzz([20, 40, 20]); toast(l.length ? `’n Rundje vur ${l.map(p => p.name).join(', ')}!` : '’n Rundje vur de stamgaste. Proost!'); }
  function table(k) { if (!S.pub || !pay(1)) return; Pub.serve(k); const n = had[k]++; if (sound) { audio(); ring([740, 520, 620][k], .14, .7); } buzz(20); toast(SERVED[k][n % SERVED[k].length]); }
  $('oBeer').onclick = e => { e.target.blur(); table(0); }; $('oRoll').onclick = e => { e.target.blur(); table(1); }; $('oJuice').onclick = e => { e.target.blur(); table(2); }; $('oRound').onclick = e => { e.target.blur(); treatAll(); };
  function photos() {
    const ll = { lat: 51.63329882, lng: 5.96753882 };
    return open((c, end) => { el('h2', 'Café De Stip', c); el('p', 'Bert Stiphout bouwde ’t café aon de Grotestraat en ging d’r zelf ok wône. Now is ’t dicht, mar hier brandt ’t licht nog.', c);
      { const q = el('p', '', c); el('b', 'Oew foto aon de wand?', q); q.append(' '); el('span', 'Stuur ’n berichtje nor', q); q.append(' '); el('a', 'dvanmil@gmail.com', q).href = 'mailto:dvanmil@gmail.com?subject=' + encodeURIComponent(Lang.tr('Foto vur De Stip')); }
      const p = el('p', '', c), link = (t, u) => { const a = el('a', t, p); a.href = u; a.target = '_blank'; a.rel = 'noopener'; }; link('Aauwe foto’s bij Sambeeks Heem', 'https://www.sambeeksheem.nl/'); p.append(' · '); link('Nor Google Street View', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll.lat},${ll.lng}`); el('button', 'Wijer', el('div', '', c, 'row')).onclick = () => end(); });
  }
  // ---------- the horse of De Metworst ----------
  const nearHorse = () => Math.hypot(Horse.x - pos.x, Horse.z - pos.z); let clopT = 0;
  function clop() { const d = nearHorse(); if (d < 35 && !(S.mount && moving)) hoof(Horse.speed, .12 * (1 - d / 36)); }
  function hoof(v, loud) { const t = performance.now(); if (!v || !sound || !ac || busy || t - clopT < (v > 13 ? 120 : v > 3 ? 170 : 380)) return; clopT = t; const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime; o.frequency.setValueAtTime(420, n); o.frequency.exponentialRampToValueAtTime(140, n + .05); g.gain.setValueAtTime(loud, n); g.gain.exponentialRampToValueAtTime(.0001, n + .07); o.connect(g).connect(ac.destination); o.start(n); o.stop(n + .08); }
  const NEIGH = ['Hihihi! Now gaode zelf ok rapper', 'Ie zuukt al ’t hil jaor nor die metworst', 'Op nor ’t Vortums Veld!', '’t Pèrd is vrijgezel, dus ’t mag meedoen']; let petted = 0;
  ACT.horse = async () => { if (!S.mount && await say('’t Pèrd van de Metworst', ['De koning hi nog meer pèrd staon. Ge meugt d’r zelf ok op.'], ['’t Pèrd aoie', 'Zelf te pèrd'])) return stable(); Horse.pet(); boost = 8; buzz([20, 60, 20, 60]); [880, 990, 780, 660].forEach((f, i) => setTimeout(() => ring(f, .07, .25), i * 90)); const nieuw = !S.horse; S.horse = true; toast(NEIGH[petted++ % NEIGH.length] + (nieuw ? ' (+1 pilske)' : '')); if (nieuw) { paintLat(); save(); } };
  Object.assign(ACT, { pubIn: toPub, pubBar: order, pubPhotos: photos, pubCamel: () => { ring(140, .2, .5); toast(['De kameel kauwt gewoon dur', 'Hij wil ok ’n pilske', '“Brrrôôôh”, zí de kameel'][Math.floor(Math.random() * 3)]); } });

  // ---------- quest panel ----------
  const targets = () => S.stage === 'intro' || S.stage === 'bless' ? ['tower'] : S.stage === 'gather' ? TASKS.filter(t => !S.done.includes(t)) : S.stage === 'chase' ? ['devil'] : [];
  function site(id) { if (id !== 'devil') return SITES[id]; if (google) { const h = HIDES[S.hide || 0], p = World.toXZ(...h); return { x: p[0], z: p[1], r: 20, ll: h, name: 'Den duvel', verb: 'Den duvel pakke' }; } return devil ? { x: devil.x, z: devil.z, r: 4.5, name: 'Den duvel', verb: 'Den duvel pakke' } : null; }
  const pinsById = {};
  function refresh() {
    const T = { intro: ['’t Klökske is weg', 'Bij de Sint-Janstoren stí iemand op ow te wachte. Volg de witte piele.'], gather: ['Vur twelf uur', 'Kies mar wor de piele hin motte.'], chase: ['Pak den duvel', google ? 'Hij is iedere keer wir weg. Volg de speld op de kaort.' : S.bike ? 'Hij is rap, mar hij wordt muug. Mi de fiets zedde rapper.' : 'Hij is rap, mar hij wordt muug.'], bless: ['Breng ’t klökske thuis', 'Gí ’t aon de koster bij den toren.'], end: [Z ? '’n Schôn Sint-Jan' : 'Zalig Kerstmis', `’t Klökske is thuis. Lôp nog ’n bietje rond, of zuuk de leste verhaole.`] }[S.stage];
    $('qTitle').textContent = T[0]; $('quest').dataset.now = S.stage === 'gather' && S.track && !S.done.includes(S.track) ? SITES[S.track].task : T[1]; $('qText').textContent = T[1]; $('qList').replaceChildren();
    if (S.stage === 'gather') { if (!S.track || S.done.includes(S.track)) S.track = targets().slice().sort((a, b) => dist(a) - dist(b))[0]; for (const id of TASKS) { const d = S.done.includes(id), li = el('li', '', $('qList'), d ? 'done' : ''), b = el('button', '', li); b.dataset.id = id; b.setAttribute('aria-pressed', S.track === id); el('span', SITES[id].task, b); el('span', '', b, 'dist'); b.disabled = d; b.onclick = () => { S.track = id; routeT = 0; b.blur(); $('quest').classList.remove('open'); refresh(); if (google) GoogleMode.start({ lat: SITES[id].ll[0], lng: SITES[id].ll[1] }, GoogleMode.heading(), moved).catch(() => { }); }; } } else S.track = targets()[0] || null;
    const show = targets(); for (const id of Object.keys(SITES)) { if (!pinsById[id]) { pinsById[id] = World.marker(SITES[id].x, SITES[id].z); if (id === 'linde') pinsById[id].userData.y = 5.5; if (id === 'statue') pinsById[id].userData.y = 5; } pinsById[id].visible = show.includes(id); }
    paintLat(); $('bHorse').hidden = google; $('bHorse').textContent = S.mount ? 'Van ’t pèrd af' : 'Te pèrd'; $('bBike').hidden = !S.bike || google; $('bBike').textContent = S.riding ? 'Van de fiets af' : 'Op de fiets';
    if (google) { const l = show.map(id => ({ id, s: site(id) })).filter(o => o.s); GoogleMode.setPins(l.map(o => ({ ll: { lat: o.s.ll[0], lng: o.s.ll[1] }, title: o.s.name }))); for (const { id, s } of l) { const k = s.ll.join(); if (!(k in reach)) { reach[k] = 40; GoogleMode.reach({ lat: s.ll[0], lng: s.ll[1] }).then(d => { reach[k] = Math.max(40, d + 25); }); } } }
    routeT = 0;
  }
  const dist = id => { const s = site(id); return s ? Math.hypot(s.x - pos.x, s.z - pos.z) : 1e9; };

  // ---------- the village stories ----------
  // A big glass of beer stands at every place with a story. Once the story has been read, the glass is empty.
  const spots = []; let story = -1;
  function placeStories() { const T = THREE, mat = (c, e, o = {}) => new T.MeshLambertMaterial({ color: c, emissive: e, ...o }), beer = mat(0xe8a020, 0x6b4204), foam = mat(0xfff8e6, 0x55503f), glass = mat(0xdfeaf5, 0x223040, { transparent: true, opacity: .35 }); for (const s of STORIES) { const g = new T.Group(), full = new T.Group(), add = (p, a, b, h, m, y) => { const o = new T.Mesh(new T.CylinderGeometry(a, b, h, 16), m); o.position.y = y; p.add(o); }; add(full, .25, .19, .72, beer, 0); add(full, .275, .265, .16, foam, .43); add(g, .29, .22, .95, glass, .06); g.add(full); g.full = full; g.position.set(s.x, 1.1, s.z); World.scene.add(g); spots.push(g); } }
  const storyVerb = i => S.stories.includes(i) ? 'Nog ’s leze' : '’t Verhaol leze';
  ACT.story = async () => { const i = story, s = STORIES[i], nieuw = !S.stories.includes(i), [title, text] = s[Lang.nl ? 'nl' : 'br']; if (nieuw) { S.stories.push(i); ring(990, .15, .8); buzz(40); save(); } await say(title, text, [nieuw ? 'Lekker, ’n pilske' : 'Wijer']); if (nieuw) { toast(S.stories.length === STORIES.length ? 'Ge kent alle 15 de verhaole! (+1 pilske)' : `Verhaol ${S.stories.length} van de 15 (+1 pilske)`); paintLat(); } };

  // ---------- pilskes op de lat ----------
  // What you have earned follows from what you have done, so it cannot be counted twice. Only what you spend is kept apart.
  const RANKS = [[0, 'Vremde'], [4, 'Buurman'], [10, 'Sambèkse'], [18, 'Stamgast'], [28, 'Koster van Sambèk']];
  const earned = () => S.stories.length + 2 * S.done.length + (S.stage === 'bless' || S.stage === 'end' ? 3 : 0) + S.rim.length + (S.horse ? 1 : 0), left = () => Math.max(0, earned() - S.spent), rankAt = n => RANKS.filter(r => n >= r[0]).length - 1, rankOf = n => RANKS[rankAt(n)][1], glasses = n => n === 1 ? '1 pilske' : `${n} pilskes`;
  let rankWas = null; function paintLat() { const n = left(), r = rankAt(earned()); $('latN').textContent = n; $('lat').title = glasses(n); $('pubLat').textContent = n ? `Ge het nog ${glasses(n)} te goed` : 'Oew pilskes zien op'; if (playing && rankWas !== null && r > rankWas) setTimeout(() => { toast(`Now zedde ${RANKS[r][1]}!`); ring(660, .15, 1); ring(880, .15, 1); }, 3300); rankWas = r; }
  function latCard() { if (busy) return; const n = earned(), next = RANKS[rankAt(n) + 1]; say('Op de lat', [`Oewe rang: ${rankOf(n)}`, next ? `Nog ${glasses(next[0] - n)} verdiene, dan zedde ${next[1]}.` : 'Hoger kunde nie komme.', `Ge het ’r ${n} verdiend en nog ${left()} te goed. Uitgeve kan in De Stip.`, '’n Verhaol leze: 1 pilske. ’n Taak: 2. Den duvel pakke: 3. En hier en daor ligt nog wa verstopt.', `Verhaole: ${S.stories.length} van de 15. Zuuk de grote glaze bier op straot, ze staon ok op de kaort.`]); }
  $('lat').onclick = e => { e.target.blur(); latCard(); };

  // ---------- who is where ----------
  // The places are places in the game. Where people really are is never asked for here, and never sent.
  const placeName = (x, z) => Pub.inside(x) ? 'De Stip' : World.streetName(x, z) || (Object.values(SITES).find(s => Math.hypot(s.x - x, s.z - z) < 45) || { name: 'Ergens in ’t veld' }).name;
  function whoIsWhere() {
    if (busy) return; return open((c, end) => {
      el('h2', 'Wie is wor?', c); const total = el('p', 'Efkes kieke wie d’r is', c), box = el('ul', '', c, 'groups'); let last = null, shown = '';
      const row = (name, place, n) => { const li = el('li', '', box); el('span', name, li); el('span', place, li, 'where'); if (n !== undefined) el('span', glasses(n), li, 'n'); };
      const places = at => { const m = new Map(); for (const [x, z] of at) { const p = Lang.tr(placeName(x, z)); m.set(p, (m.get(p) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, n]) => n > 1 ? `${p} (${n})` : p).join(', '); };
      const paint = s => { if (s) last = s; s = last; const mine = Multi.room ? [...Multi.players.values()].map(p => [p.name, placeName(p.tx, p.tz), p.beers || 0]) : [], me = placeName(pos.x, pos.z), sig = JSON.stringify([s, mine, me]); if (sig === shown) return; shown = sig; box.replaceChildren();
        const n = Math.max(s.total, Multi.room ? mine.length + 1 : 0); total.textContent = s.failed && !Multi.room ? 'De lijst is hier nie te krijge.' : !s.ready && !Multi.room ? 'Efkes kieke wie d’r is' : n === 1 ? 'Now is d’r 1 speuler in Sambèk.' : `Now zien d’r ${n} speulers in Sambèk.`;
        row('Gij', me, earned()); for (const p of mine) row(...p); if (!Multi.isOpen && s.open) row(`’t Open durp: ${s.open}`, places(s.openAt)); for (const g of s.groups) if (g.room !== Multi.room) row(`${g.title || 'Groepke'}: ${g.count}`, places(g.at)); const h = s.hidden - (Multi.isPrivate(Multi.room) ? mine.length + 1 : 0); if (h > 0) row(`In eige groepkes: ${h}`, 'Wor, da zegge we nie'); const o = s.solo - (Multi.room ? 0 : 1); if (o > 0) row(`Allinnig op pad: ${o}`, 'Wor, da zegge we nie'); };
      const t = setInterval(() => paint(), 1000), done = () => { clearInterval(t); Multi.unwatch(paint); end(); }; const r = el('div', '', c, 'row'); if (!Multi.room) el('button', 'Same speule', r).onclick = () => { done(); together(); }; el('button', 'Wijer', r).onclick = done;
      el('p', '’t Gí hier um de plek in ’t spul, nie um de echte plek.', c, 'small'); Multi.watch(paint);
    });
  }
  $('bWho').onclick = whoIsWhere; $('bOnline').onclick = e => { e.currentTarget.blur(); whoIsWhere(); };
  const online = s => { const n = Math.max(1, s.total, Multi.room ? Multi.players.size + 1 : 0); $('bOnline').hidden = !s.ready || !!s.failed; $('bOnline').lastChild.textContent = `${n} online`; };

  // ---------- going home ----------
  // The real location is asked for once, after a tap, and only kept in this browser. In the village it is moved to the nearest
  // crossing, so that other players see somebody in a street and not at a front door.
  const HOME = 'sambeek-home'; let home = null; try { const h = JSON.parse(localStorage.getItem(HOME)); if (h && Number.isFinite(h.lat) && Number.isFinite(h.lng)) home = h; } catch { }
  const inVillage = (x, z) => { const b = World.map.box; return x > b[0] + 10 && x < b[2] - 10 && z > b[1] + 10 && z < b[3] - 10; }, crossing = (x, z) => { const n = World.nodes[World.nearestNode(x, z)]; return { x: n.x, z: n.z }; };
  function locate() { return new Promise((ok, no) => { if (!navigator.geolocation) return no(0); navigator.geolocation.getCurrentPosition(p => ok(p.coords), e => no(e.code), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }); }); }
  async function askHome() {
    if (await say('Nor huus', ['Wor wônde gij? Doe dit as ge thuis zit: de plek wor ge now echt zit, wordt oew huus in ’t spul.', 'Oew browser vraogt zo of ’t mag. De plek blieft op dit apparaot en gí nie nor de aandere speulers. Wônde in Sambèk, dan komde uit op de hoek van oew straot.'], ['Mijn plek gebruike', 'Liever nie'])) return false;
    toast('Efkes zuke wor ge zit'); try { const c = await locate(); let ll = { lat: c.latitude, lng: c.longitude }; const [x, z] = World.toXZ(ll.lat, ll.lng); if (inVillage(x, z)) { const n = crossing(x, z); ll = World.toLL(n.x, n.z); } home = { lat: +ll.lat.toFixed(5), lng: +ll.lng.toFixed(5) }; try { localStorage.setItem(HOME, JSON.stringify(home)); } catch { } return true; }
    catch (e) { toast(e === 1 ? 'Oew browser mag oew plek nie wete. Zet ’t aon bij de instellinge' : 'Oew plek is nie te vinde. Probeer ’t straks nog ’s'); return false; }
  }
  function forgetHome() { home = null; try { localStorage.removeItem(HOME); } catch { } }
  async function goHome() {
    if (busy || !playing) return; if (!$('big').hidden) bigMap(false); if (!home && !await askHome()) return; if (busy) return;
    const [x, z] = World.toXZ(home.lat, home.lng), again = async () => { forgetHome(); if (await askHome()) goHome(); };
    if (!inVillage(x, z)) {
      const km = Math.max(1, Math.round(Math.hypot(x, z) / 1000)), way = ['’t noorde', '’t noordooste', '’t ooste', '’t zuidooste', '’t zuide', '’t zuidweste', '’t weste', '’t noordweste'][Math.round(Math.atan2(x, -z) / (Math.PI / 4) + 8) % 8];
      return open((c, end) => { el('h2', 'Nor huus', c); el('p', `Ge wônt ${km} km hier vandaon, nor ${way}. Da’s te wijd um te lôpe in dit spul.`, c); const r = el('div', '', c, 'row'), a = el('a', 'Route nor huus in Google Maps', r, 'btn'); a.href = `https://www.google.com/maps/dir/?api=1&destination=${home.lat},${home.lng}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; el('button', 'Aander huus', r).onclick = () => { end(); again(); }; el('button', 'Vergeet mijn huus', r).onclick = () => { forgetHome(); end(); toast('Vergete'); }; el('button', 'Truug', r).onclick = () => end(); });
    }
    if (!S.pub && Math.hypot(pos.x - x, pos.z - z) < 25) { const n = await say('Nor huus', 'Ge zit al thuis.', ['Mooi zo', 'Aander huus', 'Vergeet mijn huus']); if (n === 1) again(); else if (n === 2) { forgetHome(); toast('Vergete'); } return; }
    if (await jump(crossing(x, z), 'Op huus aon')) { const st = World.streetName(pos.x, pos.z); toast(st ? `Welkom thuis: ${st}` : 'Welkom thuis'); }
  }
  // Moves the player to a place, also out of De Stip or in Street View. Resolves with true once there.
  async function jump(h, msg) {
    const g = google || (S.pub && S.pub.google); toast(msg); await Promise.race([World.at(h.x, h.z), new Promise(ok => setTimeout(ok, 6000))]); if (busy) return false;
    if (google) setMode(false); if (S.pub) { S.mount = S.pub.mount || 0; S.riding = !!S.pub.riding; S.pub = null; showPub(); } pos = { x: h.x, z: h.z }; if (h.to) { yaw = Math.atan2(h.x - h.to[0], h.z - h.to[1]); heading = yaw + Math.PI; } lap = null; walkTo = null; near = null; pitch = 0; keys.clear(); dropStick(); World.around(pos.x, pos.z); refresh(); save(); if (g) setMode(true); else if (S.stage === 'chase' && !devil) startChase(); return true;
  }
  // Shortcuts. Each place: where you arrive, and the point you then look at. Sam-Sam was a wooden youth club "near sports park Den Urling"
  // from 1971 (Sambeeks Heem, Duvelsklökske 34); its exact plot is not known here.
  const PLACES = [
    { name: 'De Stip', x: 203, z: 252, to: [197.2, 257.1] },
    { name: 'Pastoor de Vochtplein', x: 83, z: 17, to: [79.5, 3] },
    { name: 'De Bolster', x: 115, z: 114, to: [140, 107] },
    { name: '’t Speultuintje', x: 366, z: 206, to: [387, 203] },
    { name: 'Voetbalveld', x: 197, z: -354, to: [136, -386] },
    { name: 'D’n aauwe Sam-Sam', x: 147.4, z: -307.4, to: [159, -297] },
    { name: 'De Stuw', x: 1352, z: -581, to: [1424, -604] }
  ];
  async function shortcuts() {
    if (busy || !playing) return; if (!$('big').hidden) bigMap(false); const p = await open((c, end) => { el('h2', 'Rap noar', c); el('p', 'Wor wilde hin? Dan zedde d’r direct.', c); const box = el('div', '', c, 'places'), h = el('button', '', box, 'home'); h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3z" fill="currentColor"/></svg>'; el('span', home ? 'Nor huus' : 'Mijn plek dele, dan kunde ok nor huus', h); h.onclick = () => end('home'); for (const q of PLACES) el('button', q.name, box).onclick = () => end(q); el('button', 'Truug', el('div', '', c, 'row')).onclick = () => end(); });
    if (p === 'home') return goHome(); if (p && await jump(p, 'Efkes wochte')) toast(p.name);
  }
  // Asked once, right after the first start. Whoever says no can still share the place later, under "Rap noar".
  async function firstAsk() {
    const ASKED = 'sambeek-home-asked'; if (home || busy || S.pub || !navigator.geolocation || !isSecureContext) return;
    try { if (localStorage.getItem(ASKED)) return; localStorage.setItem(ASKED, '1'); } catch { return; }
    if (await askHome()) toast('Oew huus stí d’rin. Ge vindt ’t bij “Rap noar”');
  }
  $('bJump').onclick = e => { e.currentTarget.blur(); shortcuts(); };
  $('pubHome').onclick = e => { e.target.blur(); goHome(); };

  // ---------- movement ----------
  function step(dx, dz) { const n = Math.ceil(Math.hypot(dx, dz) / .4) || 1; let hit = ''; for (let i = 0; i < n; i++) { const x = pos.x + dx / n, z = pos.z + dz / n, stuck = World.blocked(pos.x, pos.z), h = stuck ? '' : World.blocked(x, z); if (!h) { pos.x = x; pos.z = z; continue; } hit = h; if (!World.blocked(x, pos.z)) pos.x = x; else if (!World.blocked(pos.x, z)) pos.z = z; else break; } return hit; }
  let waterMsg = 0, stepT = 0;
  function walk(dt) {
    if (S.pub) boost = 0; let f = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')), s = keys.has('KeyD') - keys.has('KeyA'); if (stick) { f = -stick.y; s = stick.x; } const turn = keys.has('ArrowLeft') - keys.has('ArrowRight'); yaw += turn * dt * 1.9;
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || (stick && Math.hypot(stick.x, stick.y) > .8); boost = Math.max(0, boost - dt); const hp = S.mount && !S.pub ? horsePace(run || (walkTo && Math.hypot(walkTo[0] - pos.x, walkTo[1] - pos.z) > 25), dt) : 0; let v = (S.mount ? hp : S.riding ? (run ? 17 : 12) : run ? 9.5 : 5) * (boost ? 1.35 : 1) * (S.pub ? .5 : 1), dx = 0, dz = 0;
    if (f || s) { walkTo = null; const l = Math.hypot(f, s); dx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) / l; dz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) / l; }
    else if (walkTo) { const a = walkTo[0] - pos.x, b = walkTo[1] - pos.z, d = Math.hypot(a, b); if (d < .5) walkTo = null; else { dx = a / d; dz = b / d; v = Math.min(S.mount ? hp : S.riding ? 17 : 10, 3 + d * 2, d / dt); } }
    moving = !!(dx || dz) && v > 0; pace = v; if (!moving) return; lastMove = [dx, dz]; const ox = pos.x, oz = pos.z, h = step(dx * v * dt, dz * v * dt); if (Math.hypot(pos.x - ox, pos.z - oz) < v * dt * .2) walkTo = null;
    if (h === 'water' && performance.now() - waterMsg > 5000) { waterMsg = performance.now(); toast((Z ? 'Gin zwemboks bij oew.' : 'Veuls te kaauw um te zwemme.') + ' Zuuk ’n weg d’r over'); } if (h === 'edge' && performance.now() - waterMsg > 5000) { waterMsg = performance.now(); toast('Hier haauwt Sambèk op. Drej mar um'); }
    World.tread(pos.x, pos.z, !S.riding && !S.mount); bob += v * dt; if (!S.riding && !S.mount && bob - stepT > 2.2) { stepT = bob; crunch(); }
  }
  function moveDevil(dt) {
    const d = devil, D = Math.hypot(d.x - pos.x, d.z - pos.z); d.run += dt; if (d.tired > 0) { d.tired -= dt; d.g.position.set(d.x, Math.abs(Math.sin(d.run * 7)) * .3, d.z); d.g.lookAt(pos.x, d.g.position.y, pos.z); return; }
    const v = D > 130 ? 2.5 : D > 60 ? 6 : 8.6; let m = v * dt; while (m > 0) { const t = World.nodes[d.to], a = t.x - d.x, b = t.z - d.z, L = Math.hypot(a, b); if (L > m) { d.x += a / L * m; d.z += b / L * m; d.g.rotation.y = Math.atan2(a, b); break; } m -= L; d.x = t.x; d.z = t.z; d.at = d.to; const opts = t.e.map(e => e[0]).filter(n => World.nodes[n].e.length > 1 || t.e.length < 2), sc = n => { const q = World.nodes[n]; return Math.hypot(q.x - pos.x, q.z - pos.z) - (n === d.prev ? 25 : 0) - (Math.hypot(q.x, q.z) > 700 ? 80 : 0); }; const nx = opts.sort((p, q) => sc(q) - sc(p))[0] ?? t.e[0][0]; if (nx === d.at) break; d.prev = d.at; d.to = nx; if (L === 0 && m < 1e-6) break; }
    if (d.run > 12) { d.run = 0; d.tired = 2.6; ring(180 + Math.random() * 60, Math.min(.25, 12 / D), 2); } d.g.position.set(d.x, 0, d.z); d.g.legs.forEach((l, i) => l.rotation.x = Math.sin(d.run * 13 + i * Math.PI) * .9); d.g.arms.forEach((l, i) => l.rotation.x = -Math.sin(d.run * 13 + i * Math.PI) * .9);
  }
  function moved(lat, lng) { [pos.x, pos.z] = World.toXZ(lat, lng); routeT = 0; }

  // ---------- maps ----------
  let base; function baseMap() { const m = World.map, s = .7, c = document.createElement('canvas'); c.width = (m.box[2] - m.box[0]) * s; c.height = (m.box[3] - m.box[1]) * s; const g = c.getContext('2d'); g.scale(s, s); g.translate(-m.box[0], -m.box[1]); const path = p => { for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); }, fill = (p, f) => { g.fillStyle = f; g.beginPath(); [].concat(p).forEach(q => { path(q); g.closePath(); }); g.fill('evenodd'); }; g.fillStyle = Z ? '#f2f2e0' : '#eef2f7'; g.fillRect(-4000, -4000, 8000, 8000); for (const a of m.areas) if (/forest|scrub|pitch|park/.test(a.k)) fill([a.p], '#c3d8c8'); for (const w of m.water) fill([...w.o, ...w.i], '#8fb0dc'); const line = (p, w, f) => { g.strokeStyle = f; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); path(p); g.stroke(); }; for (const r of m.roads) { const small = /path|foot|track|cycle/.test(r.k); line(r.p, small ? 3 : r.w + 5, small ? '#b9a48f' : '#8792a8'); } for (const r of m.roads) if (!/path|foot|track|cycle/.test(r.k)) line(r.p, r.w + 1.5, '#fff'); base = { c, s }; World.onTile = list => { for (const b of list) fill([b.p], '#c08a80'); if (!$('big').hidden) bigMap(true); }; }
  function drawMap(cv, cx, cz, scale, labels) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, m = World.map, X = x => W / 2 + (x - cx) * scale, Z = z => H / 2 + (z - cz) * scale; g.fillStyle = '#dfe6ee'; g.fillRect(0, 0, W, H); g.drawImage(base.c, X(m.box[0]), Z(m.box[1]), base.c.width / base.s * scale, base.c.height / base.s * scale);
    if (route.length) { g.strokeStyle = '#a8322a'; g.lineWidth = 5; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(X(pos.x), Z(pos.z)); for (const p of route) g.lineTo(X(p[0]), Z(p[1])); g.stroke(); g.setLineDash([]); }
    const k = labels ? devicePixelRatio : 2; for (const id of targets()) { const s = site(id); if (!s) continue; let x = X(s.x), y = Z(s.z); if (!labels) { x = Math.max(16, Math.min(W - 16, x)); y = Math.max(16, Math.min(H - 16, y)); } g.fillStyle = '#a8322a'; g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.beginPath(); g.arc(x, y, (id === S.track ? 7 : 5) * k, 0, 7); g.fill(); g.stroke(); if (labels) { g.font = `700 ${15 * k}px "Alegreya Sans",sans-serif`; g.lineWidth = 4 * k; const w = g.measureText(s.name).width, tx = x + 12 * k + w > W ? x - 12 * k - w : x + 12 * k; g.strokeText(s.name, tx, y + 5 * k); g.fillStyle = '#1d2433'; g.fillText(s.name, tx, y + 5 * k); } }
    STORIES.forEach((s, i) => { if (S.stories.includes(i)) return; const x = X(s.x), y = Z(s.z), w = 4 * k; if (x < 0 || y < 0 || x > W || y > H) return; g.fillStyle = '#e8a020'; g.strokeStyle = '#1d2433'; g.lineWidth = k; g.fillRect(x - w, y - w, 2 * w, 2.6 * w); g.strokeRect(x - w, y - w, 2 * w, 2.6 * w); g.fillStyle = '#fffaf0'; g.fillRect(x - w, y - w, 2 * w, .8 * w); });
    for (const p of Multi.players.values()) if (p.badgeC) { const x = X(p.x), y = Z(p.z); if (x > -20 && y > -20 && x < W + 20 && y < H + 20) { g.drawImage(p.badgeC, x - 10 * k, y - 10 * k, 20 * k, 20 * k); if (labels) { g.font = `700 ${15 * k}px "Alegreya Sans",sans-serif`; g.strokeStyle = '#fff'; g.lineWidth = 4 * k; g.strokeText(p.name, x + 12 * k, y + 5 * k); g.fillStyle = '#1d2433'; g.fillText(p.name, x + 12 * k, y + 5 * k); } } }
    g.save(); g.translate(X(pos.x), Z(pos.z)); g.rotate(-yaw); g.fillStyle = '#1d2433'; g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(0, -11 * k); g.lineTo(8 * k, 8 * k); g.lineTo(0, 4 * k); g.lineTo(-8 * k, 8 * k); g.closePath(); if (face) { g.scale(1.25, 1.25); g.translate(0, -10 * k); } g.stroke(); g.fill(); g.restore(); if (face) g.drawImage(face.badgeC, X(pos.x) - 12 * k, Z(pos.z) - 12 * k, 24 * k, 24 * k);
  }
  function bigMap(on) { $('big').hidden = !on; if (!on) return; World.all(); const c = $('bigC'); c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; const b = World.map.box; drawMap(c, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.min(c.width / (b[2] - b[0]), c.height / (b[3] - b[1])), true); $('bigX').focus(); }

  // ---------- main loop ----------
  function interact() { if (near === 'rim' && !busy) { near = null; $('act').hidden = true; return snowman(); } if (!near || busy) return; const id = near; near = null; $('act').hidden = true; audio(); buzz(20); ACT[id](); }
  let last = 0, uiT = 0, saveT = 0, gpT = 0, tileT = 0;
  function frame(now) {
    requestAnimationFrame(frame); const gap = (now - last) / 1000 || 0, dt = Math.min(.05, gap), real = gap < 1.5 ? gap : dt; /* the clock keeps real seconds on a slow phone, but not the time that the game was out of sight */ if (last && !google) World.pace(now - last); last = now;
    const cam = World.camera; if (!playing) { const a = now / 26000 + 2.2, up = innerHeight > innerWidth, R = up ? 92 : 75; cam.position.set(-5 + Math.cos(a) * R, 27, -6 + Math.sin(a) * R); cam.lookAt(-5, up ? 4 : 21, -6); World.render(dt); return; }
    if (!busy && $('big').hidden) { if (!S.pub && S.stage !== 'intro' && S.stage !== 'end') S.time += real; if (!google) walk(dt); if (devil && !google && !S.pub) moveDevil(dt); }
    moveOthers(dt, now); if (google && now - gpT > 400) { gpT = now; if (window.google?.maps?.Marker && GoogleMode.ready()) GoogleMode.setPlayers([...Multi.players.values()].filter(p => p.badge && !Pub.inside(p.x))); }
    if (!google) {
      const eye = S.mount ? 1.7 * Horse.KINDS[S.mount - 1].size + .95 : S.riding ? 1.95 : 1.72; cam.position.set(pos.x, eye + (moving && !S.riding ? Math.sin(bob * (S.mount ? 1.5 : 2.8)) * .035 : 0), pos.z); cam.rotation.set(pitch, yaw, 0); if (me) drawMe(busy ? 0 : dt);
      for (const m of World.markers) { m.rotation.y = now / 700; m.position.y = (m.userData.y || 4) + Math.sin(now / 400) * .2; }
      spots.forEach((g, i) => { g.full.visible = !S.stories.includes(i); g.rotation.y = now / 900; g.position.y = 1.1 + Math.sin(now / 400 + i) * .1; });
      if (lap && !busy && !S.pub) { const r = Math.hypot(pos.x - 269.5, pos.z - 376), a = Math.atan2(pos.z - 376, pos.x - 269.5); let d = a - lap.last; d = Math.atan2(Math.sin(d), Math.cos(d)); lap.last = a; if (r > 14) { lap = null; toast('Te wijd van den boom af. Gao truug en probeer ’t nog ’s'); } else { lap.sum += d; if (Math.abs(lap.sum) > 6.1) { lap = null; finish('linde', 'D’r valt ’n tekske in oew hand'); } } }
      if (now - routeT > 700) { routeT = now; const s = S.track && site(S.track); route = s && !(lap && S.track === 'linde') ? dist(S.track) < 22 ? [[s.x, s.z]] : World.route(pos.x, pos.z, s.x, s.z) : []; }
      if (S.pub) Pub.tick(now); else { Horse.tick(now, busy ? 0 : dt); clop(); } World.showRoute(pos.x, pos.z, !S.pub && S.track && dist(S.track) > 6 ? route : []);
    }
    if (now - uiT > 150) {
      uiT = now; near = null; if (!busy && !(lap && S.track === 'linde')) { const c = [...targets()]; if (!c.includes('tower')) c.push('tower'); near = c.filter(id => { const s = site(id); if (!s) return false; if (id === 'linde' && lap) return false; return dist(id) < (google ? reach[s.ll.join()] || 40 : s.r); }).sort((a, b) => dist(a) - dist(b))[0] || null; }
      if (!busy && !google && lookForRim() && !near) near = 'rim';
      if (S.pub) { near = busy ? null : Pub.near(pos.x, pos.z); pubWho(); } else if (!busy && !google && !near && Math.hypot(pos.x - Pub.OUT.x, pos.z - Pub.OUT.z) < 5) near = 'pubIn'; if (!S.pub && !busy && !google && !near && nearHorse() < 5) near = 'horse'; if (!S.pub && !busy && !google && (!near || near === 'pubIn' || near === 'horse')) { const i = STORIES.findIndex(s => Math.hypot(s.x - pos.x, s.z - pos.z) < 5); if (i >= 0) { story = i; near = 'story'; } }
      const b = $('act'), t = near && (near === 'story' ? storyVerb(story) : near === 'horse' ? '’t Pèrd aoie' : Pub.VERBS[near] ? Pub.VERBS[near] : near === 'rim' ? (Z ? 'Hé, ’n plaske mi ’nen hoed' : 'Hé, ’ne sneeuwpop') : near === 'tower' ? 'Mi de koster praote' : site(near).verb); b.hidden = !near; if (near && b.textContent !== t) b.textContent = t;
      const secs = Math.max(0, Math.ceil(TIME - S.time)); $('left').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; $('clock').hidden = S.stage === 'end'; $('clock').classList.toggle('soon', secs <= 300); if (!secs && !S.late && !busy && S.stage !== 'end') { S.late = true; toast('’t Is twelf uur! Mar gao gerust wijer, Sambèk wacht op ow'); [392, 392, 392].forEach((f, i) => setTimeout(() => ring(f, .25, 3), i * 900)); save(); }
      const ahead = route.find(p => Math.hypot(p[0] - pos.x, p[1] - pos.z) > 4), behind = !google && ahead && dist(S.track) > 15 && (ahead[0] - pos.x) * -Math.sin(yaw) + (ahead[1] - pos.z) * -Math.cos(yaw) < 0;
      if (S.stage === 'gather' && S.track) $('quest').dataset.now = `${SITES[S.track].task}, ${dist(S.track) > 995 ? (dist(S.track) / 1000).toFixed(1) + '\u00a0km' : Math.round(dist(S.track) / 10) * 10 + '\u00a0m'}`; $('street').textContent = google ? '' : [World.streetName(pos.x, pos.z), behind ? 'drej oew um, de piele zien achter ow' : ''].filter(Boolean).join(': '); document.querySelectorAll('#qList button').forEach(q => { const d = dist(q.dataset.id); q.lastChild.textContent = q.disabled ? '' : d > 995 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m'; }); if (!google) drawMap($('miniC'), pos.x, pos.z, .85);
    }
    if (now - tileT > 600 && !google) { tileT = now; World.around(pos.x, pos.z); if (playing && !S.pub) { World.hang(pos.x, pos.z); if (Math.hypot(pos.x - Pub.OUT.x, pos.z - Pub.OUT.z) < 260) Pub.outside(); } }
    if (now - saveT > 5000) { saveT = now; save(); }
    if (!google) World.render(dt);
  }

  // ---------- controls ----------
  // ---------- on the home screen ----------
  // Chrome and Edge hand over an install question (caught in index.html, because it can come early). Without one, the steps are explained.
  // The start screen and the menu always offer it, until the game is installed. A browser tab cannot see that by itself, so it is remembered;
  // when the browser offers to install again, the game has been removed.
  const APP = 'sambeek-app', apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), android = /Android/.test(navigator.userAgent);
  let installed = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || self !== top; // inside another page it cannot be installed either
  try { if (localStorage.getItem(APP) === 'in') installed = true; } catch { }
  function paintApp() { $('bApp').hidden = $('ask').hidden = installed; }
  function gotApp() { installed = true; try { localStorage.setItem(APP, 'in'); } catch { } paintApp(); }
  function offered() { if (!window.sambeekApp || self !== top) return; installed = false; try { localStorage.removeItem(APP); } catch { } paintApp(); }
  async function install() {
    if (busy) return; const ask = window.sambeekApp;
    if (ask) { window.sambeekApp = null; try { await ask.prompt(); const { outcome } = await ask.userChoice; if (outcome === 'accepted') gotApp(); } catch { } return; }
    await say('Zet Sambèk op oew beginscherm', apple ? ['1. Tik op ’t deel-knupke van oew browser: ’n vierkantje mi ’n pieltje nor bove.', '2. Kies “Zet op beginscherm”. Ziede da nie? Doe de pagina dan irst ope in Safari.', '3. Tik op “Voeg toe”.', ...(S.stage !== 'intro' ? ['Let op: op ’n iPhone of iPad kan ’t spul daor wir van vurre af aon beginne.'] : [])] : !android ? ['Kies in ’t menu van oew browser “App installeren” of “Toevoegen aan Dock”.', 'Ziede da nie? Doe ’t spul dan ope in Chrome of Edge.'] : ['1. Tik op ’t menu van oew browser, meestal drie puntjes.', '2. Kies “App installeren” of “Toevoegen aan startscherm”.'], ['Mooi zo']);
  }
  addEventListener('sambeek-app', offered); addEventListener('appinstalled', () => { gotApp(); toast('Sambèk stí op oew beginscherm'); });
  $('askYes').onclick = install; $('bApp').onclick = e => { e.target.blur(); install(); }; paintApp(); offered();

  // Phones show a moving finger until the player has looked around once.
  const LOOK = 'sambeek-look'; let seen = false; try { seen = !!localStorage.getItem(LOOK); } catch { }
  function looked() { if (seen) return; seen = true; $('look').hidden = true; try { localStorage.setItem(LOOK, '1'); } catch { } }
  // The pub button is only a picture, so the first three visits say what it is for.
  function restHint() { let n = 0; try { n = +localStorage.getItem('sambeek-rest') || 0; if (n < 3) localStorage.setItem('sambeek-rest', n + 1); } catch { } if (n < 3 && !S.pub) setTimeout(() => { if (!busy && !S.pub && !$('toast').classList.contains('on')) toast('Efkes rust? Tik bove op ’t bordje van De Stip'); }, 6000); }
  const lookHint = () => { $('look').hidden = seen || !phone.matches || google; clearTimeout(lookT); lookT = setTimeout(() => { $('look').hidden = true; }, 15000); }; let lookT;
  const view = $('view'); let drag = null; view.addEventListener('pointerdown', e => { if (!playing) return; audio(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 0 }; try { view.setPointerCapture(e.pointerId); } catch { } });
  view.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.m += Math.abs(dx) + Math.abs(dy); if (drag.m > 6) { const k = e.pointerType === 'mouse' ? 1 : 1.9; yaw += dx * .0042 * k; pitch = Math.max(-1.1, Math.min(1.2, pitch + dy * .0036 * k)); if (drag.m > 90) looked(); } });
  view.addEventListener('pointerup', e => { if (!drag || e.pointerId !== drag.id) return; if (drag.m <= 6 && !busy) walkTo = World.pick(e.clientX, e.clientY); drag = null; }); view.addEventListener('pointercancel', () => drag = null);
  addEventListener('keydown', e => { if (!playing || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return; if (e.code === 'KeyP' && !busy && !e.repeat) return S.pub ? leavePub() : toPub(); if (e.code === 'KeyM' && !busy && !google && !S.pub) return bigMap($('big').hidden); if (e.code === 'Escape') { showChat(false); return bigMap(false); } if (busy) return; if (/^Arrow|Space/.test(e.code) && document.activeElement?.tagName !== 'BUTTON') e.preventDefault(); if (!e.repeat && e.key.length === 1) secretKey(e.key); if (e.code === 'KeyE' && !e.repeat) return interact(); if (e.code === 'KeyZ' && !e.repeat) return wave(); if (e.code === 'KeyT' && !e.repeat && Multi.room) { e.preventDefault(); return showChat(true); } if (e.code === 'KeyV' && !e.repeat && !google) return $('bCam').click(); if (!google) keys.add(e.code); });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); dropStick(); });
  $('act').onclick = interact; $('bMap').onclick = () => bigMap(true); $('mini').onclick = () => { if (!google) bigMap(true); }; $('bigX').onclick = () => bigMap(false);
  $('bHorse').onclick = e => { e.target.blur(); S.mount ? mount(0) : stable(); }; $('bBike').onclick = e => { S.riding = !S.riding; S.mount = 0; e.target.blur(); refresh(); }; $('bSound').onclick = e => { sound = !sound; e.target.textContent = sound ? 'Geluid aon' : 'Geluid uit'; e.target.blur(); };
  $('bHelp').onclick = () => { if (!busy) say('Hoe gí ’t?', google ? ['Klik op de piele in Street View um te lôpe, of klik op ’t klein kaortje um nor ’n straot te springe. Zedde kort bij ’n plek van oew lijstje, dan kriede ’nen roje knop.'] : phone.matches ? ['Sleep over ’t scherm um rond te kieke. Mi ’t rond knupke links onder kunde lôpe. Duuw ’t hillemaol dur um hard te lôpe. Op de weg tikke mag ok.', 'De witte piele brenge ow nor de plek die ge gekoze het. Tik links bove op oew lijstje um ’n aandere te kieze.', 'Bij ’n groot glas bier op straot stí ’n verhaol. Da lever ’n pilske op, en die kunde uitgeve in De Stip.'] : ['Sleep um rond te kieke. Klik of tik op de weg um dur nor toe te lôpe, of gebruik W A S D en de pieltjestoetse. Haauw Shift vast um hard te lôpe. Mi V ziede oew eige lôpe.', 'De witte piele op de weg brenge ow nor de plek die ge in oew lijstje het gekoze. Zedde d’r kort bij, druk dan op E of op de roje knop.', 'Bij ’n groot glas bier op straot stí ’n verhaol. Da lever ’n pilske op, en die kunde uitgeve in De Stip.', ...(Multi.room ? ['Mi Z of de knop Zwaaie zwaaide nor de aandere. Mi T of de knop Proate kunde mi mekaor proate.'] : [])]).then(() => {}); credit(); };
  $('bMulti').onclick = $('bJoin').onclick = $('multiS').onclick = together; $('bWave').onclick = e => { wave(); e.target.blur(); };
  $('bCam').onclick = e => { setThird(!third); heading = yaw + Math.PI; e.target.blur(); }; $('bFace').onclick = $('faceS').onclick = facePicker;
  // Another season needs a new village, so the page loads again and the walk goes on where it was.
  const turnSeason = () => { try { if (playing) { save(); sessionStorage.setItem('sambeek-go', '1'); } localStorage.setItem('sambeek-season', Z ? 'winter' : 'zommer'); location.reload(); } catch { toast('Dees browser löt da nie toe'); } }; $('season').onclick = $('bSeason').onclick = turnSeason;
  const turnLang = () => { try { if (playing) { save(); sessionStorage.setItem('sambeek-go', '1'); } localStorage.setItem('sambeek-lang', Lang.nl ? 'br' : 'nl'); location.reload(); } catch { toast('Dees browser löt da nie toe'); } }; $('lang').onclick = $('bLang').onclick = turnLang; $('lang').textContent = $('bLang').textContent = Lang.nl ? 'Sambèks' : 'Nederlands';
  $('bMode').onclick = () => setMode(!google); $('bPub').onclick = e => { e.target.blur(); toPub(); }; $('pubBack').onclick = () => leavePub();
  // Google's daily number of maps is used up: the buttons say so until it starts again.
  function paintStreet() { const f = !!GoogleMode.full(); for (const b of [$('playG'), $('bMode')]) { if (google && b.id === 'bMode') continue; b.textContent = f ? 'Street View is op vur vandaag' : 'Speul op Google Street View'; b.disabled = f; } }
  const streetFull = () => `Street View is op vur vandaag. Um ${new Date(GoogleMode.full()).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })} kan ’t wir`;
  let wasFull = !!GoogleMode.full(); setInterval(() => { const f = !!GoogleMode.full(); if (wasFull && !f && !$('play').disabled) paintStreet(); wasFull = f; }, 60000);
  async function setMode(g) {
    if (g && GoogleMode.full()) { paintStreet(); toast(streetFull()); if (S.stage === 'chase' && !devil) startChase(); return; }
    if (g && !GoogleMode.on) return say('Google Street View', ['Op dees pagina kan Google Street View nie in ’t spul zelf draaie: d’r is hier ginne Google-sleutel. Ge kunt de plek wel in Google Maps bekieke.'], ['Wijer in 3D'], SITES[S.track] || SITES.tower);
    const m = $('bMode'); if (g) { m.disabled = true; m.textContent = 'Aon ’t laoje'; $('wait').hidden = false; $('pano').hidden = false; $('gmap').hidden = false; $('miniC').hidden = true; google = true; try { await GoogleMode.start(World.toLL(pos.x, pos.z), -yaw * 180 / Math.PI, moved); tally('street-view', 'Started in Street View'); } catch (e) { google = false; toast(GoogleMode.full() ? streetFull() : e.message || 'Street View wil nie laoje'); } m.disabled = false; $('wait').hidden = true; }
    else { google = false; const n = World.nodes[World.nearestNode(pos.x, pos.z)]; pos = { x: n.x, z: n.z }; if (GoogleMode.ready()) yaw = -GoogleMode.heading() * Math.PI / 180; }
    $('pano').hidden = !google; $('gmap').hidden = !google; $('miniC').hidden = google; $('stick').hidden = google; dropStick(); lookHint(); $('bMap').hidden = google; $('bCam').hidden = google; if (google) m.textContent = 'Durp in 3D'; paintStreet(); if (S.stage === 'chase') { if (google) { if (devil) { World.scene.remove(devil.g); devil = null; } S.hide = S.hide || 0; } else if (!devil) startChase(); } lap = null; refresh();
  }
  addEventListener('google-failed', e => { if (google) { setMode(false); toast(GoogleMode.full() ? streetFull() : e.detail); } else paintStreet(); });
  // The houses around the player have to stand before anyone walks, or you could end up inside one.
  async function begin(g) { audio(); const b = $(g ? 'playG' : 'play'), was = b.textContent; $('play').disabled = $('playG').disabled = $('fresh').disabled = true; b.textContent = 'Efkes, de huuskes wordde gebouwd'; await Promise.race([World.at(pos.x, pos.z), new Promise(ok => setTimeout(ok, 8000))]); b.textContent = was; $('play').disabled = $('playG').disabled = $('fresh').disabled = false; paintStreet(); $('start').hidden = true; $('hud').hidden = false; playing = true; tally('game-started', 'Game started'); setTimeout(() => { if (!Multi.room) tally('play-solo', 'Playing solo (after a minute)'); }, 60000); stayAwake(); lookHint(); restHint(); if (!g) firstAsk(); setTimeout(() => Multi.count(online), 2500); refresh(); if (S.pub) { S.pub.google = g; showPub(); return; } if (S.stage === 'chase' && !g) startChase(); if (g) setMode(true); }

  // ---------- boot ----------
  // Shows how much of the map has arrived, and tries again when nothing comes in for 20 seconds.
  const progress = f => { $('loadBar').firstChild.style.transform = `scaleX(${.06 + .8 * Math.min(1, f)})`; }, loaded = () => $('start').classList.remove('loading');
  async function fetchMap(tries = 3) {
    const stop = new AbortController(); let idle; const alive = () => { clearTimeout(idle); idle = setTimeout(() => stop.abort(), 20000); };
    try {
      alive(); const r = await fetch('map.json', { signal: stop.signal }); if (!r.ok) throw new Error('map ' + r.status); if (!r.body) return await r.json();
      const total = +r.headers.get('X-Full-Size') || (r.headers.get('Content-Encoding') ? 0 : +r.headers.get('Content-Length')), rd = r.body.getReader(), parts = []; let got = 0;
      for (; ;) { const { done, value } = await rd.read(); if (done) break; alive(); parts.push(value); got += value.length; progress(total ? got / total : got / (got + 40000)); }
      return JSON.parse(await new Blob(parts).text());
    } catch (e) { if (tries > 1) return fetchMap(tries - 1); throw e; } finally { clearTimeout(idle); }
  }
  try {
    World.init(await fetchMap(), view);
  } catch (e) { console.error(e); loaded(); const f = location.protocol === 'file:', b = $('play'); b.textContent = f ? 'Ge mot dit via ’ne webserver ope doen' : 'Laoje mislukt. Probeer opnij'; b.disabled = f; b.onclick = () => location.reload(); return; }
  baseMap(); placeStories(); const old = load(), from = old && Number.isFinite(old.x) && Number.isFinite(old.z) ? old : S; World.at(-5, -6); World.at(from.x, from.z); World.around(-5, -6, 300); await loadFace(); buildMe(); if (face) setThird(true); heading = yaw + Math.PI;
  const sexton = World.figure({ coat: 0x3b2f4a, hat: 0x24483b }); sexton.position.set(1, 0, 6); sexton.rotation.y = .3; World.scene.add(sexton); const keeper = World.figure({ coat: 0xd08a2e, hat: 0x2d3d5c }); keeper.position.set(1174.6, 0, -466.1); World.scene.add(keeper);
  const boot = d => { const o = (d && d.S) || load(); if (o) { S = { ...fresh(), ...o }; if (!Array.isArray(S.stories)) S.stories = []; delete S.buns; pos = { x: S.x, z: S.z }; if (!S.pub && !inVillage(pos.x, pos.z)) pos = crossing(pos.x, pos.z); yaw = S.yaw; } if (S.stage !== 'intro') { $('play').textContent = 'Wijer'; $('fresh').hidden = false; } else $('play').textContent = 'Lôpe mar'; loaded(); $('play').disabled = $('playG').disabled = false; paintStreet(); let again = false; try { again = !!sessionStorage.getItem('sambeek-go'); sessionStorage.removeItem('sambeek-go'); } catch { } if (again || (d && d.playing)) begin(false); };
  $('play').onclick = () => begin(false); $('playG').onclick = () => begin(true); $('fresh').onclick = () => { S = fresh(); rankWas = null; pos = { x: S.x, z: S.z }; yaw = S.yaw; begin(false); };
  // Keep the game on this device for the next visit. A new version shows at once on the start screen, and otherwise after a reload.
  if (navigator.serviceWorker && !window.claude) { const renew = () => { if (!playing && !busy) location.reload(); else toast('D’r is ’n nij versie. Laoj de pagina straks opnij'); }; addEventListener('new-version', renew); if (window.sambeekNew) renew(); navigator.serviceWorker.register('sw.js').catch(() => { }); }
  // While building (localhost or the tunnel): look every 4 seconds if a file changed, then load again and walk on from the same place.
  if (/^(localhost|127\.0\.0\.1)$|\.trycloudflare\.com$/.test(location.hostname)) {
    const FILES = ['./', 'style.css', 'lang.js', 'world.js', 'horse.js', 'pub.js', 'google.js', 'zammeks.js', 'multi.js', 'stories.js', 'game.js']; let was = null, told = false;
    const look = async () => { if (document.hidden) return; try { const now = (await Promise.all(FILES.map(async u => { const r = await fetch(u, { method: 'HEAD', cache: 'no-store' }); if (!r.ok) throw 0; const m = r.headers.get('Last-Modified') || r.headers.get('ETag'); if (!m) throw 0; return m; }))).join(); if (was === null) was = now; if (now === was) return; if (busy || Multi.room) { if (!told) toast('D’r is ’n nij versie. Laoj de pagina straks opnij'); told = true; return; } if (playing) { save(); sessionStorage.setItem('sambeek-go', '1'); } location.reload(); } catch { } };
    look(); setInterval(look, 4000);
  }
  const hot = window.claude?.hot; hot?.snapshot?.(() => { save(); return { S, playing }; }); hot?.ready ? hot.ready(boot) : boot(hot?.data);
  window.sambeek = { get S() { return S; }, get pos() { return pos; }, get near() { return near; }, get busy() { return busy; }, get devil() { return devil; }, get google() { return google; }, go(x, z, y) { pos.x = x; pos.z = z; if (y !== undefined) yaw = y; walkTo = null; }, keys }; // for the console and tests
  if (groupInUrl()) together();
  requestAnimationFrame(frame);
})();
