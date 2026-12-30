// Builds the 3D village from map.json. Units are metres: x = east, z = south, origin = near the tower.
'use strict';
const World = (() => {
  const T = THREE;
  let map, scene, camera, renderer, snow, chevrons = [], roadGrid = new Map(), bGrid = new Map(), nodes = [], nodeAt = new Map();
  // The season is chosen before the page loads: SUMMER ? summer value : winter value.
  const SUMMER = document.body.classList.contains('summer');
  const SKY = SUMMER ? 0xe9d8b8 : 0x4c5a86, box = [];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cellKey = (a, b) => a + ',' + b;

  // Light adds up the way it does in real life only in linear colours. three.js turns every colour written as 0x...... into a linear one, and turns the picture back into screen colours.
  // It also divides light by pi. Undo that, so that a light of strength 1 shows a colour as it is.
  T.ShaderChunk.lights_lambert_pars_fragment = T.ShaderChunk.lights_lambert_pars_fragment.replaceAll('BRDF_Lambert( material.diffuseColor )', 'material.diffuseColor');
  // Film-like: colours stay as they are up to .7, and what is brighter fades softly to white instead of being cut off.
  T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', 'vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; vec3 over = max( color - .7, 0. ); return min( color, .7 ) + .3 * over / ( over + .3 ); }');

  // Shadows need a small push along the normal, or slanted roofs get stripes. Many faces here point inwards, so turn the normal towards the light first.
  const SUN = new T.Vector3(-300, SUMMER ? 220 : 300, 200).normalize();
  T.ShaderChunk.shadowmap_vertex = T.ShaderChunk.shadowmap_vertex.replace(/(vec3 shadowWorldNormal = [^;]+;)/, `$1 if ( dot( shadowWorldNormal, vec3( ${SUN.toArray().map(v => v.toFixed(5))} ) ) < 0. ) shadowWorldNormal = - shadowWorldNormal;`);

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
  // Makes every triangle of a ground layer face up, so that the light falls on the right side.
  function faceUp(s) { const { p, u } = s; for (let i = 0, k = 0; i < p.length; i += 9, k += 6) if ((p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]) < 0) { for (let n = 3; n < 6; n++) [p[i + n], p[i + n + 3]] = [p[i + n + 3], p[i + n]]; for (let n = 2; n < 4; n++) [u[k + n], u[k + n + 2]] = [u[k + n + 2], u[k + n]]; } return s; }
  // Grey patterns for the ground, drawn here instead of downloaded. They repeat without a seam. Middle grey leaves the colour of the layer as it is.
  function noise(n, cells, octaves, gain) {
    const o = new Float32Array(n * n); let amp = 1; for (let k = 0; k < octaves; k++, cells *= 2, amp *= gain) { const v = Float32Array.from({ length: cells * cells }, Math.random), s = t => t * t * (3 - 2 * t); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x / n * cells, Y = y / n * cells, i = X | 0, j = Y | 0, a = s(X - i), b = s(Y - j), i2 = (i + 1) % cells, j2 = (j + 1) % cells; o[y * n + x] += amp * ((v[j * cells + i] * (1 - a) + v[j * cells + i2] * a) * (1 - b) + (v[j2 * cells + i] * (1 - a) + v[j2 * cells + i2] * a) * b); } }
    let lo = 1e9, hi = -1e9; for (const v of o) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return o.map(v => (v - lo) / (hi - lo));
  }
  const greyTex = (n, f, after) => { const t = canvasTex(n, n, g => { const d = g.createImageData(n, n), v = f(); for (let i = 0; i < n * n; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v[i] * 255; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); after && after(g); }); t.colorSpace = T.NoColorSpace; t.anisotropy = 8; return t; };
  const stones = (nx, ny, shift, gap) => g => { const w = 512 / nx, h = 512 / ny; g.fillStyle = 'rgba(40,40,40,.85)'; g.fillRect(0, 0, 512, 512); for (let j = 0; j < ny; j++) { const o = j % 2 * shift * w; for (let i = 0; i < nx; i++) { const c = 105 + Math.random() * 55 | 0; g.fillStyle = `rgba(${c},${c},${c},.9)`; for (const x of [i * w + o, i * w + o - 512]) g.fillRect(x + gap / 2, j * h + gap / 2, w - gap, h - gap); } } };
  // Per kind: metres per repeat, strength of the pattern, strength of the large blotches, and how much snow lies on it in winter.
  const KIND = {
    field: [SUMMER ? 2.6 : 5, SUMMER ? .75 : .2, SUMMER ? .5 : .2, 0, () => SUMMER ? greyTex(256, () => noise(256, 32, 3, 1)) : greyTex(256, () => noise(256, 6, 5, .6))],
    tar: [1.7, .5, .3, .45, () => greyTex(256, () => noise(256, 64, 2, 1.2))],
    brick: [1.6, .9, .35, .6, () => greyTex(512, () => noise(512, 64, 3, 1), stones(8, 16, .5, 5))],
    slab: [1.8, .6, .3, .8, () => greyTex(512, () => noise(512, 64, 3, 1), stones(6, 6, .5, 5))],
    dirt: [2.4, .7, .5, .7, () => greyTex(256, () => noise(256, 16, 4, .8))],
    water: [9, .12, .4, 0, () => greyTex(256, () => noise(256, 8, 3, .6))]
  }, kindTex = {}, clock = { value: 0 }, eye = { value: new T.Vector3() }; let cloud;
  // Layers of the same kind go into one mesh, each with its own colour. Later ones lie on top.
  const join = list => { const o = new Soup(); for (const [s, hex] of list) { const { r, g, b } = col(hex); for (const v of s.p) o.p.push(v); for (const v of s.u) o.u.push(v); for (let i = 0; i < s.p.length; i += 3) o.c.push(r, g, b); } return o; };
  function land(soup, color, kind, opts = {}) {
    const [size, grain, blot, snowy, make] = KIND[kind], map = kindTex[kind] ||= make(); map.repeat.set(1 / size, 1 / size); cloud ||= greyTex(256, () => noise(256, 4, 4, .55));
    const wet = kind === 'water', mat = new T.MeshLambertMaterial({ color, map, vertexColors: true, depthWrite: false, ...opts }), extra = { clock, eye, low: { value: col(SKY) }, high: { value: col(SUMMER ? 0x4f8fc4 : 0x141c40) }, shine: { value: col(SUMMER ? 0xfff0c8 : 0xb9c8ff) }, cloud: { value: cloud }, look: { value: new T.Vector3(grain, blot, SUMMER ? 0 : snowy) }, snowC: { value: col(0xc3cfe4) } };
    mat.onBeforeCompile = s => { Object.assign(s.uniforms, extra); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround; uniform sampler2D cloud; uniform vec3 look, snowC;').replace('#include <color_fragment>', '').replace('#include <map_fragment>', `diffuseColor.rgb *= vColor.rgb; float grain = texture2D( map, vMapUv ).g, blot = texture2D( cloud, vGround / 67. ).g * .6 + texture2D( cloud, vGround.yx / 15.3 ).g * .4;
        diffuseColor.rgb *= ( 1. + ( grain - .5 ) * look.x ) * ( 1. + ( blot - .5 ) * look.y ); diffuseColor.rgb = mix( diffuseColor.rgb, snowC, smoothstep( .6, .74, blot + ( grain - .5 ) * .3 ) * look.z );`);
      // Water mirrors the sky, more so towards the horizon, with small waves that drift and a glitter under the sun or moon.
      if (wet) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float clock; uniform vec3 low, high, shine; float wave( vec2 q ) { return texture2D( map, q / 7.3 + clock * vec2( .021, .013 ) ).g + .6 * texture2D( map, q.yx / 3.1 - clock * vec2( .017, .031 ) ).g; }`).replace('#include <map_pars_fragment>', '').replace('uniform float clock;', 'uniform sampler2D map; uniform vec3 eye; uniform float clock;').replace('#include <tonemapping_fragment>', `
        vec3 look3 = eye - vec3( vGround.x, 0., vGround.y ); float far = length( look3 ), w0 = wave( vGround ), calm = 1.1 / ( 1. + far * .025 ); look3 /= far;
        vec3 up3 = normalize( vec3( ( w0 - wave( vGround + vec2( .25, 0. ) ) ) * calm, 1., ( w0 - wave( vGround + vec2( 0., .25 ) ) ) * calm ) ), back = reflect( - look3, up3 ); back.y = abs( back.y );
        float mirror = .04 + .96 * pow( 1. - max( dot( up3, look3 ), 0. ), 5. );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( low, high, sqrt( back.y ) ), mirror * .85 ) + shine * pow( max( dot( back, vec3( ${SUN.toArray().map(v => v.toFixed(5))} ) ), 0. ), 240. ) * 1.4;
        #include <tonemapping_fragment>`); }; mat.customProgramCacheKey = () => wet ? 'water' : 'land';
    const m = new T.Mesh(faceUp(soup).geo(), mat); m.userData.ground = true; m.renderOrder = order++; m.frustumCulled = false; scene.add(m); return m;
  }
  function polySoup(list) { const s = new Soup(); for (const { o, i = [] } of list) { const c = pts(o).map(q => new T.Vector2(...q)), h = i.map(k => pts(k).map(q => new T.Vector2(...q))); if (T.ShapeUtils.isClockWise(c)) c.reverse(); h.forEach(k => { if (!T.ShapeUtils.isClockWise(k)) k.reverse(); }); const F = T.ShapeUtils.triangulateShape(c, h), all = c.concat(...h); /* only now: triangulateShape removes double end points */ for (const f of F) s.tri(...f.map(n => [all[n].x, 0, all[n].y]), WHITE, ...f.map(n => [all[n].x, all[n].y])); } return s; }
  // A strip along a line. The uvs are metres across and along it, so that stones follow the street. First the round joints, then the straight parts over them.
  function ribbon(s, p, w) {
    const part = []; let run = 0; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz) || 1; part.push([dx / L, dz / L, run, L]); run += L; }
    for (let i = 0; i < p.length; i += 2) {
      const [ux, uz, at] = part[Math.min(i / 2, part.length - 1)] || [1, 0, 0], P = t => { const x = Math.cos(t) * w / 2, z = Math.sin(t) * w / 2; return [[p[i] + x, 0, p[i + 1] + z], [z * ux - x * uz, at + x * ux + z * uz]]; };
      for (let k = 0; k < 8; k++) { const [a, ua] = P(k * Math.PI / 4), [b, ub] = P((k + 1) * Math.PI / 4); s.tri([p[i], 0, p[i + 1]], a, b, WHITE, [0, at], ua, ub); }
    }
    part.forEach(([ux, uz, at, L], k) => { const i = k * 2, h = w / 2, nx = -uz * h, nz = ux * h; s.quad([p[i] + nx, 0, p[i + 1] + nz], [p[i + 2] + nx, 0, p[i + 3] + nz], [p[i + 2] - nx, 0, p[i + 3] - nz], [p[i] - nx, 0, p[i + 1] - nz], WHITE, [[h, at], [h, at + L], [-h, at + L], [-h, at]]); });
  }
  function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.colorSpace = T.SRGBColorSpace; return t; }

  // Wall texture: 8 bays of 3.2 m wide, 4 rows of 2.9 m. From the bottom: ground floor, upper floor, plain wall, ground floor with garages and wide windows.
  // Drawn twice: colour and glow. The glow picture is see-through where the wall is brick; only there the wall takes the colour of the house, so frames stay white.
  const ROWS = 4, COARSE = matchMedia('(pointer: coarse)').matches;
  function wallTextures() {
    const S = 256, k = COARSE ? .5 : 1, W = S * 8, H = S * ROWS, lit = Array.from({ length: 32 }, (_, i) => rnd() < (SUMMER ? .1 : i < 8 ? .4 : .58));
    const draw = glow => g => {
      g.scale(k, k); if (glow) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, W, H); } else {
        g.fillStyle = '#d8d2cb'; g.fillRect(0, 0, W, H); for (let y = 0, j = 0; y < H; y += 5.12, j++) for (let x = j % 2 * -8.5; x < W; x += 17) { const v = 178 + Math.random() * 58 | 0, d = Math.random() < .06 ? 45 : 0; g.fillStyle = `rgb(${v - d},${v - 7 - d},${v - 10 - d})`; g.fillRect(x, y, 16, 4.2); }
      }
      const R = (c, x, y, w, h, l = '#000') => { g.fillStyle = glow === 2 ? '#000' : glow ? l : c; g.fillRect(x, y, w, h); }, shadow = (x, y, w, h, a = .45) => { if (glow) return; const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, `rgba(10,8,16,${a})`); l.addColorStop(1, 'rgba(10,8,16,0)'); g.fillStyle = l; g.fillRect(x, y, w, h); };
      const lintel = (x, y, w) => { if (glow) return; for (let i = 0; i < w; i += 5.2) { const v = 150 + Math.random() * 45 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 10})`; g.fillRect(x + i, y, 4.3, 16); } };
      const pane = (x, y, w, h, on, kind) => {
        const l = g.createLinearGradient(x, y, x + w * .25, y + h); (on ? glow ? ['#ffcf80', '#cf7f34'] : ['#c9a878', '#a9834f'] : glow ? ['#04060a', '#080a10'] : SUMMER ? ['#7f9db4', '#26313b'] : ['#3a4668', '#161c2c']).forEach((c, i) => l.addColorStop(i, c)); g.fillStyle = glow === 2 ? '#fff' : l; g.fillRect(x, y, w, h); if (glow === 2) return;
        if (on) { const c = glow ? '#ffe2b0' : '#efe6d6'; for (const q of [x, x + w - w * .13]) R(c, q, y, w * .13, h, c); if (!glow) { g.fillStyle = 'rgba(90,60,30,.35)'; for (let i = 0; i < 3; i++) { g.fillRect(x + 3 + i * 5, y, 1.5, h); g.fillRect(x + w - 5 - i * 5, y, 1.5, h); } } }
        else if (!glow) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = 'rgba(210,225,245,.1)'; g.beginPath(); g.moveTo(x + w * .3, y); g.lineTo(x + w * .62, y); g.lineTo(x + w * .3, y + h); g.lineTo(x - w * .02, y + h); g.fill(); g.restore(); R('#d8d4cc', x, y, w * .1, h); R('#d8d4cc', x + w * .9, y, w * .1, h); }
        const sill = y + h, dark = (c, d) => on ? d : c;
        if (kind === 1 && !SUMMER && on) { const m = x + w / 2; g.fillStyle = glow ? '#143018' : '#1f4a33'; for (const [a, b, q] of [[.18, .5, .17], [.36, .74, .25], [.55, 1, .34]]) { g.beginPath(); g.moveTo(m, y + h * a); g.lineTo(m + w * q, y + h * b); g.lineTo(m - w * q, y + h * b); g.fill(); } g.fillStyle = '#fff0b8'; for (let i = 0; i < 16; i++) { const t = .3 + i / 16 * .65; g.fillRect(m + Math.sin(i * 2.4) * w * .3 * t, y + h * t, 3, 3); } }
        else if (kind === 2) for (const q of [.3, .5, .7]) { R(dark('#e4e0d6', '#5a4632'), x + w * q - 5, sill - 12, 10, 12, on ? '#5a3a1c' : '#020203'); g.fillStyle = glow ? on ? '#2a3a18' : '#020302' : '#4d7a45'; g.beginPath(); g.ellipse(x + w * q, sill - 20, 8, 12, 0, 0, 7); g.fill(); }
        else if (kind === 3 && on) { R('#e8c890', x + w * .62, y + h * .55, 3, h * .45, '#6a4520'); g.fillStyle = glow ? '#fff2cf' : '#fff0cc'; g.beginPath(); g.moveTo(x + w * .55, y + h * .55); g.lineTo(x + w * .72, y + h * .55); g.lineTo(x + w * .68, y + h * .36); g.lineTo(x + w * .59, y + h * .36); g.fill(); }
      };
      const windowAt = (x, y, w, h, on, kind, split, frame = '#f2f0ea') => {
        lintel(x - 8, y - 23, w + 16); R(frame, x - 7, y - 7, w + 14, h + 14); pane(x, y, w, h, on, kind);
        for (let i = 1; i < split; i++) R(frame, x + w * i / split - 3, y, 6, h, '#1c120a'); if (split > 1 && kind !== 1) R(frame, x, y + h * .24, w, 5, '#1c120a'); shadow(x - 7, y - 7, w + 14, 15, .6); if (!glow) { g.fillStyle = 'rgba(10,8,16,.28)'; g.fillRect(x - 7, y - 7, 5, h + 14); }
        R('#c9cdd2', x - 13, y + h + 6, w + 26, 8); if (!SUMMER) R('#f4f8ff', x - 13, y + h + 3, w + 26, 4); shadow(x - 12, y + h + 14, w + 24, 11);
      };
      const door = (x, y, c, on, side) => { const w = 78, h = 186; lintel(x - 8, y - 48, w + 16 + (side ? 40 : 0)); R('#f2f0ea', x - 8, y - 32, w + 16 + (side ? 40 : 0), h + 34); R(c, x, y, w, h); if (!glow) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2.5; for (const [a, b, q, r] of [[10, 78, 25, 44], [43, 78, 25, 44], [10, 132, 25, 42], [43, 132, 25, 42]]) g.strokeRect(x + a, y + b, q, r); } pane(x + 14, y + 14, w - 28, 48, on, 0); pane(x, y - 25, w, 19, on, 0); if (side) pane(x + w + 8, y, 26, h, on, 0); R('#d9c27a', x + w - 11, y + 92, 5, 14); R('#c7bf9a', x + w * .5 - 13, y + 68, 26, 5);
        if (!SUMMER && !glow) { g.strokeStyle = '#3d7a4c'; g.lineWidth = 9; g.beginPath(); g.arc(x + w / 2, y + 42, 17, 0, 7); g.stroke(); g.fillStyle = '#c23a30'; for (let i = 0; i < 6; i++) g.fillRect(x + w / 2 + Math.cos(i) * 17 - 2, y + 42 + Math.sin(i) * 17 - 2, 5, 5); } shadow(x - 8, y - 32, w + 16, 14, .6); R('#8f8d88', x - 14, y + h - 4, w + 28, 8); };
      const doors = ['#24483b', '#2d3d5c', '#6e2a26', '#4a4d52'];
      for (let b = 0; b < 8; b++) {
        const x = b * S, up = S * 2, low = S * 3, L = lit[b], G = lit[8 + b], M = lit[16 + b]; // rows on the picture run from the top: garages, plain, upper, ground
        b % 4 === 3 ? windowAt(x + 92, up + 74, 72, 104, L, 0, 1) : windowAt(x + 62, up + 66, 132, 116, L, b % 3 ? 0 : 3, 2);
        b % 4 === 1 ? door(x + 74, low + 68, doors[b >> 2], true, b > 4) : b % 4 === 3 ? windowAt(x + 78, low + 62, 100, 122, G, 2, 1) : windowAt(x + 40, low + 58, 176, 134, G, [1, 0, 2, 0, 3, 0, 1][b], b % 3 ? 2 : 3);
        if (b % 4 === 1) door(x + 60, 68, doors[2 + (b >> 2)], true, true); else if (b % 4 === 2) { R('#e8e6e0', x + 18, 50, 220, 206); for (let i = 0; i < 6; i++) { R(b > 4 ? '#5d6670' : '#d7d5cf', x + 26, 58 + i * 33, 204, 30); if (!glow) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + 26, 86 + i * 33, 204, 2.5); } } shadow(x + 18, 50, 220, 18, .55); } else windowAt(x + 24, 52, 208, 150, M, b === 0 ? 1 : 2, 3, '#4b5058');
      }
      if (!glow) for (const y of [S, H]) { g.fillStyle = 'rgba(50,46,50,.5)'; g.fillRect(0, y - 20, W, 20); const l = g.createLinearGradient(0, y - 90, 0, y); l.addColorStop(0, 'rgba(20,16,24,0)'); l.addColorStop(1, 'rgba(20,16,24,.34)'); g.fillStyle = l; g.fillRect(0, y - 90, W, 90); }
    };
    return [draw(false), draw(true), draw(2)].map(f => { const t = canvasTex(W * k, H * k, f); t.anisotropy = 8; return t; });
  }
  // Roof tiles: rows of rounded pantiles, .3 m each. The first pixel is plain, for flat roofs and snow.
  const tileTex = () => { const t = canvasTex(256, 256, g => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = .86 + Math.random() * .14, l = g.createLinearGradient(i * 64, 0, i * 64 + 64, 0); [[0, .5], [.12, .72], [.45, 1], [.8, .78], [1, .5]].forEach(([p, c]) => { const q = 255 * c * v | 0; l.addColorStop(p, `rgb(${q},${q},${q})`); }); g.fillStyle = l; g.fillRect(i * 64, j * 64, 64, 64); const d = g.createLinearGradient(0, j * 64 + 44, 0, j * 64 + 64); d.addColorStop(0, 'rgba(255,255,255,.12)'); d.addColorStop(.7, 'rgba(255,255,255,.12)'); d.addColorStop(.75, 'rgba(0,0,0,.6)'); d.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = d; g.fillRect(i * 64, j * 64 + 44, 64, 20); } g.fillStyle = '#f0f0f0'; g.fillRect(0, 252, 4, 4); }); t.anisotropy = 8; return t; };

  // A house with measured roof planes (tools/build-roofs.js). Walls go up to the edges of the planes; the edges get gutters and white boards.
  function measured(b, c, walls, roofs, look, trim, pots) {
    const P = b.r.map(rings => rings.map(r => { const o = []; for (let i = 0; i < r.length; i += 3) o.push([r[i] / 100, r[i + 1] / 100, r[i + 2] / 100]); return o; })), key = p => Math.round(p[0] * 8) + ',' + Math.round(p[1] * 8), edges = new Map(), white = col(SUMMER ? 0xe9e6de : 0xd5dbe6), off = Math.floor(rnd() * 8), modern = rnd() < (b.y > 1965 ? .45 : .1);
    for (const rings of P) for (const r of rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; edges.set(key(p) + '|' + key(q), [p, q]); });
    const V = (p, y) => [p[0], y, p[1]], row = (r, u, v) => [u / 8, (r + .004 + v * .992) / ROWS]; let ridge = null;
    const plain = (p, q, y0, y1, z0, z1, L) => { // brick without windows, from y0 (at p) and z0 (at q) up to y1 and z1
      // Cut into layers of one texture row. Each layer is the piece of the wall between two heights; points are [part of the length, height].
      const cutAt = (w, y, keep) => { const o = []; w.forEach((A, i) => { const B = w[(i + 1) % w.length], a = (A[1] - y) * keep >= 0, b = (B[1] - y) * keep >= 0; if (a) o.push(A); if (a !== b) { const t = (y - A[1]) / (B[1] - A[1]); o.push([A[0] + (B[0] - A[0]) * t, y]); } }); return o; };
      const lo = Math.min(y0, z0), hi = Math.max(y1, z1); for (let a = lo; a < hi - .01; a += 2.9) { const w = cutAt(cutAt([[0, y0], [1, z0], [1, z1], [0, y1]], a, 1), a + 2.9, -1), at = ([t, y]) => [p[0] + (q[0] - p[0]) * t, y, p[1] + (q[1] - p[1]) * t], uv = ([t, y]) => row(2, off + L / 3.2 * t, (y - a) / 2.9); for (let k = 1; k + 1 < w.length; k++) walls.tri(at(w[0]), at(w[k]), at(w[k + 1]), c, uv(w[0]), uv(w[k]), uv(w[k + 1])); }
    };
    for (const rings of P) {
      const all = rings.flat(), F = T.ShapeUtils.triangulateShape(rings[0].map(p => new T.Vector2(p[0], p[1])), rings.slice(1).map(r => r.map(p => new T.Vector2(p[0], p[1]))));
      // Which way the plane goes down, from its biggest triangle.
      let nx = 0, ny = 1, nz = 0, big = 0; for (const [i, j, k] of F) { const A = all[i], B = all[j], C = all[k], ux = B[0] - A[0], uy = B[2] - A[2], uz = B[1] - A[1], vx = C[0] - A[0], vy = C[2] - A[2], vz = C[1] - A[1], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); if (l > big) { big = l; const s = (y < 0 ? -1 : 1) / l; nx = x * s; ny = y * s; nz = z * s; } }
      const h = Math.hypot(nx, nz), sloped = h > .12, dx = sloped ? nx / h : 0, dz = sloped ? nz / h : 0, tan = sloped ? h / Math.max(ny, .15) : 0, tiles = sloped && look.tiles(dx, dz), C = !sloped ? look.flat : tiles || look.snow, uv = p => tiles ? [(p[0] * -dz + p[1] * dx) / 1.2, -(p[0] * dx + p[1] * dz) / Math.max(ny, .3) / 1.2] : [.004, .004];
      for (const f of F) { const t = f.map(n => all[n]), up = (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) < 0; if (up) t.reverse(); roofs.tri(...t.map(p => V(p, p[2])), C, ...t.map(uv)); }
      rings.forEach((r, ri) => {
        let turn = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; turn += p[0] * q[1] - q[0] * p[1]; }); if (ri) turn = -turn;
        r.forEach((p, i) => {
          const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .05) return; const other = edges.get(key(q) + '|' + key(p));
          if (Math.abs(p[2] - q[2]) < .25 && L > 1.2 && (!ridge || p[2] > ridge[0][2] + .2) && sloped) ridge = [p, q, L];
          if (other) { const [oq, op] = other; if (p[2] + q[2] - op[2] - oq[2] > .3) plain(p, q, Math.min(op[2], p[2]), p[2], Math.min(oq[2], q[2]), q[2], L); return; }
          const s = Math.sign(turn) || 1, ox = (q[1] - p[1]) / L * s, oz = -(q[0] - p[0]) / L * s, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, m = Math.min(p[2], q[2]), top = Math.max(p[2], q[2]), joined = hitsBuilding(mx + ox * .35, mz + oz * .35, 0);
          if (joined || L < 1.5 || m < 2) plain(p, q, 0, p[2], 0, q[2], L); else {
            const n = Math.max(1, Math.floor((m + .55) / 2.75)), fh = Math.min(m / n, 3.3), bays = Math.max(1, Math.round(L / 3.2)); if (look.barn) plain(p, q, 0, p[2], 0, q[2], L); else { (b.fronts ||= []).push({ p, q, L, ox, oz, bays, off }); for (let k = 0; k < n; k++) { const w = k ? 1 : modern ? 3 : 0; walls.quad(V(p, k * fh), V(q, k * fh), V(q, (k + 1) * fh), V(p, (k + 1) * fh), c, [row(w, off, 0), row(w, off + bays, 0), row(w, off + bays, 1), row(w, off, 1)]); } if (top - n * fh > .03) plain(p, q, n * fh, p[2], n * fh, q[2], L); }
          }
          if (joined || !sloped || L < .8 || L > 60) return; const down = ox * dx + oz * dz, O = (v, d, y) => [v[0] + ox * d, y, v[1] + oz * d], Z = [.004, .004], u4 = [Z, Z, Z, Z];
          if (down > .8) { const d = .3, y = tan * d; trim.quad(V(p, p[2]), O(p, d, p[2] - y), O(q, d, q[2] - y), V(q, q[2]), C, tiles ? [uv(p), uv([p[0] + ox * d, p[1] + oz * d]), uv([q[0] + ox * d, q[1] + oz * d]), uv(q)] : u4); trim.quad(O(p, d, p[2] - y - .2), O(q, d, q[2] - y - .2), O(q, d, q[2] - y + .02), O(p, d, p[2] - y + .02), white, u4); trim.quad(V(p, p[2] - y - .2), V(q, q[2] - y - .2), O(q, d, q[2] - y - .2), O(p, d, p[2] - y - .2), white, u4); }
          else if (Math.abs(p[2] - q[2]) > .4) { const d = .07; trim.quad(O(p, d, p[2] - .24), O(q, d, q[2] - .24), O(q, d, q[2] + .04), O(p, d, p[2] + .04), white, u4); trim.quad(V(p, p[2] + .03), O(p, d, p[2] + .04), O(q, d, q[2] + .04), V(q, q[2] + .03), white, u4); }
        });
      });
    }
    if (ridge && !look.barn && !(b.y > 2008) && rnd() < .75) { const [p, q, L] = ridge, f = rnd() < .5 ? .2 : .8; if (Math.abs(Math.sin(p[0] * 12.9 + p[1] * 78.2) * 437.58) % 1 < .45) pots.push([p[0] + (q[0] - p[0]) * f, p[2] + 1, p[1] + (q[1] - p[1]) * f]); const x = p[0] + (q[0] - p[0]) * f, z = p[1] + (q[1] - p[1]) * f, ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, y = p[2], at = (a, d, h) => [x + ux * a - uz * d, h, z + uz * a + ux * d], K = [[-.4, -.28], [.4, -.28], [.4, .28], [-.4, .28]]; K.forEach((e, i) => { const g = K[(i + 1) % 4]; walls.quad(at(...e, y - .8), at(...g, y - .8), at(...g, y + .95), at(...e, y + .95), c, [row(2, off, 0), row(2, off + .25, 0), row(2, off + .25, .6), row(2, off, .6)]); }); roofs.quad(...K.map(e => at(e[0] * 1.15, e[1] * 1.2, y + .97)), SUMMER ? col(0x77736e) : look.snow); }
  }

  let wallMat, roofMat, shadeTex; function buildings(list) {
    const walls = new Soup(), roofs = new Soup(), trim = new Soup(), pots = [], shade = new Soup(); const mark = b => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); } for (let i = Math.floor(x0 / 20 - .1); i <= Math.floor(x1 / 20 + .1); i++) for (let j = Math.floor(z0 / 20 - .1); j <= Math.floor(z1 / 20 + .1); j++) { const k = cellKey(i, j); (bGrid.get(k) || bGrid.set(k, []).get(k)).push(b); } }; list.forEach(mark);
    const bricks = [0xa5523f, 0x94483a, 0xb0654b, 0x8a4a40, 0xb98a6a, 0xd9d2c6, 0x7d4038].map(col), tiles = (SUMMER ? [0xb0583c, 0x94503e, 0x6a6f7c] : [0x6f7890, 0x8d5148, 0x5d6478]).map(col), snowC = col(SUMMER ? 0x8b8b8c : 0xe9eff8), barn = col(0x8b8f98);
    for (const b of list) {
      let p = b.p; if (area(p) < 0) { p = []; for (let i = b.p.length - 2; i >= 0; i -= 2) p.push(b.p[i], b.p[i + 1]); }
      const A = Math.abs(area(p));
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
      if (b.n === 'Sint-Janstoren') { tower((x0 + x1) / 2, (z0 + z1) / 2, p); continue; }
      const small = A < 38, big = A > 420, storeys = b.h ? Math.max(1, Math.round(b.h / 3)) : small ? 1 : b.n === 'Duvelshof' ? 3 : big ? 2 : rnd() < .55 ? 2 : 1;
      const fh = small ? 2.5 : 2.9, H = Math.min(storeys, 5) * fh, c = big && !b.n ? barn : bricks[Math.floor(rnd() * bricks.length)], off = Math.floor(rnd() * 8);
      if (!b.r) for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]), bays = Math.max(1, Math.round(L / 3.2));
        for (let s = 0; s < Math.min(storeys, 5); s++) { const row = small || L < 2 || (big && !b.n) ? 2 : s ? 1 : 0, u0 = off / 8, u1 = (off + bays) / 8, v0 = row / ROWS + .002, v1 = (row + 1) / ROWS - .002; walls.quad([p[i], s * fh, p[i + 1]], [p[j], s * fh, p[j + 1]], [p[j], (s + 1) * fh, p[j + 1]], [p[i], (s + 1) * fh, p[i + 1]], c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
      }
      // A soft dark edge on the ground around the house, where little light comes. Without it a house seems to float.
      { const n = p.length / 2, q = pts(p), N = q.map(([x, z], i) => { const [x2, z2] = q[(i + 1) % n], L = Math.hypot(x2 - x, z2 - z) || 1; return [(z2 - z) / L, (x - x2) / L]; }), out = q.map(([x, z], i) => { const a = N[(i + n - 1) % n], b = N[i], k = 1.3 / Math.max(.5, 1 + a[0] * b[0] + a[1] * b[1]); return [x + (a[0] + b[0]) * k, 0, z + (a[1] + b[1]) * k]; }); q.forEach(([x, z], i) => { const j = (i + 1) % n; shade.quad([x, 0, z], [q[j][0], 0, q[j][1]], out[j], out[i], WHITE, [[0, 1], [0, 1], [0, 0], [0, 0]]); }); }
      if (b.r) { // colours by age: dark red before the war, yellow and brown in the sixties and seventies, all sorts later
        const Y = b.y || 1975, pal = Y < 1945 ? [0x8a4336, 0x7d3f35, 0x96503f, 0xe4ded2] : Y < 1985 ? [0xa9805e, 0x9a5a45, 0xb58e68, 0x8d5a48, 0xa36a50] : [0x9a4f3e, 0x7b4a42, 0xc2b49e, 0x6a5d58, 0xb0705a], tone = tiles[Math.floor(rnd() * 3)], bare = !SUMMER && rnd() < .5;
        measured(b, big && !b.n ? barn : col(pal[Math.floor(rnd() * pal.length)]), walls, roofs, { barn: big && !b.n && Y > 1950, snow: snowC, flat: snowC, tiles: (dx, dz) => SUMMER || (bare && dx * SUN.x + dz * SUN.z > .15) ? tone : null }, trim, pots); continue;
      }
      // Oriented bounding box, aligned with the longest wall, decides if a pitched roof fits.
      let li = 0, best = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); if (L > best) { best = L; li = i; } }
      const lj = (li + 2) % p.length; let ux = (p[lj] - p[li]) / best, uz = (p[lj + 1] - p[li + 1]) / best, a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (let i = 0; i < p.length; i += 2) { const a = p[i] * ux + p[i + 1] * uz, d = -p[i] * uz + p[i + 1] * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      const at = (a, d, y) => [a * ux - d * uz, y, a * uz + d * ux];
      if (A / ((a1 - a0) * (b1 - b0)) > .66 && !small) {
        const half = (b1 - b0) / 2, mid = (b0 + b1) / 2, R = H + Math.min(half * (big ? .35 : .85), b.n ? 9 : 5), o = .35, tc = rnd() < .6 && !SUMMER ? snowC : tiles[Math.floor(rnd() * 3)];
        roofs.quad(at(a0 - o, b0 - o, H - .2), at(a1 + o, b0 - o, H - .2), at(a1 + o, mid, R), at(a0 - o, mid, R), tc); roofs.quad(at(a1 + o, b1 + o, H - .2), at(a0 - o, b1 + o, H - .2), at(a0 - o, mid, R), at(a1 + o, mid, R), SUMMER ? tc : snowC);
        const uv = [[.02, .51], [.3, .51], [.16, .74]]; walls.tri(at(a0, b0, H), at(a0, b1, H), at(a0, mid, R), c, ...uv); walls.tri(at(a1, b0, H), at(a1, b1, H), at(a1, mid, R), c, ...uv);
        if (!big && rnd() < .6) { const ca = a0 + (a1 - a0) * (.2 + rnd() * .6), q = .4; for (const [e, f, g, h] of [[-q, -q, q, -q], [q, -q, q, q], [q, q, -q, q], [-q, q, -q, -q]]) roofs.quad(at(ca + e, mid + f, R - 1), at(ca + g, mid + h, R - 1), at(ca + g, mid + h, R + .9), at(ca + e, mid + f, R + .9), bricks[0]); }
      } else { const v = pts(p).map(q => new T.Vector2(...q)); for (const f of T.ShapeUtils.triangulateShape(v, [])) roofs.tri(...f.map(n => [v[n].x, H, v[n].y]), snowC); }
    }
    if (!wallMat) { const [m, e, glassMap] = wallTextures(); glass.value = glassMap; wallMat = new T.MeshLambertMaterial({ map: m, vertexColors: true, side: T.DoubleSide, emissive: SUMMER ? 0x333333 : 0xffffff, emissiveMap: e }); roofMat = new T.MeshLambertMaterial({ vertexColors: true, map: tileTex(), side: T.DoubleSide });
      wallMat.onBeforeCompile = s => { glassy(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix( vColor.rgb, vec3( 1. ), smoothstep( .6, .9, texture2D( emissiveMap, vEmissiveMapUv ).a ) );'); }; }
    shadeTex ||= canvasTex(4, 64, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(0,0,0,.5)'); l.addColorStop(.35, 'rgba(0,0,0,.2)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); }); shadeTex.wrapT = T.ClampToEdgeWrapping;
    if (shade.p.length) flat(shade, 0x000000, { map: shadeTex, transparent: true }).frustumCulled = true;
    if (walls.p.length) scene.add(new T.Mesh(walls.geo(), wallMat)); if (roofs.p.length) scene.add(new T.Mesh(roofs.geo(), roofMat)); let trims = null; if (trim.p.length) scene.add(trims = new T.Mesh(trim.geo(), roofMat)); return { trims, pots };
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
    let s = seedv; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, soup = new Soup(), bark = col(SUMMER ? 0x6b5140 : 0x4f454c), frost = col(SUMMER ? 0x7a6248 : 0xdfe6f2), ends = [];
    const grow = (o, d, len, rad, lv) => {
      const e = o.clone().addScaledVector(d, len), a = new T.Vector3(1, 0, 0).cross(d); if (a.lengthSq() < .01) a.set(0, 0, 1); a.normalize(); const b = d.clone().cross(a), n = lv === levels ? 6 : 3, P = (c, q, i) => { const t = i / n * Math.PI * 2, v = c.clone().addScaledVector(a, Math.cos(t) * q).addScaledVector(b, Math.sin(t) * q); return [v.x, v.y, v.z]; };
      for (let i = 0; i < n; i++) soup.quad(P(o, rad, i), P(o, rad, i + 1), P(e, rad * .62, i + 1), P(e, rad * .62, i), lv < 2 ? frost : bark);
      if (!lv) ends.push(e);
      if (lv) for (let i = 0, k = 3; i < k; i++) { const t = (i + r() * .6) / k * Math.PI * 2, nd = d.clone().multiplyScalar(.75).addScaledVector(a, Math.cos(t) * spread).addScaledVector(b, Math.sin(t) * spread).add(new T.Vector3(0, .12, 0)).normalize(); grow(e.clone().addScaledVector(d, -len * r() * .25), nd, len * (.62 + r() * .2), rad * .55, lv - 1); }
    };
    grow(new T.Vector3(), new T.Vector3(0, 1, 0), 1, .07, levels); const g = soup.geo(); g.ends = ends; return g;
  }
  // Leaves in summer, frosted twigs in winter: small flat pictures around the end of every branch. Their light comes from outside the crown, which makes it look round.
  function crownGeo(ends, q) {
    const p = [], n = [], u = [], c = []; let s = 99; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, mid = ends.reduce((a, e) => a.add(e), new T.Vector3()).divideScalar(ends.length); mid.y -= .3; const a = new T.Vector3(), b = new T.Vector3(), o = new T.Vector3(), v = new T.Vector3(), tint = new T.Color();
    for (const e of ends) for (let k = 0; k < (SUMMER ? 3 : 2); k++) { const t = r() * 3.14 + k * 1.05, z = q * (.8 + r() * .5), w = .55 + r() * .45; a.set(Math.cos(t), (r() - .5) * .7, Math.sin(t)).normalize().multiplyScalar(z); b.set((r() - .5) * .9, 1, (r() - .5) * .9).normalize().multiplyScalar(z * .85); SUMMER ? tint.setRGB(w * (.8 + r() * .35), w, w * .85) : tint.setScalar(.75 + w * .5); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { v.copy(e).addScaledVector(a, i).addScaledVector(b, j + (SUMMER ? 0 : .5)); o.copy(v).sub(mid).normalize(); p.push(v.x, v.y, v.z); n.push(o.x, o.y, o.z); u.push((i + 1) / 2, (j + 1) / 2); c.push(tint.r, tint.g, tint.b); } }
    const g = new T.BufferGeometry(); for (const [k, l, m] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['color', c, 3]]) g.setAttribute(k, new T.Float32BufferAttribute(l, m)); return g;
  }
  // For trees far away: only some of the pictures, a bit larger.
  function thin(geo) {
    const g = new T.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color']) { const a = geo.attributes[k], z = a.itemSize, o = []; for (let i = 0; i + 6 <= a.count; i += 18) { const part = Array.from(a.array.slice(i * z, (i + 6) * z)); if (k === 'position') for (let n = 0; n < 3; n++) { let m = 0; for (let v = n; v < 18; v += 3) m += part[v] / 6; for (let v = n; v < 18; v += 3) part[v] = m + (part[v] - m) * 1.45; } o.push(...part); } g.setAttribute(k, new T.Float32BufferAttribute(o, z)); } return g;
  }
  let crownMat, crownShade; function crownMats() {
    const t = canvasTex(256, 256, g => {
      if (SUMMER) for (let i = 0; i < 330; i++) { const a = Math.random() * 7, r = Math.sqrt(Math.random()) * 108, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, v = Math.random(); g.save(); g.translate(x, y); g.rotate(Math.random() * 7); g.fillStyle = `rgb(${70 + v * 55 | 0},${112 + v * 62 | 0},${42 + v * 30 | 0})`; g.beginPath(); g.ellipse(0, 0, 11, 6.5, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(25,50,15,.5)'; g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.stroke(); g.restore(); }
      else { const twig = (x, y, a, l, w) => { if (l < 15) return; const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; for (const [c, d, k] of [['#5a4e52', 0, 1], ['#eef3fb', -w * .45, .7]]) { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.moveTo(x, y + d); g.lineTo(x2, y2 + d); g.stroke(); } for (const s of [-1, 1]) twig(x + (x2 - x) * (.5 + Math.random() * .3), y + (y2 - y) * .65, a + s * (.45 + Math.random() * .35), l * .66, w * .75); twig(x2, y2, a + (Math.random() - .5) * .5, l * .72, w * .8); }; g.lineCap = 'round'; for (const a of [-1.57, -2.25, -.9]) twig(128, 246, a, 74, 5); }
    });
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping; crownMat = new T.MeshLambertMaterial({ map: t, vertexColors: true, alphaTest: SUMMER ? .4 : .5, side: T.DoubleSide }); crownShade = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: t, alphaTest: .4 });
    crownMat.onBeforeCompile = s => { s.uniforms.clock = clock; s.fragmentShader = '#undef DOUBLE_SIDED\n' + s.fragmentShader; /* both sides get the same light */ s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float clock;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float sway = position.x * 2.; \n#ifdef USE_INSTANCING\n sway += instanceMatrix[3].x * .21 + instanceMatrix[3].z * .17; \n#endif\n transformed.xz += vec2( sin( clock * 1.1 + sway ), cos( clock * .9 + sway + position.y * 3. ) ) * .022 * position.y;`); };
  }
  const bucket = new Map(), inBucket = (x, z) => { const k = tileKey(x, z); return bucket.get(k) || bucket.set(k, { trees: [], lamps: [] }).get(k); };
  let treeMat, treeGeo, crown, farTree, farCrown; function trees() {
    crownMats();
    for (const a of map.areas) if (/forest|scrub|orchard|park|cemetery/.test(a.k)) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); } const n = Math.min(90, (x1 - x0) * (z1 - z0) / (a.k === 'forest' ? 90 : 220)); for (let k = 0; k < n; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (pip(x, z, a.p) && !onRoad(x, z, 1.5)) inBucket(x, z).trees.push([x, z, a.k === 'scrub' ? 1.6 : 3 + rnd() * 2]); } }
    const mat = treeMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); treeGeo = branchGeo(3, 11, .75); crown = crownGeo(treeGeo.ends, SUMMER ? .36 : .4); farCrown = thin(crown); farTree = branchGeo(1, 11, .75); for (const g of [treeGeo, crown, farTree, farCrown]) g.boundingSphere = new T.Sphere(new T.Vector3(0, 5, 0), map.tile * .72 + 14);
    // The Linde van Sambeek: 7.97 m around, 23 m tall, hung with lights for Christmas.
    const L = new T.Group(); L.position.set(269.5, 0, 376); const big = new T.Mesh(branchGeo(5, 23, .7), mat); big.scale.set(7, 7, 7); big.position.y = .5; const top = new T.Mesh(crownGeo(big.geometry.ends, SUMMER ? .24 : .2), crownMat); top.customDepthMaterial = crownShade; big.add(top); L.add(big);
    const bark = greyTex(256, () => noise(256, 16, 4, .8)); bark.repeat.set(5, .35); const trunk = new T.Mesh(new T.LatheGeometry([[1.75, 0], [1.4, .4], [1.22, 1], [1.16, 2.1], [1.02, 3.2], [.74, 4.6], [.45, 6.4]].map(p => new T.Vector2(...p)), 18), new T.MeshLambertMaterial({ color: new T.Color(.3, .23, .2), map: bark })); L.add(trunk);
    const lp = []; for (let i = 0; i < (SUMMER ? 0 : 220); i++) { const a = rnd() * 7, r = 2 + rnd() * 6; lp.push(Math.cos(a) * r, 6 + rnd() * 12, Math.sin(a) * r); } if (lp.length) L.add(glow(lp, 0xffd27a, .9)); scene.add(L);
  }
  let poolTex; const softTex = () => poolTex ||= canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 8; i++) r.addColorStop(i / 8, `rgba(255,255,255,${(1 - i / 8) ** 2})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }); // light of a lamp on the ground
  let glowTex; function glow(p, color, size) { glowTex = glowTex || canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); return new T.Points(g, new T.PointsMaterial({ color, size, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); }

  function ground() {
    const g = new Soup(), Q = 250; for (let x = -4000; x < 4000; x += Q) for (let z = -4000; z < 4000; z += Q) g.quad([x, 0, z], [x + Q, 0, z], [x + Q, 0, z + Q], [x, 0, z + Q], WHITE, [[x, z], [x + Q, z], [x + Q, z + Q], [x, z + Q]]); const by = re => polySoup(map.areas.filter(a => re.test(a.k)).map(a => ({ o: a.p })));
    land(join([[g, SUMMER ? 0x7f9c55 : 0xc3cfe4], [by(/farmland/), SUMMER ? 0xc4ab62 : 0xb7c3da], [by(/meadow|grass|orchard/), SUMMER ? 0x87a85a : 0xc9d5e8], [by(/forest|scrub/), SUMMER ? 0x5c7a45 : 0xa3b1c9], [by(/pitch/), SUMMER ? 0x56964c : 0x9fc0b4]]), 0xffffff, 'field');
    const st = new Soup(); for (const s of map.streams) ribbon(st, s, 2); { const c = SUMMER ? 0x4b83a8 : 0x2c3d63; land(join([[polySoup(map.water.flatMap(w => w.o.map(o => ({ o, i: w.i.filter(h => pip(h[0], h[1], o)) })))), c], [st, c]]), 0xffffff, 'water'); }
    const kerb = new Soup(), edge = new Soup(), gutter = new Soup(), brick = new Soup(), tar = new Soup(), dirt = new Soup(), dash = new Soup(), dam = new Soup(); // dam: stone under the paths that cross the water
    for (const r of map.roads) {
      const path = /path|track|foot|cycle/.test(r.k); if (path) { ribbon(dirt, r.p, r.w); for (let i = 0; i + 3 < r.p.length; i += 2) if (inWater((r.p[i] + r.p[i + 2]) / 2, (r.p[i + 1] + r.p[i + 3]) / 2)) ribbon(dam, r.p.slice(i, i + 4), r.w + 3); continue; }
      ribbon(kerb, r.p, r.w + 3); ribbon(edge, r.p, r.w + .44); ribbon(gutter, r.p, r.w + .12); ribbon(/residential|living|pedestrian/.test(r.k) ? brick : tar, r.p, r.w); let acc = 0, side = 1;
      for (let i = 0; i + 3 < r.p.length; i += 2) { const dx = r.p[i + 2] - r.p[i], dz = r.p[i + 3] - r.p[i + 1], L = Math.hypot(dx, dz); if (!L) continue; const X = d => r.p[i] + dx / L * d, Z = d => r.p[i + 1] + dz / L * d;
        if (/secondary|tertiary|unclass/.test(r.k)) for (let d = 2; d + 3 < L; d += 8) ribbon2(dash, X(d), Z(d), X(d + 3), Z(d + 3), .16);
        if (r.k !== 'service') for (let d = 28 - acc; d < L; d += 28) { const o = r.w / 2 + 1; side = -side; const lx = X(d) - dz / L * o * side, lz = Z(d) + dx / L * o * side; inBucket(lx, lz).lamps.push([lx, lz]); } acc = (acc + L) % 28; }
    }
    land(join([[dam, SUMMER ? 0x9b978c : 0x8d96a8], [kerb, SUMMER ? 0xa9a294 : 0x98a2b4]]), 0xffffff, 'slab'); land(dirt, SUMMER ? 0xa88f6c : 0x8d8488, 'dirt');
    land(join([[edge, SUMMER ? 0xc9c4b8 : 0xc3cbd9], [gutter, 0x3a3a40], [tar, SUMMER ? 0x6b6b70 : 0x535a6c], [dash, 0xdfe3ea]]), 0xffffff, 'tar'); land(brick, SUMMER ? 0x9a6552 : 0x7d5f64, 'brick');
  }
  function ribbon2(s, a, b, c, d, w) { const L = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / L * w / 2, nz = (c - a) / L * w / 2; s.quad([a + nx, 0, b + nz], [c + nx, 0, d + nz], [c - nx, 0, d - nz], [a - nx, 0, b - nz], WHITE); }

  // ---------- blocks that load on demand ----------
  const tileKey = (x, z) => Math.floor(x / map.tile) + '_' + Math.floor(z / map.tile), tiles = new Map(); let running = 0, onTile = null, queue = [];
  // Small things are only drawn near the player: each mesh here has a nearest and a farthest distance to its block.
  const lods = [], lod = (m, i, j, near, far) => lods.push({ m, i, j, near, far }); let lodTick = 0;
  function detail() { if (lodTick++ % 8) return; const { x, z } = camera.position, s = map.tile; for (const l of lods) { const d = Math.hypot(Math.max(l.i * s - x, 0, x - (l.i + 1) * s), Math.max(l.j * s - z, 0, z - (l.j + 1) * s)); l.m.visible = d >= l.near && d < l.far; } }
  // Parked cars stop the player. Whoever already stands inside one can always walk out.
  const solids = new Map(), solid = (x, z, r) => { const k = cellKey(Math.floor(x / 20), Math.floor(z / 20)); (solids.get(k) || solids.set(k, []).get(k)).push([x, z, r]); };
  function parked(x, z) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [a, b, r] of solids.get(cellKey(Math.floor(x / 20) + i, Math.floor(z / 20) + j)) || []) if (Math.hypot(x - a, z - b) < r && Math.hypot(eye.value.x - a, eye.value.z - b) > r + .3) return true; return false; }
  // A box on the ground: middle, direction, length, width, bottom, top.
  function crate(s, x, z, ux, uz, l, w, y0, y1, c, top = c, uv = null) {
    const P = (a, b, y) => [x + ux * a - uz * b, y, z + uz * a + ux * b], a = l / 2, b = w / 2, K = [[-a, -b], [a, -b], [a, b], [-a, b]], H = y1 - y0; K.forEach((e, i) => { const g = K[(i + 1) % 4], L = i % 2 ? w : l; s.quad(P(...e, y0), P(...g, y0), P(...g, y1), P(...e, y1), c, uv && [[0, 0], [L, 0], [L, H], [0, H]]); }); s.quad(...K.map(e => P(...e, y1)), top, uv && [[0, 0], [l, 0], [l, w], [0, w]]);
  }
  const PAINT = [0x23262c, 0x8b9096, 0xd8dadb, 0x2b3f63, 0x7b2624, 0x5a6166, 0x37474b, 0xb9b3a2].map(col), GLASS = col(0x1c2530), RUBBER = col(0x17181b), snowTop = col(0xe9eff8);
  function car(s, shade, x, z, ux, uz) {
    const c = PAINT[Math.floor(rnd() * PAINT.length)], top = SUMMER ? c : snowTop, big = .94 + rnd() * .14, van = rnd() < .22, P = (l, y, w) => [x + (ux * l - uz * w) * big, y * big, z + (uz * l + ux * w) * big];
    const body = [[-2.02, .28], [-2.1, .5], [-2.02, .78], [-1.05, .95], [1.9, .97], [2.06, .72], [2.04, .28]], cab = van ? [[-1.35, .93], [-.65, 1.62], [1.85, 1.66], [2, .95]] : [[-1.05, .93], [-.3, 1.42], [1.15, 1.45], [1.88, .95]];
    for (let i = 0; i + 1 < body.length; i++) { const [a, b] = body[i], [d, e] = body[i + 1]; s.quad(P(a, b, -.84), P(a, b, .84), P(d, e, .84), P(d, e, -.84), i === 2 ? top : c); } for (const w of [-.85, .85]) for (let i = 1; i + 1 < body.length; i++) s.tri(P(...body[0], w), P(...body[i], w), P(...body[i + 1], w), c);
    const W = i => i === 1 || i === 2 ? .62 : .78; for (let i = 0; i < 3; i++) s.quad(P(...cab[i], -W(i)), P(...cab[i], W(i)), P(...cab[i + 1], W(i + 1)), P(...cab[i + 1], -W(i + 1)), i === 1 ? top : GLASS); for (const w of [-1, 1]) { s.quad(...cab.map((q, i) => P(...q, w * W(i))), GLASS); s.quad(P(.36, .95, w * .8), P(.5, .95, w * .8), P(.46, 1.44, w * .64), P(.36, 1.44, w * .64), c); }
    for (const l of [-1.28, 1.3]) for (const w of [-.87, .87]) for (const [r, k, o] of [[.33, RUBBER, 0], [.19, PAINT[1], .01]]) for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4, u = t + Math.PI / 4, v = w + Math.sign(w) * o; s.tri(P(l, .33, v), P(l + Math.cos(t) * r, .33 + Math.sin(t) * r, v), P(l + Math.cos(u) * r, .33 + Math.sin(u) * r, v), k); }
    for (const w of [-.6, .6]) { s.quad(P(-2.09, .56, w - .17), P(-2.09, .56, w + .17), P(-2.05, .73, w + .17), P(-2.05, .73, w - .17), col(0xe8edf2)); s.quad(P(2.08, .6, w - .15), P(2.08, .6, w + .15), P(2.06, .82, w + .15), P(2.06, .82, w - .15), col(0xa01f1c)); } for (const l of [-2.13, 2.09]) s.quad(P(l, .38, -.26), P(l, .38, .26), P(l, .49, .26), P(l, .49, -.26), col(0xe8b21e));
    const G = (l, w) => { const q = P(l, 0, w); return [q[0], 0, q[2]]; }, N = [[-2.1, -.8], [2.1, -.8], [2.1, .8], [-2.1, .8]], F = [[-2.6, -1.3], [2.6, -1.3], [2.6, 1.3], [-2.6, 1.3]]; N.forEach((a, i) => { const j = (i + 1) % 4; shade.quad(G(...a), G(...N[j]), G(...F[j]), G(...F[i]), WHITE, [[0, 1], [0, 1], [0, 0], [0, 0]]); }); shade.quad(...N.map(a => G(...a)), WHITE, [[0, 1], [0, 1], [0, 1], [0, 1]]);
    for (const l of [-1.4, 0, 1.4]) solid(x + ux * l, z + uz * l, 1.05);
  }
  function bicycle(s, x, z, ux, uz) {
    const K = RUBBER, C = col([0x2b5a7a, 0x7b2624, 0x24483b, 0x1d2433][Math.floor(rnd() * 4)]), P = (l, y, w = 0) => [x + ux * l - uz * (w + y * .12), y, z + uz * l + ux * (w + y * .12)], bar = (a, b, c, d, k, t = .025) => { s.quad(P(a, b - t), P(c, d - t), P(c, d + t), P(a, b + t), k); s.quad(P(a - t, b), P(c - t, d), P(c + t, d), P(a + t, b), k); };
    for (const l of [-.52, .52]) for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6, u = t + Math.PI / 6; s.quad(P(l + Math.cos(t) * .34, .35 + Math.sin(t) * .34), P(l + Math.cos(u) * .34, .35 + Math.sin(u) * .34), P(l + Math.cos(u) * .29, .35 + Math.sin(u) * .29), P(l + Math.cos(t) * .29, .35 + Math.sin(t) * .29), K); }
    bar(-.52, .35, -.14, .85, C); bar(-.52, .35, 0, .35, C); bar(0, .35, -.14, .9, C); bar(0, .35, .38, .85, C); bar(.52, .35, .36, 1.08, C); bar(-.26, .93, -.02, .93, K, .03); bar(.22, 1.08, .42, 1.08, K);
  }

  // Blue signs with the names of the streets, all on one picture.
  let plates = null; function signTex() {
    const names = [...new Set(map.roads.map(r => r.n).filter(Boolean))], h = 48, half = Math.ceil(names.length / 2), at = new Map(), t = canvasTex(1024, half * h, (g, w, H) => { g.font = '700 30px Arial,sans-serif'; g.textBaseline = 'middle'; names.forEach((n, i) => { const x = i < half ? 0 : 512, y = i % half * h, W = Math.min(508, g.measureText(n).width + 30); g.fillStyle = '#17498f'; g.fillRect(x, y, W, h); g.strokeStyle = '#f4f6fa'; g.lineWidth = 2.5; g.strokeRect(x + 4, y + 4, W - 8, h - 8); g.fillStyle = '#fff'; g.fillText(n, x + 15, y + h / 2 + 1, W - 30); at.set(n, [x / 1024, 1 - (y + h) / H, (x + W) / 1024, 1 - y / H, W / h]); }); });
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping; return { at, mat: new T.MeshLambertMaterial({ map: t, side: T.DoubleSide, emissive: 0x101820 }) };
  }
  let corners = null; function crossings() { // where two streets with different names meet
    const at = new Map(); for (const r of map.roads) if (r.n && r.w >= 3.5) for (let i = 0; i < r.p.length; i += 2) { const k = r.p[i] + ',' + r.p[i + 1], j = i + 3 < r.p.length ? i + 2 : i - 2, L = Math.hypot(r.p[j] - r.p[i], r.p[j + 1] - r.p[i + 1]) || 1, m = at.get(k) || at.set(k, new Map()).get(k); if (!m.has(r.n)) m.set(r.n, [(r.p[j] - r.p[i]) / L, (r.p[j + 1] - r.p[i + 1]) / L, r.w]); }
    corners = new Map(); for (const [k, m] of at) if (m.size > 1) { const [x, z] = k.split(',').map(Number), t = tileKey(x, z); (corners.get(t) || corners.set(t, []).get(t)).push([x, z, [...m].slice(0, 2)]); }
  }

  // Everything between the houses and the street: gardens, paths, hedges, walls, fences, cars, bins, bikes and street signs.
  let clutterMat; function street(data, ti, tj, bushes) {
    const s = new Soup(), h = new Soup(), shade = new Soup(), sign = new Soup(), hc = col(SUMMER ? 0x4f7a3c : 0x3c5a48), ht = col(SUMMER ? 0x6c9a4d : 0xe4ebf5), slab = [SUMMER ? 0xa39c8e : 0x8f99ab, SUMMER ? 0x958e82 : 0x848ea2].map(col), drive = [SUMMER ? 0x7c7672 : 0x757e92, SUMMER ? 0x86807b : 0x7f889b].map(col), stone = [0x8a4336, 0x9a7a5e, 0x7d7a76].map(col), wood = [0x6b5138, 0xdedbd2, 0x3d4a42].map(col), snowy = c => SUMMER ? c : snowTop;
    const own = data.hedges.flatMap(l => { const o = []; for (let i = 0; i + 3 < l.length; i += 2) o.push([l[i], l[i + 1], l[i + 2], l[i + 3]]); return o; }), free = (x, z, m) => !hitsBuilding(x, z, m) && !onRoad(x, z, 1.2);
    for (const b of data.buildings) {
      if (!b.fronts || Math.abs(area(b.p)) > 420) continue; let best = null;
      // The front is the wall that faces a street with a name, preferably the one with the door.
      for (const f of b.fronts) {
        if (f.L < 3) continue; const ux = (f.q[0] - f.p[0]) / f.L, uz = (f.q[1] - f.p[1]) / f.L, mx = (f.p[0] + f.q[0]) / 2, mz = (f.p[1] + f.q[1]) / 2; let door = -1; for (let i = 0; i < f.bays; i++) if ((f.off + i) % 4 === 1) { door = (i + .44) / f.bays * f.L; break; }
        for (const r of roadsNear(mx + f.ox * 7, mz + f.oz * 7)) { if (r.w < 3.5 || !r.n) continue; const L = Math.hypot(r.c - r.a, r.d - r.b) || 1, ex = (r.c - r.a) / L, ez = (r.d - r.b) / L; if (Math.abs(ex * ux + ez * uz) < .85) continue; const k = f.ox * -ez + f.oz * ex, t = ((r.a - mx) * -ez + (r.b - mz) * ex) / k, D = t - r.w / 2 - 1.6; if (D < 1.4 || D > 21 || segDist(mx + f.ox * t, mz + f.oz * t, r.a, r.b, r.c, r.d) > 5) continue; const score = D - (door >= 0 ? 6 : 0) - f.L * .3; if (!best || score < best.score) best = { ...f, ux, uz, door, D, score }; }
      }
      if (!best) continue; const { p, L, ox, oz, ux, uz, D } = best, at = (u, d) => [p[0] + ux * u + ox * d, p[1] + uz * u + oz * d], door = best.door >= 0 ? best.door : L * .3; if (!free(...at(L / 2, D / 2), .2) || !free(...at(.3, D - .3), .2) || !free(...at(L - .3, D - .3), .2)) continue;
      const floor = (u, w, d0, d1, tint) => { const n = Math.max(1, Math.round((d1 - d0) / .55)); for (let i = 0; i < n; i++) { const a = d0 + (d1 - d0) * i / n, e = d0 + (d1 - d0) * (i + 1) / n, P = (x, y) => { const q = at(x, y); return [q[0], .02, q[1]]; }; s.quad(P(u - w / 2, a), P(u + w / 2, a), P(u + w / 2, e), P(u - w / 2, e), tint[i % 2]); } };
      floor(door, 1.15, 0, D + .15, slab);
      // The drive: beside the house if there is room, else in front of it.
      let gate = null; if (rnd() < .62) for (const [u, d0] of rnd() < .5 ? [[-1.75, -4], [L + 1.75, -4]] : [[L + 1.75, -4], [-1.75, -4]]) if ([d0, d0 + 2, 0, D * .5, D - .2].every(d => free(...at(u, d), 1.1))) { gate = u; floor(u, 2.7, d0, D + .15, drive); if (rnd() < .72) car(s, shade, ...at(u, Math.min(D - 2.4, d0 + 2.5 + rnd() * 2)), ...(rnd() < .5 ? [ox, oz] : [-ox, -oz])); break; }
      if (gate === null && D > 5.2 && L > 6 && rnd() < .5) { const u = door < L / 2 ? L - 1.5 : 1.5; gate = u; floor(u, 2.8, .2, D + .15, drive); car(s, shade, ...at(u, D / 2 + .1), ...(rnd() < .5 ? [ox, oz] : [-ox, -oz])); }
      const mid = at(L / 2, D), near = own.some(e => segDist(mid[0], mid[1], ...e) < 2.5), kind = near ? 1 : rnd(), gaps = [[door, .75], ...(gate === null ? [] : [[gate, 1.5]])].sort((a, c) => a[0] - c[0]), wc = stone[Math.floor(rnd() * 3)], fc = wood[Math.floor(rnd() * 3)], H = .55 + rnd() * .5;
      const line = (a, e, d) => { // one piece of the edge of the garden, along the street
        if (e - a < 1.3) return; const [x, z] = at((a + e) / 2, d), l = e - a; if (kind < .42) crate(h, x, z, ux, uz, l, .5, 0, H, hc, ht, true); else if (kind < .6) { crate(s, x, z, ux, uz, l, .2, 0, .5, wc); crate(s, x, z, ux, uz, l + .04, .28, .5, .57, snowy(col(0xa9a294))); } else if (kind < .8) { for (const y of [.3, .68]) crate(s, x, z, ux, uz, l, .04, y, y + .1, fc, snowy(fc)); const n = Math.max(1, Math.round(l / 1.5)); for (let i = 0; i <= n; i++) crate(s, ...at(a + l * i / n, d), ux, uz, .09, .09, 0, .9, fc, snowy(fc)); } };
      let from = 0; for (const [u, w] of gaps) if (u > -.5 && u < L + .5) { line(from, u - w, D - .1); from = u + w; } line(from, L, D - .1);
      if (kind < .8 && D > 2.5) for (const u of [.05, L - .05]) if ((gate === null || Math.abs(u - gate) > 1.8) && rnd() < .6) { const [x, z] = at(u, D / 2 + .3); crate(h, x, z, ox, oz, D - .9, .45, 0, H, hc, ht, true); }
      const clear = u => Math.abs(u - door) > 1 && (gate === null || Math.abs(u - gate) > 1.9); for (let i = 0, n = 1 + Math.floor(rnd() * 3); i < n; i++) { const u = .8 + rnd() * (L - 1.6), d = .8 + rnd() * Math.max(.1, D - 1.8), k = .4 + rnd() * .35; if (clear(u)) bushes.push([...at(u, d), k, rnd() * 6, -k * 1.15]); }
      if (SUMMER && rnd() < .6) { const c = [0xd8434a, 0xf0c33c, 0xe9e4f2, 0xb45bb0, 0xf08a3c].map(col); for (let u = .4; u < L - .3; u += .28) if (clear(u)) { const [x, z] = at(u, .35 + rnd() * .3), y = .22 + rnd() * .2, k = c[Math.floor(rnd() * 5)]; s.tri([x - .1, y, z - .06], [x + .1, y, z - .06], [x, y + .05, z + .12], k); s.quad([x - .12, 0, z], [x + .12, 0, z], [x + .05, y, z], [x - .05, y, z], hc); } }
      const bin = clear(door + 1.4) && door + 1.7 < L ? door + 1.4 : door - 1.4; if (rnd() < .5 && bin > .3 && clear(bin)) { const c = col([0x3c4045, 0x2f5a3a, 0x2b4a7a][Math.floor(rnd() * 3)]), [x, z] = at(bin, .42); crate(s, x, z, ux, uz, .52, .58, .06, .92, c); crate(s, x, z, ux, uz, .56, .64, .92, 1, c, snowy(c)); }
      if (rnd() < .22 && L > 4) { const u = door < L / 2 ? L - 1.2 : 1.2; if (clear(u)) bicycle(s, ...at(u, .4), ux, uz); }
    }
    plates ||= signTex(); if (!corners) crossings(); const steel = col(0x8d949c);
    for (const [x, z, [[n1, a], [n2, c]]] of corners.get(ti + '_' + tj) || []) {
      if (Math.abs(a[0] * c[0] + a[1] * c[1]) > .85) continue; const ka = c[2] / 2 + 1.9, kc = a[2] / 2 + 1.9, px = x + a[0] * ka + c[0] * kc, pz = z + a[1] * ka + c[1] * kc; if (onRoad(px, pz, .3) || hitsBuilding(px, pz, .4)) continue; crate(s, px, pz, 1, 0, .07, .07, 0, 2.72, steel, snowy(steel));
      for (const [n, d, y] of [[n1, a, 2.42], [n2, c, 2.16]]) { const [u0, v0, u1, v1, w] = plates.at.get(n), l = w * .24; for (const o of [1, -1]) { const ex = d[0] * o, ez = d[1] * o, nx = -ez * .045, nz = ex * .045, V = (t, h) => [px + ex * t + nx, h, pz + ez * t + nz]; sign.quad(V(-l / 2, y), V(l / 2, y), V(l / 2, y + .24), V(-l / 2, y + .24), WHITE, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); } }
    }
    clutterMat ||= new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); for (const [soup, mat, far] of [[s, clutterMat, 130], [h, hedgeMat, 200], [sign, plates.mat, 60]]) if (soup.p.length) { const m = new T.Mesh(soup.geo(), mat); scene.add(m); lod(m, ti, tj, 0, far); }
    if (shade.p.length) { const m = flat(shade, 0x000000, { map: shadeTex, transparent: true }); m.frustumCulled = true; lod(m, ti, tj, 0, 100); }
  }

  // Smoke from the chimneys nearest to the player, in winter. The graphics card moves the puffs.
  const smoking = [], PUFFS = 8, STACKS = 22; let smoke = null, smokeAt = null;
  function chimneys() {
    if (SUMMER || camera.position.x > 2500) { if (smoke) smoke.visible = false; return; }
    if (!smoke) {
      const n = PUFFS * STACKS, g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new T.Float32BufferAttribute(Float32Array.from({ length: n }, (_, i) => (i % PUFFS / PUFFS + Math.floor(i / PUFFS) * .37) % 1), 1));
      smoke = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { clock, tall: { value: 1 } },
        vertexShader: 'attribute float seed; uniform float clock, tall; varying float vA; void main() { float t = fract( clock * .11 + seed ); vec3 p = position + vec3( t * t * 3.4 + sin( seed * 40. + t * 5. ) * .25 * t, t * 4.6, t * 1.5 ); vec4 m = modelViewMatrix * vec4( p, 1. ); gl_Position = projectionMatrix * m; float d = - m.z; gl_PointSize = ( .45 + t * 2.4 ) * tall / max( d, 1. ); vA = min( t * 7., 1. ) * ( 1. - t ) * ( 1. - t ) * .42 * exp( - d * d * .0000073 ) * step( .5, position.y ); }',
        fragmentShader: 'varying float vA; void main() { float r = length( gl_PointCoord - .5 ) * 2.; gl_FragColor = vec4( .62, .66, .78, vA * ( 1. - smoothstep( .1, 1., r ) ) ); }' })); smoke.frustumCulled = false; smoke.renderOrder = 1; scene.add(smoke);
    }
    smoke.visible = true; smoke.material.uniforms.tall.value = renderer.domElement.height * camera.projectionMatrix.elements[5] / 2; const c = camera.position; if (smokeAt && smokeAt[2] === smoking.length && Math.hypot(c.x - smokeAt[0], c.z - smokeAt[1]) < 12) return; smokeAt = [c.x, c.z, smoking.length];
    const list = smoking.map(p => [Math.hypot(p[0] - c.x, p[2] - c.z), p]).sort((a, b) => a[0] - b[0]).slice(0, STACKS), a = smoke.geometry.attributes.position; for (let i = 0; i < STACKS; i++) for (let k = 0; k < PUFFS; k++) a.setXYZ(i * PUFFS + k, ...(list[i] ? list[i][1] : [0, -50, 0])); a.needsUpdate = true;
  }

  // Footprints of the player in the snow. The oldest make room for new ones.
  let prints = null, printN = 0, lastStep = null; const PRINTS = 160;
  function tread(x, z, foot) {
    if (SUMMER || !foot || x > 2500) { lastStep = null; return; } if (!lastStep) { lastStep = [x, z]; return; } const dx = x - lastStep[0], dz = z - lastStep[1], d = Math.hypot(dx, dz); if (d < .72) return; lastStep = [x, z]; if (d > 6 || onRoad(x, z, .3)) return;
    if (!prints) { const t = canvasTex(32, 64, g => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 21, 10.5, 17, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(16, 51, 8, 10, 0, 0, 7); g.fill(); }), g = new T.PlaneGeometry(.17, .36); g.rotateX(-Math.PI / 2); prints = new T.InstancedMesh(g, new T.MeshBasicMaterial({ map: t, color: 0x3a4a72, transparent: true, opacity: .5, depthWrite: false }), PRINTS); prints.count = 0; prints.frustumCulled = false; prints.position.y = .012; scene.add(prints); }
    const side = printN % 2 ? .13 : -.13, M = new T.Matrix4().makeRotationY(Math.atan2(-dx, -dz)); M.setPosition(x - dz / d * side, 0, z + dx / d * side); prints.setMatrixAt(printN++ % PRINTS, M); prints.count = Math.min(printN, PRINTS); prints.instanceMatrix.needsUpdate = true;
  }
  let hedgeMat; const hedgeTex = () => greyTex(256, () => noise(256, 20, 4, .95));
  function buildTile(key, data) {
    const [ti, tj] = key.split('_').map(Number), extra = bucket.get(key) || { trees: [], lamps: [] }; seed = (Math.abs(ti * 7919 + tj * 104729) % 100000) + 7; // same houses every time, whatever the order
    const made = buildings(data.buildings);
    const pool = new Soup(), pole = new Soup(), gp = [], C = col(0x2d3850);
    for (const [x, z] of extra.lamps) { if (hitsBuilding(x, z, .3) || onRoad(x, z, -.3)) continue; gp.push(x, 4.6, z); { const R = 7.5; pool.quad([x - R, 0, z - R], [x + R, 0, z - R], [x + R, 0, z + R], [x - R, 0, z + R], WHITE, [[0, 0], [1, 0], [1, 1], [0, 1]]); } for (const [a, b, c, d] of [[-.06, 0, .06, 0], [0, -.06, 0, .06]]) pole.quad([x + a, 0, z + b], [x + c, 0, z + d], [x + c, 4.5, z + d], [x + a, 4.5, z + b], C); }
    if (!SUMMER && pool.p.length) flat(pool, 0xffa95a, { map: softTex(), transparent: true, opacity: .5, blending: T.AdditiveBlending }).frustumCulled = true;
    scene.add(new T.Mesh(pole.geo(), new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))); if (!SUMMER) scene.add(glow(gp, 0xffcf86, 3.4));
    const h = new Soup(), hc = col(SUMMER ? 0x4f7a3c : 0x3c5a48), top = col(SUMMER ? 0x6c9a4d : 0xe4ebf5); for (const l of data.hedges) for (let i = 0; i + 3 < l.length; i += 2) { const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * .4, nz = dx / L * .4, a = l[i], b = l[i + 1], c = l[i + 2], d = l[i + 3], H = 1.3, U = [[0, 0], [L, 0], [L, H], [0, H]]; h.quad([a + nx, 0, b + nz], [c + nx, 0, d + nz], [c + nx, H, d + nz], [a + nx, H, b + nz], hc, U); h.quad([a - nx, 0, b - nz], [c - nx, 0, d - nz], [c - nx, H, d - nz], [a - nx, H, b - nz], hc, U); h.quad([a + nx, H, b + nz], [c + nx, H, d + nz], [c - nx, H, d - nz], [a - nx, H, b - nz], top, U.map(q => [q[0], q[1] * .6])); }
    scene.add(new T.Mesh(h.geo(), hedgeMat ||= new T.MeshLambertMaterial({ vertexColors: true, color: new T.Color(1.9, 1.9, 1.9), map: hedgeTex(), side: T.DoubleSide })));
  
    const list = extra.trees; for (let i = 0; i < data.trees.length; i += 2) list.push([data.trees[i], data.trees[i + 1], 3 + rnd() * 1.6]); const ok = list.filter(t => Math.hypot(t[0] - 269.5, t[1] - 376) >= 12 && !hitsBuilding(t[0], t[1], .5));
    const cx = (ti + .5) * map.tile, cz = (tj + .5) * map.tile, M = new T.Matrix4(), plant = (geo, mat, spots, near, far) => { if (!spots.length) return; const m = new T.InstancedMesh(geo, mat, spots.length); m.position.set(cx, 0, cz); if (mat === crownMat) m.customDepthMaterial = crownShade; spots.forEach(([x, z, k, turn, y = 0], n) => { M.makeRotationY(turn).scale(new T.Vector3(k, k, k)); M.setPosition(x - cx, y, z - cz); m.setMatrixAt(n, M); }); scene.add(m); lod(m, ti, tj, near, far); };
    const spots = ok.map(t => [t[0], t[1], t[2], rnd() * 6]), bushes = []; plant(treeGeo, treeMat, spots, 0, 110); plant(crown, crownMat, spots, 0, 110); plant(farTree, treeMat, spots, 110, 1e9); plant(farCrown, crownMat, spots, 110, 1e9);
    if (made.trims) lod(made.trims, ti, tj, 0, 130); smoking.push(...made.pots); street(data, ti, tj, bushes); plant(farCrown, crownMat, bushes, 0, 130);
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
  function blocked(x, z) { if (room && x > 2500) return room(x, z); if (x < box[0] + 5 || x > box[2] - 5 || z < box[1] + 5 || z > box[3] - 5) return 'edge'; if (onRoad(x, z, .3)) return ''; if (Math.hypot(x - 269.5, z - 376) < 1.9) return 'tree'; if (hitsBuilding(x, z, .45) || parked(x, z)) return 'wall'; return inWater(x, z) ? 'water' : ''; }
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
  // Puts the loose plain parts of a thing together in one mesh, with the colours in the corners. Every mesh costs the phone a separate draw.
  function bake(g, deep = true, skip = null) {
    g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), sets = new Map(), see = o => { const m = o.material; if (o === skip || !o.isMesh || o.isInstancedMesh || o.children.length || !o.visible || !(m.isMeshLambertMaterial || m.isMeshBasicMaterial) || m.map || m.transparent || m.vertexColors) return; const e = m.emissive, k = [m.type, m.side, e ? [e.r, e.g, e.b] : ''].join(); (sets.get(k) || sets.set(k, []).get(k)).push(o); };
    deep ? g.traverse(see) : g.children.forEach(see);
    for (const list of sets.values()) {
      if (list.length < 2) continue; const p = [], n = [], c = [], m = list[0].material;
      for (const o of list) { const q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); q.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld)); for (const v of q.attributes.position.array) p.push(v); for (const v of q.attributes.normal.array) n.push(v); for (let i = 0; i < q.attributes.position.count; i++) c.push(o.material.color.r, o.material.color.g, o.material.color.b); o.parent.remove(o); }
      const geo = new T.BufferGeometry(); for (const [k, v] of [['position', p], ['normal', n], ['color', c]]) geo.setAttribute(k, new T.Float32BufferAttribute(v, 3)); const mat = new T[m.type]({ vertexColors: true, side: m.side }); if (m.emissive) mat.emissive.copy(m.emissive); g.add(new T.Mesh(geo, mat));
    }
    return g;
  }
  function figure({ coat = 0x35507a, skin = 0xe3b18f, trousers = 0x2a2d3a, hat = 0xa8322a, devil = false, plain = false } = {}) {
    const g = new T.Group(), M = c => new T.MeshLambertMaterial({ color: c }), add = (geo, c, x, y, z) => { const m = new T.Mesh(geo, M(c)); m.position.set(x, y, z); g.add(m); return m; };
    g.legs = [-.13, .13].map(x => { const p = new T.Group(); p.position.set(x, .85, 0); const m = new T.Mesh(new T.CylinderGeometry(.1, .08, .85, 8), M(trousers)); m.position.y = -.42; const s = new T.Mesh(new T.BoxGeometry(.17, .12, .3), M(0x20222b)); s.position.set(0, -.8, .06); p.add(m, s); g.add(p); return p; });
    add(new T.CylinderGeometry(.2, .32, .8, 10), coat, 0, 1.15, 0); g.arms = [-.3, .3].map(x => { const p = new T.Group(); p.position.set(x, 1.45, 0); const m = new T.Mesh(new T.CylinderGeometry(.075, .065, .65, 7), M(coat)); m.position.y = -.3; const h = new T.Mesh(new T.SphereGeometry(.08, 8, 6), M(skin)); h.position.y = -.65; p.add(m, h); p.rotation.z = x > 0 ? .15 : -.15; g.add(p); return p; });
    g.head = add(new T.SphereGeometry(.2, 14, 12), skin, 0, 1.76, 0); if (!plain) add(new T.SphereGeometry(.035, 6, 5), skin, 0, 1.74, .2); if (!plain) for (const x of [-.07, .07]) add(new T.SphereGeometry(.028, 6, 5), devil ? 0xffe27a : 0x1a1a22, x, 1.8, .175);
    if (devil) { for (const s of [-1, 1]) { const h = add(new T.ConeGeometry(.05, .3, 7), 0x211a20, s * .13, 2, 0); h.rotation.z = -s * .4; } add(new T.ConeGeometry(.08, .22, 6), 0x211a20, 0, 1.58, .13).rotation.x = Math.PI; const t = add(new T.TorusGeometry(.4, .03, 6, 14, 3.4), skin, 0, .75, -.45); t.rotation.y = Math.PI / 2; }
    else { add(new T.CylinderGeometry(.15, .21, .17, 12), hat, 0, 1.93, 0); if (SUMMER) add(new T.CylinderGeometry(.33, .34, .025, 18), 0xe6cf8e, 0, 1.87, 0); else add(new T.SphereGeometry(.06, 8, 6), 0xffffff, 0, 2.05, 0); add(new T.TorusGeometry(.15, SUMMER ? .025 : .06, 8, 14), hat, 0, 1.56, 0).rotation.x = Math.PI / 2; }
    if (!plain) { [...g.legs, ...g.arms].forEach(p => bake(p)); bake(g, false, g.head); } g.scale.setScalar(1.02); return g;
  }
  // The player's own figure. With a photo, the face is wrapped around the front of the head.
  function avatar(face, coat = 0x2f6f73) {
    const g = new T.Group(), f = figure({ coat, hat: 0xa8322a, plain: !!face, skin: face ? face.skin : undefined }); g.add(f); g.fig = f;
    if (face) {
      const t = new T.CanvasTexture(face.canvas); t.colorSpace = T.SRGBColorSpace; const m = new T.Mesh(new T.SphereGeometry(.212, 28, 22, Math.PI * .14, Math.PI * .72, Math.PI * .2, Math.PI * .68), new T.MeshBasicMaterial({ map: t, transparent: true, color: 0xe6e6ee }));
      f.head.scale.set(1.12, 1.25, 1.12); m.scale.set(1.12, 1.25, 1.12); m.position.set(0, 1.76, 0); const cap = new T.Mesh(new T.SphereGeometry(.216, 20, 14, Math.PI * .97, Math.PI * 1.06, 0, Math.PI * .72), new T.MeshLambertMaterial({ color: 0xa8322a, side: T.DoubleSide })); cap.scale.copy(m.scale); cap.position.copy(m.position); const h = [null, ...f.children.slice(-3)]; h[1].position.y += .06; h[2].position.y += .06; h[1].scale.set(1.15, 1, 1.15); h[3].position.y -= .04; f.add(m, cap);
    }
    const b = g.bike = new T.Group(), M = new T.MeshLambertMaterial({ color: 0x1d2433 }), wheel = z => { const w = new T.Mesh(new T.TorusGeometry(.34, .03, 6, 22), M); w.rotation.y = Math.PI / 2; w.position.set(0, .36, z); b.add(w); }, bar = (y1, z1, y2, z2, c = M) => { const L = Math.hypot(y2 - y1, z2 - z1), r = new T.Mesh(new T.CylinderGeometry(.025, .025, L, 6), c); r.position.set(0, (y1 + y2) / 2, (z1 + z2) / 2); r.rotation.x = Math.atan2(z2 - z1, y2 - y1); b.add(r); }, red = new T.MeshLambertMaterial({ color: 0xa8322a });
    wheel(-.55); wheel(.55); bar(.36, -.55, .85, -.2, red); bar(.36, -.55, .36, 0, red); bar(.36, 0, .85, -.2, red); bar(.36, 0, .85, .42, red); bar(.36, .55, 1.12, .4, red); const hb = new T.Mesh(new T.BoxGeometry(.6, .04, .04), M), sd = new T.Mesh(new T.BoxGeometry(.18, .06, .28), M); hb.position.set(0, 1.12, .38); sd.position.set(0, .9, -.2); b.add(hb, sd); bake(b); g.add(b);
    g.traverse(o => o.frustumCulled = false); return g;
  }
  function nameTag(text, y = 2.6) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), F = '700 44px "Alegreya Sans",sans-serif'; g.font = F; c.width = Math.ceil(g.measureText(text).width) + 40; c.height = 64; g.font = F; g.fillStyle = '#f7f9fc'; g.fillRect(0, 0, c.width, 64); g.fillStyle = '#1d2433'; g.fillText(text, 20, 47);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.minFilter = T.LinearFilter; const s = new T.Sprite(new T.SpriteMaterial({ map: t, fog: false })); s.scale.set(c.width / 64 * .34, .34, 1); s.position.y = y; return s;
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
    if (pit) { const v = pts(pit.p); let e = v.map((p, i) => [p, v[(i + 1) % v.length]]).map(([p, q]) => ({ p, q, L: Math.hypot(q[0] - p[0], q[1] - p[1]) })).sort((p, q) => q.L - p.L).slice(2, 4); for (const { p, q, L } of e) { const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, g = new T.Group(); for (const s of [-3.66, 3.66]) { const m = new T.Mesh(new T.BoxGeometry(.12, 2.44, .12), pole); m.position.set(s, 1.22, 0); g.add(m); } const t = new T.Mesh(new T.BoxGeometry(7.4, .12, .12), pole); t.position.y = 2.44; g.add(t); g.position.set(x, 0, z); g.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); scene.add(bake(g)); } }
    // Barge waiting near the locks
    const ship = new T.Group(), hull = new T.Mesh(new T.BoxGeometry(60, 3, 9), M(0x2c3142)), cab = new T.Mesh(new T.BoxGeometry(8, 4, 7), M(0xf0f0ee, 0x332a18)), hold = new T.Mesh(new T.BoxGeometry(42, 1, 7), M(0xa8322a)); hull.position.y = .8; cab.position.set(-23, 4, 0); hold.position.set(5, 2.7, 0); ship.add(hull, cab, hold); bake(ship); ship.position.set(1010, 0, -640); ship.rotation.y = -.55; scene.add(ship);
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
    { const p = []; for (let i = 0; i <= 8; i++) p.push(-L / 2 + i * L / 8, 8.6, 4.4); w.add(glow(p, 0xffd9a0, 1.6)); } w.position.set(1431, 0, -605); w.rotation.y = Math.atan2(79, 54); scene.add(bake(w));
    const s = new T.Group(); for (const x of [-2.2, 2.2]) for (const z of [-1, 1]) tube(s, .06, [x, 2.5, 0], [x, 0, z], red); tube(s, .06, [-2.2, 2.5, 0], [2.2, 2.5, 0], red); for (const x of [-1, 1]) { for (const d of [-.25, .25]) tube(s, .015, [x + d, 2.5, 0], [x + d, .55, 0], steel); box(s, .62, .06, .28, wood, x, .55, 0); } s.position.set(388, 0, 201); s.rotation.y = 1.2; scene.add(bake(s));
    const g = new T.Group(); for (const x of [-.45, .45]) { tube(g, .05, [x, 0, -.5], [x, 2.6, 0], yellow); tube(g, .05, [x, 1.9, 0], [x, .25, 3.4], red); } for (let i = 1; i < 6; i++) tube(g, .035, [-.45, i * .36, -.5 + i * .09], [.45, i * .36, -.5 + i * .09], yellow); const b = box(g, .86, .05, 3.8, steel, 0, 1.06, 1.7); b.rotation.x = Math.atan2(1.65, 3.4); g.position.set(387, 0, 210); g.rotation.y = -1; scene.add(bake(g));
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
    const lp = []; for (let i = 0; i <= 14; i++) for (const y of [2.5, 5.85]) lp.push(-3.3 + i * .471, y, .16, -3.3 + i * .471, y, -.16); g.add(glow(lp, 0xffd27a, .55)); g.position.set(FEST[0], 0, FEST[1]); g.rotation.y = FEST[2]; scene.add(bake(g));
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
      const g = new T.Group(), m = new T.MeshBasicMaterial({ map: t, color: 0xe4e4ea }); for (const r of [0, Math.PI]) { const f = new T.Mesh(new T.PlaneGeometry(3.6, 1.88), m); f.rotation.y = r; f.position.set(0, 2.25, r ? -.07 : .07); g.add(f); } box(3.76, 2.04, .1, 0, 2.25, g); box(.14, 1.4, .14, -1.4, .7, g); box(.14, 1.4, .14, 1.4, .7, g); const snowy = new T.Mesh(new T.BoxGeometry(3.8, .1, .24), new T.MeshLambertMaterial({ color: SUMMER ? 0x4a3b38 : 0xffffff })); snowy.position.y = 3.31; g.add(snowy); g.position.set(x, 0, z); g.rotation.y = a; scene.add(bake(g)); };
    // Painted one by one when a player comes near. The lettering needs the web fonts; without them after 3 seconds, ordinary letters will do.
    const todo = [[...FEST, 'fest'], ...BOARDS]; let fonts; hang = (px, pz) => { const far = b => Math.hypot(b[0] - px, b[1] - pz); let i = -1; todo.forEach((b, k) => { if (far(b) < (i < 0 ? 260 : far(todo[i]))) i = k; }); if (i < 0) return; const [b] = todo.splice(i, 1); (fonts ??= Promise.race([Promise.all([document.fonts.load('600 40px "Grenze Gotisch"', 'RIM'), document.fonts.load('700 40px "Alegreya Sans"', 'RIM')]), new Promise(ok => setTimeout(ok, 3000))]).catch(() => { })).then(() => b[3] === 'fest' ? festival() : paint(b)); };
  }
  const goldSnow = on => { snow.material.color.set(on ? 0xffd25e : 0xffffff); snow.material.size = on ? .28 : .13; };
  const markers = [];
  function marker(x, z) { const g = new T.Group(), m = new T.MeshBasicMaterial({ color: 0xa8322a }), pin = new T.Mesh(new T.SphereGeometry(.45, 16, 12), m), tip = new T.Mesh(new T.ConeGeometry(.4, .95, 16), m), dot = new T.Mesh(new T.SphereGeometry(.2, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff })); tip.rotation.x = Math.PI; tip.position.y = -.65; g.add(pin, tip); for (const s of [-1, 1]) { const d = dot.clone(); d.position.z = s * .32; g.add(d); } g.position.set(x, 4, z); scene.add(g); markers.push(g); return g; }

  // ---------- sky, sun and moon ----------
  const OUT = SUMMER ? [.42, 1.05] : [.46, .55], IN = [.85, .6]; // ambient light and sun or moon: outside, and in De Stip
  let sun, ambient, dome, tick = 0;
  function sky() {
    const t = canvasTex(1024, 1024, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, 0, h / 2); (SUMMER ? [[0, '#2f6fb0'], [.6, '#6ea9d6'], [.86, '#a9cbdc'], [.95, '#dcd8c0'], [1, '#e9d8b8']] : [[0, '#0b1026'], [.45, '#18204a'], [.8, '#33406d'], [1, '#4c5a86']]).forEach(c => l.addColorStop(...c)); g.fillStyle = l; g.fillRect(0, 0, w, h / 2); g.fillStyle = SUMMER ? '#e9d8b8' : '#4c5a86'; g.fillRect(0, h / 2, w, h / 2);
    });
    dome = new T.Group(); const ball = new T.Mesh(new T.SphereGeometry(1400, 32, 24), new T.MeshBasicMaterial({ map: t, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false })); ball.renderOrder = -1000; dome.add(ball);
    if (!SUMMER) { const p = []; for (let i = 0; i < 900; i++) { const a = Math.random() * 7, y = .12 + Math.random() * .88, r = Math.sqrt(1 - y * y); p.push(Math.cos(a) * r * 1300, y * 1300, Math.sin(a) * r * 1300); } const stars = glow(p, 0xc9d6ff, 7); stars.material.fog = false; stars.material.opacity = .8; stars.renderOrder = -999; dome.add(stars); }
    const disc = (size, inner, outer) => { const m = new T.SpriteMaterial({ map: canvasTex(256, 256, g => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, inner); r.addColorStop(.13, inner); r.addColorStop(.15, outer + '88'); r.addColorStop(.4, outer + '2a'); r.addColorStop(1, outer + '00'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }), fog: false, depthWrite: false, toneMapped: false }), o = new T.Sprite(m); o.scale.set(size, size, 1); o.position.copy(SUN).multiplyScalar(1250); o.renderOrder = -998; dome.add(o); };
    SUMMER ? disc(620, '#fffbe8', '#ffe2a0') : disc(420, '#f4f6ff', '#b9c8ff'); dome.children.forEach(o => { o.frustumCulled = false; }); scene.add(dome);
  }
  // The light keeps two shadow maps: a sharp one for close by and a wide one for further away. They follow the view, so they are drawn again as soon as the camera moves.
  function shine() {
    const c = camera.position, inside = c.x > 2500; dome.position.copy(c); [ambient.intensity, sun.intensity] = inside ? IN : OUT; if (inside || !sun.castShadow) return;
    sun.position.copy(SUN); const still = seenAt.distanceToSquared(c) < 1e-6 && Math.abs(seenTo.dot(camera.quaternion)) > .9999999; seenAt.copy(c); seenTo.copy(camera.quaternion); renderer.shadowMap.needsUpdate = !still || !(tick++ % 3); // drawing them is half the work, and every third picture is enough
  }

  const seenAt = new T.Vector3(), seenTo = new T.Quaternion();

  // The street around the player as a picture in six directions. It is drawn again every few metres, one direction per frame, into a second copy: the windows keep showing the first until that one is ready.
  const glass = { value: null }, around6 = { value: null }, aroundAt = { value: new T.Vector3() }, clear = { value: 0 }; let cubes = null, side = 6, wait = 0; const drawnAt = new T.Vector3(0, 1e6, 0);
  function mirror() {
    const c = camera.position; if (c.x > 2500 || !sun.castShadow || (COARSE && cubes && wait++ % 4)) return;
    if (!cubes) cubes = [0, 1].map(() => { const t = new T.WebGLCubeRenderTarget(COARSE ? 128 : 256, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), k = new T.CubeCamera(.3, 900, t); renderer.initRenderTarget(t); k.coordinateSystem = renderer.coordinateSystem; k.updateCoordinateSystem(); return k; });
    around6.value ||= cubes[0].renderTarget.texture; const k = cubes[1];
    if (side > 5) { if (Math.hypot(c.x - drawnAt.x, c.z - drawnAt.z) < (COARSE ? 18 : 7) && drawnAt.y < 1e5) return; side = 0; drawnAt.set(c.x, Math.min(c.y, 2.2), c.z); k.position.copy(drawnAt); k.updateMatrixWorld(true); }
    k.renderTarget.texture.generateMipmaps = side === 5; renderer.setRenderTarget(k.renderTarget, side); renderer.render(scene, k.children[side]); renderer.setRenderTarget(null);
    if (++side > 5) { cubes.reverse(); around6.value = cubes[0].renderTarget.texture; aroundAt.value.copy(drawnAt); clear.value = 1; }
  }
  function glassy(s) {
    Object.assign(s.uniforms, { glass, around6, aroundAt, clear, eye });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = ( modelMatrix * vec4( position, 1. ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace; uniform sampler2D glass; uniform samplerCube around6; uniform vec3 aroundAt, eye; uniform float clear;').replace('#include <opaque_fragment>', `#include <opaque_fragment>
      float pane = texture2D( glass, vEmissiveMapUv ).g * clear; if ( pane > .01 ) {
        vec3 see = normalize( vPlace - eye ), flatN = transformNormalByInverseViewMatrix( normal, viewMatrix );
        // Every pane hangs a tiny bit differently, so neighbours do not mirror exactly the same.
        vec2 which = floor( vEmissiveMapUv * vec2( 8., 4. ) ); flatN = normalize( flatN + ( fract( sin( vec3( dot( which, vec2( 12.9, 78.2 ) ), dot( which, vec2( 39.3, 11.1 ) ), dot( which, vec2( 73.1, 52.2 ) ) ) ) * 437.5 ) - .5 ) * .02 );
        vec3 way = reflect( see, flatN ), off = vPlace - aroundAt; float b = dot( off, way ), q = b * b - dot( off, off ) + 900.; if ( q > 0. && dot( off, off ) < 900. ) way = off + way * ( sqrt( q ) - b ); // as if the street stands 30 m around the player
        float bright = .2 + .8 * pow( 1. - max( dot( - see, flatN ), 0. ), 5. ); gl_FragColor.rgb = mix( gl_FragColor.rgb, textureCube( around6, way ).rgb, bright * pane );
      }`);
  }
  function init(data, canvas) {
    data.roads.push(GATES); map = data; box.push(...map.box); scene = new T.Scene();
    // Everything that is lit also casts and catches shadows, also what the game adds later. The ground only catches them.
    const add = scene.add; scene.add = (...list) => { for (const o of list) o.traverse(m => { if (m.isMesh && m.material.isMeshLambertMaterial) { m.receiveShadow = true; m.castShadow = !m.userData.ground && !m.material.transparent; } }); return add.apply(scene, list); };
    scene.fog = new T.FogExp2(SKY, .0027);  camera = new T.PerspectiveCamera(70, 1, .1, 1600); camera.rotation.order = 'YXZ';
    renderer = new T.WebGLRenderer({ canvas, antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, COARSE ? 1.4 : 1.75));
    renderer.toneMapping = T.CustomToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
    sky(); scene.add(ambient = new T.HemisphereLight(SUMMER ? 0xcfe0f5 : 0xbccaf0, SUMMER ? 0x8a8266 : 0x8a8fa6, OUT[0]), sun = new T.SunLight(SUMMER ? 0xffdfb0 : 0xc3d2ff, OUT[1]));
    { const c = sun.shadow.camera; c.near = 1; c.far = COARSE ? 90 : 130; sun.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048); sun.shadow.bias = -.0003; sun.shadow.normalBias = COARSE ? .3 : .16; sun.shadow.radius = 2.2; }
    network(); ground(); trees(); props(); sights(); hide(); boards();
    const sh = new T.Shape(); [[0, 1], [.95, 0], [.95, -.5], [0, .45], [-.95, -.5], [-.95, 0]].forEach((p, i) => i ? sh.lineTo(...p) : sh.moveTo(...p)); const cg = new T.ShapeGeometry(sh); cg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 7; i++) { const c = new T.Mesh(cg, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .92 - i * .1, side: T.DoubleSide, fog: false, depthWrite: false })); c.visible = false; c.renderOrder = 2; scene.add(c); chevrons.push(c); }
    const sp = []; for (let i = 0; i < (SUMMER ? 160 : matchMedia('(pointer: coarse)').matches ? 700 : 1400); i++) sp.push(rnd() * 60 - 30, rnd() * 24, rnd() * 60 - 30); snow = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(sp, 3)), new T.PointsMaterial({ color: 0xffffff, size: .13, map: softTex(), depthWrite: false, transparent: true, opacity: .95 })); snow.frustumCulled = false; scene.add(snow);
    sun.castShadow = true; addEventListener('resize', resize); resize();
  }
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  // Slow phones get fewer pixels instead of a jerky picture; it recovers when there is room again.
  let slow = 0, frames = 0; const best = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.6 : 1.75);
  function pace(ms) { if (ms > 250) return; slow += ms; if (++frames < 45) return; const avg = slow / frames, r = renderer.getPixelRatio(); slow = frames = 0; const to = avg > 30 ? Math.max(.8, r * .85) : avg < 18 ? Math.min(best, r * 1.08) : r; if (Math.abs(to - r) > .02) { renderer.setPixelRatio(to); resize(); } if (avg > 30 && sun.castShadow && to < best * .75) { sun.castShadow = false; } /* still slow: no more shadows this visit */ }
  function render(dt) { clock.value += dt; eye.value.copy(camera.position); detail(); chimneys(); const a = snow.geometry.attributes.position; for (let i = 1; i < a.array.length; i += 3) { a.array[i] -= dt * (SUMMER ? .2 : 1.7); if (a.array[i] < 0) a.array[i] += 24; } a.needsUpdate = true; snow.visible = camera.position.x < 2500; snow.position.set(Math.round(camera.position.x / 8) * 8, 0, Math.round(camera.position.z / 8) * 8); shine(); renderer.render(scene, camera); mirror(); }
  function pick(px, py) { const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), camera); const d = r.ray.direction, o = r.ray.origin; if (d.y > -.01) return null; const t = -o.y / d.y; return t > 70 ? null : [o.x + d.x * t, o.z + d.z * t]; }
  const toLL = (x, z) => ({ lat: map.origin[0] - z / map.origin[2], lng: map.origin[1] + x / map.origin[3] }), toXZ = (lat, lng) => [(lng - map.origin[1]) * map.origin[3], -(lat - map.origin[0]) * map.origin[2]];
  return { init, tread, summer: SUMMER, canvasTex, glow, set room(f) { room = f; }, hang: (x, z) => hang(x, z), around, at, set onTile(f) { onTile = f; }, all: () => around(500, 100, 1e5), secrets, goldSnow, render, pace, pick, blocked, route, showRoute, streetName, figure, avatar, nameTag, remove, bell, marker, markers, toLL, toXZ, nearestNode, get nodes() { return nodes; }, get scene() { return scene; }, get camera() { return camera; }, get map() { return map; }, get renderer() { return renderer; } };
})();
