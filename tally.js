// Counts how often things happen, at GoatCounter. Fixed words only: no names, groups, places or page addresses.
// Only on the real addresses, so trying things out is not counted. The game works the same when this fails or is blocked.
'use strict';
window.Tally = (() => {
  const TO = 'https://danielm.goatcounter.com/count', REAL = ['sambeekduvelsklokske.nl', 'www.sambeekduvelsklokske.nl', 'danielvanmil.github.io'], sent = new Set();
  const on = REAL.includes(location.hostname) && !navigator.webdriver && !window.claude;
  function send(what, title, event) {
    if (!on || sent.has(what)) return; sent.add(what); // once per visit
    try {
      const q = new URLSearchParams({ p: what, t: title, s: screen.width, rnd: Math.random().toString(36).slice(2, 7) }); if (event) q.set('e', 'true');
      else if (document.referrer) { const from = new URL(document.referrer).origin; if (from !== location.origin) q.set('r', from); }
      navigator.sendBeacon(TO + '?' + q);
    } catch { }
  }
  send('/', 'Sambeek', false);
  return (what, title = what) => send(what, title, true);
})();
