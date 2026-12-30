// Keeps the game on the phone, so that a second visit does not wait for the network.
// A visit always starts with the kept files. New ones are fetched meanwhile and swapped in all together, so versions never mix.
'use strict';
const NAME = 'zammek-1';
const CORE = ['./', 'style.css', 'config.js', 'lang.js', 'world.js', 'horse.js', 'pub.js', 'google.js', 'zammeks.js', 'multi.js', 'stories.js', 'tally.js', 'game.js', 'map.json', 'icon.svg', 'destip.png', 'manifest.json'].map(f => new URL(f, self.registration.scope).href);
const FIXED = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|fonts\.gstatic\.com|fonts\.googleapis\.com)\//; // never change under the same address
const TRYOUT = /^(localhost|127\.0\.0\.1)$|\.trycloudflare\.com$/.test(self.location.hostname); // while building: always the newest files, the kept ones only without a network
let busy = null;

const fresh = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r; };
function update() {
  return busy = busy || (async () => {
    const box = await caches.open(NAME), all = await Promise.all(CORE.map(async url => { const now = await fresh(url).catch(e => { if (url.endsWith('/config.js')) return new Response('', { headers: { 'Content-Type': 'text/javascript' } }); throw e; }), /* config.js is optional */ old = await box.match(url); return { url, now, had: !!old, same: !!old && await old.text() === await now.clone().text() }; }));
    const changed = all.filter(f => !f.same); await Promise.all(changed.map(f => box.put(f.url, f.now)));
    if (!TRYOUT && changed.some(f => f.had)) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('new-version');
  })().finally(() => { busy = null; });
}
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(update()); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('zammek-') && k !== NAME) await caches.delete(k); await self.clients.claim(); })()));

async function keep(request, url) { const box = await caches.open(NAME), old = await box.match(url); if (old) return old; const r = await fetch(url, FIXED.test(url) ? { mode: 'cors', credentials: 'omit' } : undefined); if (r.ok) await box.put(url, r.clone()); return r; }
async function newest(q, url) { const box = await caches.open(NAME); try { const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }); if (r.ok) box.put(url, r.clone()); return r; } catch (e) { const old = await box.match(url); if (old) return old; throw e; } }
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return; const url = u.origin + u.pathname + u.search, own = url.startsWith(self.registration.scope);
  if (TRYOUT && own && (CORE.includes(url) || /\/(tiles|stip)\//.test(u.pathname))) return e.respondWith(newest(q, url));
  if (q.mode === 'navigate' && own) { const home = CORE[0]; if (url !== home && !url.endsWith('/index.html')) return; e.respondWith(caches.match(home).then(r => r || fetch(q))); e.waitUntil(update().catch(() => { })); return; }
  if (own && CORE.includes(url)) return e.respondWith(caches.match(url).then(r => r || fetch(q)));
  if (own && /\/(tiles|stip)\//.test(u.pathname)) { // kept, and renewed for next time
    return e.respondWith((async () => { const box = await caches.open(NAME), old = await box.match(url), next = fetch(url, { cache: 'no-cache' }).then(async r => { if (r.ok) await box.put(url, r.clone()); else if (r.status === 404) await box.delete(url); return r; }); if (!old) return next; e.waitUntil(next.catch(() => { })); return old; })());
  }
  if (FIXED.test(url)) e.respondWith(keep(q, url).catch(() => fetch(q)));
});
