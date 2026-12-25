// Turns raw Overpass JSON (c) OpenStreetMap contributors, ODbL into site/map.json.
// Usage: node tools/build-map.js <main.json> <trees.json> <river.json>
const fs=require('fs'),path=require('path');
const LAT0=51.6357,LON0=5.9647,KY=111250,KX=111320*Math.cos(LAT0*Math.PI/180);
const B={s:51.6262,n:51.6428,w:5.9545,e:5.9915};
const xy=p=>[(p.lon-LON0)*KX,-(p.lat-LAT0)*KY]; // x = east, z = south, metres
const box=[...xy({lon:B.w,lat:B.n}),...xy({lon:B.e,lat:B.s})];
const inside=p=>p[0]>=box[0]&&p[0]<=box[2]&&p[1]>=box[1]&&p[1]<=box[3];
const r=n=>Math.round(n*10)/10, flat=a=>a.flatMap(p=>[r(p[0]),r(p[1])]);
function simp(a,t){if(a.length<3)return a;let m=0,k=0;const A=a[0],Z=a[a.length-1],dx=Z[0]-A[0],dy=Z[1]-A[1],L=Math.hypot(dx,dy);
 for(let i=1;i<a.length-1;i++){const d=L<1e-6?Math.hypot(a[i][0]-A[0],a[i][1]-A[1]):Math.abs((a[i][0]-A[0])*dy-(a[i][1]-A[1])*dx)/L;if(d>m){m=d;k=i}}
 return m>t?[...simp(a.slice(0,k+1),t).slice(0,-1),...simp(a.slice(k),t)]:[A,Z]}
function clip(poly){const E=[[0,box[0],1],[0,box[2],-1],[1,box[1],1],[1,box[3],-1]];
 for(const [ax,v,s] of E){const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],ia=(a[ax]-v)*s>=0,ib=(b[ax]-v)*s>=0;
  if(ia)out.push(a);if(ia!==ib){const t=(v-a[ax])/(b[ax]-a[ax]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}}poly=out;if(!poly.length)break}return poly}
const ring=a=>{const f=a[0],l=a[a.length-1];return f[0]===l[0]&&f[1]===l[1]?a.slice(0,-1):a};
function join(ways){const o=[];ways=ways.map(w=>w.slice());const eq=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.02;
 while(ways.length){let c=ways.pop(),go=true;while(go&&!eq(c[0],c[c.length-1])){go=false;for(let i=0;i<ways.length;i++){const w=ways[i],e=c[c.length-1];
  if(eq(w[0],e)||eq(w[w.length-1],e)){if(!eq(w[0],e))w.reverse();c=c.concat(w.slice(1));ways.splice(i,1);go=true;break}}}o.push(c)}return o}
const rd=i=>JSON.parse(fs.readFileSync(process.argv[i])).elements;
const extra=rd(3),main=[...rd(2).filter(e=>e.type!=='relation'),...rd(4)];
const out={origin:[LAT0,LON0,KY,KX],box:box.map(r),roads:[],buildings:[],water:[],areas:[],streams:[],trees:[],hedges:[]};
const W={secondary:7,tertiary:7,unclassified:5,residential:5.5,living_street:5,service:3.5,track:3,cycleway:2.5,footway:1.8,path:1.5,pedestrian:4,primary:8,trunk:10};
// Keep points where two ways meet, so the road network stays connected after simplifying.
const use=new Map(),K=p=>p[0].toFixed(2)+','+p[1].toFixed(2);
for(const e of main)if(e.tags?.highway&&e.geometry)for(const p of e.geometry.map(xy))use.set(K(p),(use.get(K(p))||0)+1);
function road(run){const o=[];let s=0;for(let i=1;i<run.length;i++)if(i===run.length-1||use.get(K(run[i]))>1){const q=simp(run.slice(s,i+1),.3);o.push(...(o.length?q.slice(1):q));s=i}return o}
for(const e of main){const t=e.tags||{};
 if(e.type==='relation'){if(t.natural==='water'){const g=k=>join(e.members.filter(m=>m.role===k&&m.geometry?.some(Boolean)).map(m=>m.geometry.filter(Boolean).map(xy))).map(c=>clip(ring(c))).filter(c=>c.length>2).map(c=>flat(simp(c,.8)));const o=g('outer');if(o.length)out.water.push({o,i:g('inner')})}continue}
 if(!e.geometry)continue;const g=e.geometry.map(xy);
 if(t.highway&&W[t.highway]&&t.area!=='yes'){let run=[];const push=()=>{if(run.length>1)out.roads.push({k:t.highway,w:W[t.highway],n:t.name||'',p:flat(road(run))});run=[]};for(const p of g)inside(p)?run.push(p):push();push()}
 else if(t.building){if(!g.every(inside))continue;const p=ring(g);const c={p:flat(simp([...p,p[0]],.4).slice(0,-1))};if(c.p.length<6)continue;
  const h=parseFloat(t.height)||(+t['building:levels']||0)*3;if(h)c.h=r(h);if(t.name)c.n=t.name;if(/shed|garage|barn|farm_aux|greenhouse|industrial/.test(t.building))c.t=t.building;out.buildings.push(c)}
 else if(t.waterway==='stream'||t.waterway==='ditch'){if(t.tunnel||!g.some(inside))continue;const p=g.filter(inside);if(p.length>1)out.streams.push(flat(simp(p,.5)))}
 else if(t.natural==='tree_row'){const p=g.filter(inside);for(let i=1;i<p.length;i++){const L=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);for(let d=0;d<L;d+=9)out.trees.push(r(p[i-1][0]+(p[i][0]-p[i-1][0])*d/L),r(p[i-1][1]+(p[i][1]-p[i-1][1])*d/L))}}
 else{const k=t.natural||t.leisure||t.landuse;if(!k)continue;const c=clip(ring(g));if(c.length<3)continue;const f=flat(simp([...c,c[0]],.8).slice(0,-1));if(f.length<6)continue;
  if(k==='water')out.water.push({o:[f],i:[]});else if(/^(wood|forest|scrub|meadow|grass|farmland|orchard|cemetery|pitch|park|playground|heath|farmyard|garden)$/.test(k))out.areas.push({k:k==='wood'?'forest':k,p:f})}}
