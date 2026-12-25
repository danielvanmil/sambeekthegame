// Google Street View mode: the same game, walked through real panoramas. Needs a key in config.js.
'use strict';
const GoogleMode = (() => {
  const key = (window.SAMBEEK_CONFIG || {}).googleMapsKey || '';
  let pano, gmap, me, pins = [], svc, onMove, loading;
  function load() {
    return loading = loading || new Promise((ok, no) => {
      window.gm_authFailure = () => { const e = new Error('Google wil de sleutel nie hebbe. Kiek of ie klopt, of dees webadres mag, en of de Maps JavaScript API aon stí.'); no(e); window.dispatchEvent(new CustomEvent('google-failed', { detail: e.message })); };
      window.__sambeekMaps = ok;
      const s = document.createElement('script'); s.src = 'https://maps.googleapis.com/maps/api/js?v=weekly&language=nl&region=NL&loading=async&callback=__sambeekMaps' + (key === 'DEV' ? '' : '&key=' + encodeURIComponent(key));
      s.onerror = () => no(new Error('Google Maps wil hier nie laoje.')); document.head.append(s);
    });
  }
  async function start(ll, heading, moved) {
    await load(); onMove = moved;
    if (!pano) {
      const g = google.maps; svc = new g.StreetViewService();
      pano = new g.StreetViewPanorama(document.getElementById('pano'), { addressControl: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false, zoomControl: false, panControl: false, enableCloseButton: false, linksControl: true, clickToGo: true });
      gmap = new g.Map(document.getElementById('gmap'), { center: ll, zoom: 16, disableDefaultUI: true, gestureHandling: 'greedy' });
      me = new g.Marker({ map: gmap, position: ll, zIndex: 9, icon: { path: g.SymbolPath.FORWARD_CLOSED_ARROW, scale: 5, fillColor: '#1d2433', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 } });
      pano.addListener('position_changed', () => { const p = pano.getPosition(); if (!p) return; me.setPosition(p); gmap.panTo(p); onMove(p.lat(), p.lng()); });
      pano.addListener('pov_changed', () => { const i = me.getIcon(); if (i.url) return; i.rotation = pano.getPov().heading; me.setIcon(i); });
      gmap.addListener('click', e => jump(e.latLng.toJSON()).catch(() => {}));
    }
    if (face) setFace(face);
    await jump(ll); pano.setPov({ heading, pitch: 3 });
  }
  // Prefer Google's own street imagery. Visitors' photos can be indoors with no way to walk on.
  async function nearest(ll, radius = 300) {
    const ask = source => svc.getPanorama({ location: ll, radius, preference: google.maps.StreetViewPreference.NEAREST, sources: [source] });
    try { return (await ask(google.maps.StreetViewSource.GOOGLE)).data; } catch { return (await ask(google.maps.StreetViewSource.OUTDOOR)).data; }
  }
  async function jump(ll) { const d = await nearest(ll); pano.setPano(d.location.pano); }
  // Some places have no panorama right next to them, so ask how close Street View can get.
  async function reach(ll) { try { const p = (await nearest(ll)).location.latLng, a = World.toXZ(p.lat(), p.lng()), b = World.toXZ(ll.lat, ll.lng); return Math.hypot(a[0] - b[0], a[1] - b[1]); } catch { return 300; } }
  // A separate look at one building, for inside a dialog.
  async function peek(box, ll) {
    await load(); svc = svc || new google.maps.StreetViewService(); const d = await nearest(ll, 80), p = d.location.latLng, a = World.toXZ(p.lat(), p.lng()), b = World.toXZ(ll.lat, ll.lng);
    if (box.isConnected) new google.maps.StreetViewPanorama(box, { pano: d.location.pano, pov: { heading: Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI, pitch: 4 }, zoom: 0, addressControl: false, enableCloseButton: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false });
  }
  let face = null, arrow; // the player's photo as marker on the small map
  function setFace(url) { face = url; if (!me) return; arrow = arrow || me.getIcon(); me.setIcon(url ? { url, scaledSize: new google.maps.Size(42, 42), anchor: new google.maps.Point(21, 21) } : arrow); }
  const others = new Map(); // other players, on the panorama and on the small map
  function setPlayers(list) {
    const seen = new Set(); for (const p of list) { seen.add(p.id); let ms = others.get(p.id); const ll = World.toLL(p.x, p.z), url = p.badge; if (!ms) { ms = [pano, gmap].map(map => new google.maps.Marker({ map, position: ll })); others.set(p.id, ms); } ms.forEach((m, i) => { m.setPosition(ll); if (m.dkz !== url + p.name) { m.dkz = url + p.name; const s = i ? 32 : 64; m.setTitle(p.name); m.setIcon({ url, scaledSize: new google.maps.Size(s, s), anchor: new google.maps.Point(s / 2, i ? s / 2 : s * 1.6), labelOrigin: new google.maps.Point(s / 2, s + 9) }); if (!i) m.setLabel({ text: p.name, color: '#fff', fontSize: '16px', fontWeight: '700' }); } }); }
    for (const [k, ms] of others) if (!seen.has(k)) { ms.forEach(m => m.setMap(null)); others.delete(k); }
  }
  function setPins(list) { pins.forEach(p => p.setMap(null)); pins = []; for (const t of list) for (const m of [pano, gmap]) pins.push(new google.maps.Marker({ position: t.ll, map: m, title: t.title })); }
  return { on: !!key, ready: () => !!pano, start, peek, setPins, setFace, setPlayers, reach, heading: () => pano ? pano.getPov().heading : 0 };
})();