for(const e of extra){if(e.type==='node'){const p=xy(e);if(inside(p))out.trees.push(...p.map(r))}else if(e.geometry){const p=e.geometry.map(xy).filter(inside);if(p.length>1)out.hedges.push(flat(simp(p,.5)))}}
// Roads, water and land go in map.json, which loads first. Houses, trees and hedges go in blocks that load when a player comes near.
const TILE=320,tiles={},tileOf=(x,z)=>{const k=Math.floor(x/TILE)+'_'+Math.floor(z/TILE);return tiles[k]??={buildings:[],trees:[],hedges:[]}};
for(const b of out.buildings)tileOf(b.p[0],b.p[1]).buildings.push(b);
for(let i=0;i<out.trees.length;i+=2)tileOf(out.trees[i],out.trees[i+1]).trees.push(out.trees[i],out.trees[i+1]);
for(const h of out.hedges)tileOf(h[0],h[1]).hedges.push(h);
const dir=path.join(__dirname,'../site/tiles');fs.mkdirSync(dir,{recursive:true});for(const f of fs.readdirSync(dir))if(/^-?\d+_-?\d+\.json$/.test(f))fs.unlinkSync(path.join(dir,f));
for(const k in tiles)fs.writeFileSync(path.join(dir,k+'.json'),JSON.stringify(tiles[k]));
const {buildings,trees,hedges,...core}=out;fs.writeFileSync(path.join(__dirname,'../site/map.json'),JSON.stringify({...core,tile:TILE,tiles:Object.keys(tiles)}));
for(const k in out)console.log(k,out[k].length);console.log(fs.statSync(path.join(__dirname,'../site/map.json')).size, out.box);
// reachability
const key=(x,z)=>Math.round(x)+','+Math.round(z),G={};for(const w of out.roads)for(let i=2;i<w.p.length;i+=2){const a=key(w.p[i-2],w.p[i-1]),b=key(w.p[i],w.p[i+1]);(G[a]??=[]).push(b);(G[b]??=[]).push(a)}
const near=q=>Object.keys(G).reduce((b,k)=>{const[x,z]=k.split(',').map(Number),d=Math.hypot(x-q[0],z-q[1]);return d<b[1]?[k,d]:b},['',1e9]);
const P={tower:[51.63575,5.96463],statue:[51.63594,5.9649],linde:[51.63232,5.9686],cross:[51.63258,5.96545],football:[51.63877,5.96727],lock:[51.63989,5.9817],chapel:[51.63085,5.98966],bookcase:[51.63059,5.97049],bergjes:[51.6335,5.977]};
const st=near(xy({lat:P.tower[0],lon:P.tower[1]}))[0],D={[st]:0},q=[st];while(q.length){const c=q.shift();for(const n of G[c])if(!(n in D)){D[n]=D[c]+1;q.push(n)}}
for(const k in P){const v=xy({lat:P[k][0],lon:P[k][1]}),n=near(v);console.log(k,v.map(r).join(),'road dist',n[1].toFixed(0),'reachable',n[0] in D)}
