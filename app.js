{
const VER = 19;
if (window.APPV !== VER) {   // pagina și scriptul sunt din versiuni diferite (cache): o singură reîncărcare curată
  let t = 0; try { t = +sessionStorage.getItem('amestec') || 0; sessionStorage.setItem('amestec', t + 1); } catch { t = 1; }
  if (t < 1) { location.replace(location.pathname + '?r=' + Date.now()); throw Error('versiuni amestecate'); }
} else try { sessionStorage.removeItem('amestec'); } catch { }
const $ = id => document.getElementById(id), LS = 'ortofoto.v1';
const DEF = { h: 50, mode: 'through', speed: 4, interval: 2, obst: '', front: 80, side: 70, cross: false, margin: true, follow: false, auto: true, angle: 0, pitch: -90, pitch2: -70, mp: 12, maxMin: 18 };
/* Ce a fixat pilotul: fh înălțimea, fg ținta în cm/px (0: urmează înălțimea), fv viteza, fi intervalul, fm rezoluția camerei. Restul e recomandat și se recalculează.
   Terenurile salvate înainte nu au aceste semne: valorile lor diferite de cele implicite se socotesc fixate. */
const norm = o => { if (o.fh === undefined) Object.assign(o, { fh: +o.h !== DEF.h, fg: 0, fv: +o.speed !== DEF.speed, fi: +o.interval !== DEF.interval, fm: +o.mp !== DEF.mp }); return o; };
const COL = ['#ffe100', '#ff5ad1', '#4df0ff', '#ff9a3d', '#9dff57', '#c9a6ff'];
let S = { view: [45.9, 25, 7], layer: 'sat', cur: { name: '', poly: [], home: null, o: norm({ ...DEF }) } };
/* Terenul în lucru și harta țin de fila aceasta (sessionStorage); o filă nouă pornește de la ultima stare scrisă în localStorage. */
try { const x = JSON.parse(sessionStorage.getItem(LS) || localStorage.getItem(LS)); if (x?.cur) { const { saved, ...y } = x; S = { ...S, ...y, cur: { ...S.cur, ...x.cur, o: norm({ ...DEF, ...x.cur.o }) } }; } } catch { }
let noStore = false; const store = () => { const t = JSON.stringify(S); try { sessionStorage.setItem(LS, t); } catch { } try { localStorage.setItem(LS, t); } catch { noStore = true; } };
/* Terenurile salvate sunt comune tuturor filelor: se citesc din nou înainte de fiecare scriere, deci o filă veche nu le suprascrie.
   Fiecare are t, ora salvării. gone: terenurile șterse, ca lista unei versiuni vechi a paginii să nu le readucă. */
const LT = 'ortofoto.terenuri'; let mem = { items: [], gone: [] };
const saved = {
  read() {
    let d = mem, old = [], nou = false; try { d = JSON.parse(localStorage.getItem(LT)) || { items: [], gone: [] }; old = JSON.parse(localStorage.getItem(LS))?.saved || []; } catch { }
    for (const s of old) if (s?.poly && !d.items.some(x => x.name === s.name) && !d.gone.includes(JSON.stringify(s))) { d.items.push(s); nou = true; }
    mem = d; if (nou) this.write(d); return d;
  },
  write(d) { mem = d; try { localStorage.setItem(LT, JSON.stringify(d)); } catch { noStore = true; } },
  put(s) { const d = this.read(), i = d.items.findIndex(x => x.name === s.name); i >= 0 ? d.items[i] = s : d.items.unshift(s); this.write(d); },
  del(name) { const d = this.read(), s = d.items.find(x => x.name === name); if (!s) return; d.items = d.items.filter(x => x !== s); d.gone = [JSON.stringify(s), ...d.gone].slice(0, 50); this.write(d); }
};
saved.read();   // mută lista din formatul vechi înainte ca store() să îl rescrie
let ms = [], mHome = null, mDem = '', mKey = '';   // misiuni deschise din KMZ: rămân doar în memorie
let plan = null, sel = null, tool = '', undo = [], saver = null, hintT;
const C = () => S.cur, ro = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d + 0).toLocaleString('ro-RO', { maximumFractionDigits: d, minimumFractionDigits: d });
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const hint = (t, ms) => { clearTimeout(hintT); $('hint').textContent = t; if (ms) hintT = setTimeout(steady, ms); };
function steady() {
  const n = C().poly.length; if (ms.length) return hint(tool === 'home' ? 'Atinge locul din care decolezi.' : 'Atinge un punct ca să vezi înălțimea și direcția camerei.');
  hint(tool === 'draw' ? (n < 3 ? (n ? `Colțul ${n} este pus. Atinge locul următorului.` : phone.matches ? 'Atinge fiecare colț al terenului. Trage ca să muți harta.' : 'Atinge harta la fiecare colț al terenului, cu degetul sau creionul. Trage ca să muți harta.') : 'Atinge pentru încă un colț sau apasă Gata.') : tool === 'home' ? 'Atinge locul din care decolezi.' : n ? '' : 'Caută locul, apoi apasă Desenează și atinge colțurile terenului.');
}

/* Vârful creionului și degetul tremură câțiva pixeli. Cu pragul implicit de 3 px, Leaflet lua atingerea drept tragere și pierdea punctul. */
if (navigator.maxTouchPoints > 1) L.Draggable.mergeOptions({ clickTolerance: 8 });
/* Harta pornește mereu de la ultima poziție și ultimul zoom. */
const map = L.map('map', { zoomControl: false, maxZoom: 21, tap: false, doubleClickZoom: false, preferCanvas: true }).setView(S.view.slice(0, 2), S.view[2]);
L.control.zoom({ position: 'bottomright' }).addTo(map); L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map); map.attributionControl.setPrefix('');
map.on('moveend', () => { const c = map.getCenter(); S.view = [c.lat, c.lng, map.getZoom()]; store(); });
const Grid = L.GridLayer.extend({ createTile() { return el('div', { className: 'gridtile' }); } }); new Grid({ zIndex: 0, maxZoom: 21 }).addTo(map);
const TILES = {
  sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, crossOrigin: true, attribution: 'Imagini: Esri, Maxar, Earthstar Geographics' }),
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, crossOrigin: true, attribution: '© OpenStreetMap' })
};
let okT = 0, badT = 0;
for (const t of Object.values(TILES)) { t.on('tileload', () => { okT++; $('foot').textContent = ''; }); t.on('tileerror', () => { if (++badT > 3 && !okT) $('foot').textContent = 'Imaginea de fundal nu se poate încărca aici. Conturul din coordonate și calculele funcționează.'; }); }
function lab(id, t, k, i) { const b = $(id); b.setAttribute('aria-label', t); b.querySelector('span').textContent = t; b.querySelector('small').textContent = k; if (i) b.querySelector('use').setAttribute('href', '#i-' + i); }
function layer() { for (const [k, t] of Object.entries(TILES)) k === S.layer ? t.addTo(map) : t.remove(); S.layer === 'sat' ? lab('layer', 'Străzi', 'Străzi') : lab('layer', 'Satelit', 'Satelit'); }
$('layer').onclick = () => { S.layer = S.layer === 'sat' ? 'osm' : 'sat'; layer(); store(); };

/* Cote teren: Terrain Tiles (AWS Open Data), în Europa din EU-DEM, pas de circa 30 m. */
const Dem = (() => {
  const Z = 13, N = 2 ** Z, tiles = new Map();
  const px = (la, lo) => { const s = Math.sin(la * Math.PI / 180); return [(lo / 360 + .5) * N * 256, (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N * 256]; };
  const load = (x, y) => { const k = x + '/' + y; if (!tiles.has(k)) tiles.set(k, (async () => {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${k}.png`); if (!r.ok) throw 0;
    const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = el('canvas', { width: 256, height: 256 }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0);
    const d = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536); for (let i = 0; i < 65536; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; tiles.set(k, h);
  })().catch(() => { tiles.delete(k); throw 0; })); return tiles.get(k); };
  const one = (X, Y) => { const h = tiles.get((X >> 8) + '/' + (Y >> 8)); return h instanceof Float32Array ? h[(Y & 255) * 256 + (X & 255)] : null; };
  const get = (la, lo) => { let [x, y] = px(la, lo); x -= .5; y -= .5; const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, v = [one(X, Y), one(X + 1, Y), one(X, Y + 1), one(X + 1, Y + 1)]; return v.includes(null) ? null : (v[0] * (1 - a) + v[1] * a) * (1 - b) + (v[2] * (1 - a) + v[3] * a) * b; };
  const need = pts => { const P = pts.map(p => px(...p)), x = P.map(p => p[0]), y = P.map(p => p[1]), J = []; for (let i = Math.floor((Math.min(...x) - 60) / 256); i <= (Math.max(...x) + 60) / 256; i++) for (let j = Math.floor((Math.min(...y) - 60) / 256); j <= (Math.max(...y) + 60) / 256; j++) J.push(load(i, j)); return J.length > 40 ? Promise.reject(0) : Promise.all(J.filter(p => p.then)); };
  return { get, need };
})();
let demState = '', demKey = '';
function askDem() {
  const pts = [...C().poly, ...(C().home ? [C().home] : [])], k = JSON.stringify(pts); if (C().poly.length < 3 || k === demKey) return; demKey = k; demState = 'load';
  Dem.need(pts).then(() => { if (k === demKey) { demState = 'ok'; calc(); } }, () => { if (k === demKey) { demState = 'bad'; demKey = ''; calc(false); } });
}

/* Editare */
const lay = L.layerGroup().addTo(map), route = L.layerGroup().addTo(map), icon = (c, s, t = '') => L.divIcon({ className: c, iconSize: [s, s], html: t });
const snap = () => { undo.push(JSON.stringify([C().poly, C().home])); if (undo.length > 60) undo.shift(); $('undo').disabled = false; };
function edit() { draw(); calc(); store(); steady(); }
function draw() {
  lay.clearLayers(); const P = C().poly;
  if (P.length > 1) L.polygon(P, { color: '#fff', weight: 3, fillColor: '#1240e0', fillOpacity: .13, interactive: false }).addTo(lay);
  P.forEach((p, i) => {
    const m = L.marker(p, { icon: icon('vx' + (i === sel ? ' sel' : ''), 28), draggable: true, keyboard: false, zIndexOffset: 500 }).addTo(lay);
    m.on('click', () => { if (Date.now() - tapAt < 700) return; sel = sel === i ? null : i; draw(); }); m.on('dragstart', snap); m.on('dragend', () => { const q = m.getLatLng(); P[i] = [q.lat, q.lng]; edit(); });
    if (P.length > 2 || i < P.length - 1) { const n = P[(i + 1) % P.length], k = L.marker([(p[0] + n[0]) / 2, (p[1] + n[1]) / 2], { icon: icon('mid', 18), draggable: true, keyboard: false }).addTo(lay);
      k.on('dragstart', snap); k.on('dragend', () => { const q = k.getLatLng(); P.splice(i + 1, 0, [q.lat, q.lng]); sel = null; edit(); }); }
  });
  if (C().home) { const m = L.marker(C().home, { icon: icon('home', 34, 'D'), draggable: true, keyboard: false, zIndexOffset: 900, title: 'Decolare' }).addTo(lay); m.on('dragstart', snap); m.on('dragend', () => { const q = m.getLatLng(); C().home = [q.lat, q.lng]; edit(); }); }
  $('delv').hidden = sel == null; $('clr').hidden = !P.length;
}
function setTool(t) { tool = tool === t ? '' : t; $('draw').setAttribute('aria-pressed', tool === 'draw'); tool === 'draw' ? lab('draw', 'Gata', 'Gata', 'ok') : lab('draw', 'Desenează', 'Desen', 'pen'); $('home').setAttribute('aria-pressed', tool === 'home'); steady(); }
/* Harta pe tot ecranul. Safari de pe iPhone nu oferă Fullscreen API pentru pagini, deci harta se întinde prin CSS. */
const phone = matchMedia('(max-width:600px),(max-height:480px)');
function full(on) {
  if (on === document.body.classList.contains('full')) return; document.body.classList.toggle('full', on); $('full').setAttribute('aria-pressed', on);
  on ? lab('full', 'Ieși din tot ecranul', 'Ieși', 'less') : lab('full', 'Tot ecranul', 'Mărește', 'full'); map.invalidateSize({ animate: false });
}
$('full').onclick = () => full(!document.body.classList.contains('full'));
$('fb').onclick = () => { $('find').classList.add('open'); $('q').focus(); }; $('fx').onclick = () => $('find').classList.remove('open');
$('clr').onclick = () => { snap(); C().poly = []; sel = null; edit(); hint('Am șters conturul. „Înapoi” îl readuce.', 4000); };
$('draw').onclick = () => { setTool('draw'); if (tool === 'draw') { if (phone.matches) full(true); } else if (document.body.classList.contains('full')) { full(false); if (C().poly.length > 1) fit(); } }; $('home').onclick = () => setTool('home');
let tapAt = 0, down = null; const fingers = new Set();
const box = map.getContainer(), isMap = t => !t.closest('.leaflet-marker-icon,.leaflet-control,.leaflet-popup');
box.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; if (e.isPrimary) fingers.clear(); fingers.add(e.pointerId); down = fingers.size === 1 && isMap(e.target) ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), ll: map.mouseEventToLatLng(e) } : null; }, true);
addEventListener('pointercancel', e => { fingers.delete(e.pointerId); down = null; }, true);
addEventListener('pointerup', e => {   // cu o unealtă activă, atingerea se recunoaște aici, fără să depindă de evenimentul click din Safari
  fingers.delete(e.pointerId); const d = down; if (!d || d.id !== e.pointerId) return; down = null;
  if (tool && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 16 && Date.now() - d.t < 1200) { tapAt = Date.now(); onTap(d.ll); }
}, true);
map.on('click', e => { if (Date.now() - tapAt > 700) onTap(e.latlng); });
function onTap(q) { const p = [q.lat, q.lng]; if (ms.length) { if (tool === 'home') { mHome = p; setTool('home'); showM(); } } else if (tool === 'draw') { snap(); C().poly.push(p); edit(); } else if (tool === 'home') { snap(); C().home = p; setTool('home'); edit(); } else if (sel != null) { sel = null; draw(); } else if (!C().poly.length) { hint('Apasă întâi „Desenează”, apoi atinge colțurile terenului.', 6000); $('draw').classList.add('look'); setTimeout(() => $('draw').classList.remove('look'), 2500); } }
$('undo').onclick = () => { const u = undo.pop(); if (u) [C().poly, C().home] = JSON.parse(u); sel = null; $('undo').disabled = !undo.length; edit(); };
$('delv').onclick = () => { snap(); C().poly.splice(sel, 1); sel = null; edit(); };
const fit = () => { if (ms.length) return fitM(); const P = [...C().poly, ...(C().home ? [C().home] : [])]; if (P.length > 1) map.fitBounds(P, { paddingTopLeft: [30, 80], paddingBottomRight: [55, 75], maxZoom: 19 }); else hint('Nu există încă un teren pe hartă.', 3000); }; $('fit').onclick = fit;
let me; $('gps').onclick = () => { const no = () => hint('Nu am primit poziția. Verifică permisiunea de localizare din Safari sau caută locul după nume.', 6000); if (!navigator.geolocation) return no(); hint('Caut poziția…'); navigator.geolocation.getCurrentPosition(g => { const p = [g.coords.latitude, g.coords.longitude]; me?.remove(); me = L.marker(p, { icon: icon('me', 20), interactive: false }).addTo(map); map.setView(p, 18); hint(`Poziție cu precizie de ${ro(g.coords.accuracy)} m.`, 4000); }, no, { enableHighAccuracy: true, timeout: 15000 }); };

/* Coordonate: Stereo 70 (EPSG:3844, precizie circa 3 m) sau grade */
proj4.defs('S70', '+proj=sterea +lat_0=46 +lon_0=25 +k=0.99975 +x_0=500000 +y_0=500000 +ellps=krass +towgs84=2.329,-147.042,-92.08,0.309,-0.325,-0.497,5.69 +units=m +no_defs');
function pair(line) {
  let t = line.trim(); if (!/\d/.test(t)) return null;
  let m = t.match(/-?\d+(?:[.,]\d+)?/g); if (/\d\s*,\s+-?\d|^-?\d+\.\d+,-?\d+\.\d+$/.test(t)) m = t.replace(/,/g, ' ').match(/-?\d+(?:\.\d+)?/g);
  m = (m || []).map(x => +x.replace(',', '.')); const big = m.filter(x => x > 100000 && x < 1000000);
  if (big.length >= 2) { const [N, E] = big, w = proj4('S70', 'WGS84', [E, N]); return w[1] > 43 && w[1] < 49 && w[0] > 19 && w[0] < 31 ? [w[1], w[0]] : null; }
  const g = m.filter((x, i) => m.length < 3 || i >= m.length - 2); return g.length === 2 && Math.abs(g[0]) <= 90 && Math.abs(g[1]) <= 180 && !Number.isInteger(g[0]) ? g : null;
}
function setPoly(P) { if (tool) setTool(tool); const a = P[0], b = P[P.length - 1]; if (P.length > 3 && Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7) P.pop(); snap(); C().poly = P; sel = null; edit(); fit(); }
$('useco').onclick = () => { const r = $('coords').value.split('\n').filter(x => x.trim()), P = r.map(pair), bad = P.findIndex(p => !p); if (bad >= 0) return hint(`Nu înțeleg linia ${bad + 1}: „${r[bad].slice(0, 40)}”.`, 7000); if (P.length < 3) return hint('Sunt necesare cel puțin 3 puncte.', 4000); setPoly(P); hint('Contur preluat. Verifică pe hartă că este în locul corect.', 5000); };
$('kmlb').onclick = () => $('kml').click();
$('kml').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const t = await f.text(); let P; if (t.trim()[0] === '{') { const walk = g => !g ? null : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.type === 'LineString' ? g.coordinates : walk(g.geometry) || (g.features || g.geometries || []).map(walk).find(Boolean); P = walk(JSON.parse(t)); } else { const x = new DOMParser().parseFromString(t, 'text/xml'), c = x.querySelector('Polygon coordinates, LinearRing coordinates, LineString coordinates'); P = c.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number)); } P = P.map(p => [+p[1], +p[0]]); if (P.length < 3 || P.length > 500 || P.flat().some(n => !isFinite(n)) || P.some(p => Math.abs(p[0]) > 85)) throw 0; setPoly(P); } catch { hint('Nu am găsit un contur în fișier. Merg KML (nu KMZ) și GeoJSON în grade.', 6000); } };
$('find').onsubmit = async e => { e.preventDefault(); const t = $('q').value.trim(); if (!t) return; $('q').blur(); $('find').classList.remove('open'); const p = pair(t); if (p) return map.setView(p, 18); hint('Caut…'); try { const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=ro&q=' + encodeURIComponent(t))).json(); if (!r[0]) return hint('Nu am găsit locul.', 4000); map.fitBounds([[+r[0].boundingbox[0], +r[0].boundingbox[2]], [+r[0].boundingbox[1], +r[0].boundingbox[3]]], { maxZoom: 18 }); steady(); } catch { hint('Căutarea după nume are nevoie de internet și nu merge în această pagină. Poți scrie coordonate.', 6000); } };

/* Setări */
/* Valori numerice: r = limitele, s = pasul butoanelor, d = zecimale. cm/px este înălțimea, văzută prin cameră, până când pilotul le fixează pe amândouă (vezi adjust). */
const NUM = {
  gsd: { t: 'Rezoluția', u: 'cm/px', d: 2, s: .1, r: () => C().o.fh ? [Drona.gsd(Drona.inaltime[0], 48), Drona.gsd(Drona.inaltime[1], 12)] : Drona.inaltime.map(h => Drona.gsd(h, +C().o.mp)) },
  h: { t: 'Înălțimea', u: 'm', d: 1, s: 1, r: () => Drona.inaltime }, speed: { t: 'Global Speed', u: 'm/s', d: 1, s: .5, r: () => Drona.viteza },
  front: { t: 'Suprapunerea frontală', u: '%', d: 0, s: 1, r: () => [60, 90] }, side: { t: 'Suprapunerea laterală', u: '%', d: 0, s: 1, r: () => [50, 90] },
  angle: { t: 'Direcția', u: '°', d: 0, s: 1, r: () => [0, 179] }, pitch: { t: 'Înclinarea', u: '°', d: 0, s: 1, r: () => [-90, -60] }, pitch2: { t: 'Înclinarea', u: '°', d: 0, s: 1, r: () => [-90, -45] },
  maxMin: { t: 'Durata', u: 'min', d: 0, s: 1, r: () => Drona.minute }
};
const IDS = Object.keys(DEF), BOX = {}, rd = (v, d) => Math.round(v * 10 ** d) / 10 ** d, val = k => k === 'gsd' ? C().o.fh && C().o.fg || Drona.gsd(+C().o.h, +C().o.mp) : +C().o[k], say = (k, v) => ro(v, v === Math.round(v) ? 0 : NUM[k].d);
let note = '';
const clampH = h => Math.min(Drona.inaltime[1], Math.max(Drona.inaltime[0], rd(h, 1)));
/* Recalculează tot ce nu e fixat: înălțimea, 12 sau 48 MP după țintă, viteza și intervalul la care se păstrează suprapunerea. */
function adjust() {
  const o = C().o, ob = parseFloat(String(o.obst).replace(',', '.')) || 0; if (!o.fm) o.mp = 12;
  if (!o.fh) o.h = clampH(o.fg ? Drona.h(o.fg, +o.mp) : Math.max(DEF.h, ob + 20));
  if (o.fh && o.fg && !o.fm && Drona.gsd(+o.h, 12) > o.fg * 1.005) o.mp = 48;
  const m = Drona.interval[+o.mp], iv = o.mode === 'interval', step = Drona.lung * o.h * (1 - o.front / 100); fixT();
  if (!o.fv) o.speed = o.mode === 'stop' ? DEF.speed : Math.max(Drona.viteza[0], Math.min(DEF.speed, Math.floor(step / (iv ? o.fi ? o.interval : m : m + .5) * 10 + 1e-6) / 10));
  if (!o.fi) o.interval = bestT(step, +o.speed);
}
function fixBox() {
  const o = C().o, B = $('fix'), iv = o.mode === 'interval', got = Drona.gsd(+o.h, +o.mp), cm = x => say('gsd', rd(x, 2)), mt = x => say('h', rd(x, 1)), step = iv ? o.speed * o.interval : Drona.lung * o.h * (1 - o.front / 100), msg = (c, t, b, f) => { const x = el(c === 'soft' ? 'p' : 'div', { className: c }, t); if (b) x.append(el('br'), el('button', { type: 'button', textContent: b, onclick: f })); B.append(x); };
  for (const [k, on] of [['gsd', o.fg], ['h', o.fh], ['speed', o.fv]]) { const l = $('quick').querySelector(`[data-q=${k}]`); l.classList.toggle('fx', !!on); l.lastElementChild.textContent = on ? 'fixat' : 'recomandat'; }
  B.textContent = ''; msg('soft', `Linii la ${ro(Drona.lat * o.h * (1 - o.side / 100), 1)} m, poze la ${ro(step, 1)} m, ${o.mp} MP.`);
  if (o.fh && o.fg) {
    if (got > o.fg * 1.005) { const H = Math.floor(Drona.h(o.fg, 48) * 10) / 10, up = +o.mp === 12 && Drona.gsd(+o.h, 48) <= o.fg * 1.005;
      up ? msg('msg warn', `La ${mt(o.h)} m, cu 12 MP: ${cm(got)} cm/px, nu ${cm(o.fg)}.`, 'Pune 48 MP', () => { o.fm = false; redo(); })
        : msg('msg warn', `La ${mt(o.h)} m obții cel mult ${cm(Drona.gsd(+o.h, 48))} cm/px. ` + (H >= Drona.inaltime[0] ? `Pentru ${cm(o.fg)} cm/px: cel mult ${mt(H)} m.` : `${cm(o.fg)} cm/px nu se atinge nici la ${Drona.inaltime[0]} m.`), H >= Drona.inaltime[0] ? `Pune ${mt(H)} m` : '', () => setNum('h', H));
    } else if (got < o.fg * .98) msg('soft', `Obții ${cm(got)} cm/px, mai fin. Exportă ortofotoplanul la ${cm(o.fg)}.`);
  }
  if (+o.mp === 48) msg('soft', `48 MP: minimum ${Drona.interval[48]} s între poze, zbor mai lent. Detaliul real poate fi sub cel calculat.`);
  if (!o.fv && o.speed < DEF.speed) msg('soft', `Viteză coborâtă la ${ro(o.speed, 1)} m/s, pentru suprapunere.`);
  if (o.fh || o.fg || o.fv || o.fi || o.fm) B.append(el('button', { type: 'button', textContent: 'Revino la recomandare', onclick: () => { note = ''; Object.assign(o, { fh: false, fg: 0, fv: false, fi: false, fm: false }); redo(); } }));
}
function redo() { adjust(); form(); calc(); store(); }
function setNum(k, v) {   // întoarce false dacă valoarea a trebuit limitată
  const { t, u, d, r } = NUM[k], [a, b] = r(); if (b <= 0 && v > 0) v = -v;
  const w = Math.min(b, Math.max(a, v)), cut = rd(w, d) !== rd(v, d); note = '';
  if (cut) note = `${t} poate fi între ${say(k, rd(a, d))} și ${say(k, rd(b, d))} ${u}${k === 'gsd' && !C().o.fh ? ` la ${C().o.mp} MP, adică ${ro(Drona.inaltime[0])}–${ro(Drona.inaltime[1])} m înălțime` : ''}. Am pus ${say(k, rd(w, d))} ${u}.`;
  if (cut) hint(note, 7000);
  const o = C().o; if (k === 'gsd') o.fg = rd(w, d) || w; else o[k] = rd(w, d); if (k === 'h') o.fh = true; if (k === 'speed') o.fv = true;
  redo(); return !cut;
}
function numBox(k, label) {   // câmp tastabil: se aplică după o scurtă pauză, la Enter sau la ieșirea din câmp
  const e = el('input', { type: 'text', inputMode: 'decimal', enterKeyHint: 'done', autocomplete: 'off', className: 'n' }); e.setAttribute('aria-label', label); let T = 0, dirty = false;
  const num = () => { const t = e.value.trim().replace(',', '.').replace('−', '-'); return /^-?\d*\.?\d+\.?$|^-?\d+\.$/.test(t) ? parseFloat(t) : NaN; };
  e.onfocus = () => setTimeout(() => document.activeElement === e && e.setSelectionRange(0, 99), 30);
  e.oninput = () => { dirty = true; clearTimeout(T); T = setTimeout(() => { const v = num(), [a, b] = NUM[k].r(), w = b <= 0 && v > 0 ? -v : v; if (w >= a && w <= b) setNum(k, v); }, 600); };
  e.onchange = e.onblur = () => { clearTimeout(T); if (dirty) { dirty = false; const v = num(); if (isNaN(v)) { note = 'Scrie un număr, de exemplu 2,5.'; hint(note, 5000); form(); } else if (k === 'gsd' || k === 'h' || rd(v, NUM[k].d) !== rd(val(k), NUM[k].d)) setNum(k, v); } e.value = say(k, rd(val(k), NUM[k].d)); };
  e.onkeydown = x => { if (x.key === 'Enter') e.blur(); }; (BOX[k] ||= []).push(e); return e;
}
for (const f of document.querySelectorAll('.num')) {
  const k = f.dataset.k, name = f.firstChild.textContent, n = NUM[k], step = q => () => setNum(k, rd((Math[q > 0 ? 'floor' : 'ceil'](rd(rd(val(k), n.d) / n.s, 4)) + q) * n.s, n.d)), R = el('input', { type: 'range', id: k, min: n.r()[0], max: n.r()[1], step: k === 'gsd' ? .01 : k === 'speed' ? .1 : n.s });
  R.setAttribute('aria-label', name); R.oninput = () => setNum(k, +R.value); const btn = (t, l, q) => { const b = el('button', { type: 'button', textContent: t, onclick: step(q) }); b.setAttribute('aria-label', `${l}: ${name}`); return b; };
  f.append(el('span', { className: 'v' }, numBox(k, name), el('small', { textContent: n.u })), btn('−', 'Scade', -1), R, btn('+', 'Crește', 1));
}
for (const [k, t] of [['gsd', 'cm pe pixel'], ['h', 'înălțime, m'], ['speed', 'viteză, m/s']]) { const l = el('label', {}, numBox(k, t), t, el('i')); l.dataset.q = k; $('quick').append(l); }
// Harta oprește evenimentele, așa că tastatura iPadului ar rămâne deschisă: atingerea în altă parte încheie editarea.
addEventListener('pointerdown', e => { const a = document.activeElement; if (a?.classList.contains('n') && e.target !== a) a.blur(); }, true);
const opts = () => { const o = { ...C().o }; o.angle = o.auto ? null : +o.angle; o.mp = +o.mp; o.obst = parseFloat(String(o.obst).replace(',', '.')) || 0; return o; };
function form() {
  const o = C().o; for (const k of IDS) { const e = $(k); if (e.type === 'checkbox') e.checked = o[k]; else if (document.activeElement !== e || e.type === 'range') e.value = o[k]; }
  const g = NUM.gsd.r(); Object.assign($('gsd'), { min: rd(g[0], 2), max: rd(g[1], 2) }).value = val('gsd');
  for (const k in BOX) for (const e of BOX[k]) { if (document.activeElement !== e) e.value = say(k, rd(val(k), NUM[k].d)); }
  $('qn').textContent = note; fixBox();
  if (document.activeElement !== $('name')) $('name').value = C().name;
  $('f_interval').hidden = $('ivTip').hidden = o.mode !== 'interval'; $('f_mode').hidden = o.mode === 'interval';
  for (const e of $('interval').options) e.disabled = e.hidden = +e.value < Drona.interval[+o.mp]; $('f_angle').hidden = o.auto; $('f_pitch2').hidden = !o.cross;
  for (const k of ['f_interval', 'f_mode', 'f_angle', 'f_pitch2']) $(k).style.display = $(k).hidden ? 'none' : '';
}
for (const k of IDS) if (!NUM[k]) $(k).addEventListener('input', e => { note = ''; C().o[k] = e.target.type === 'checkbox' ? e.target.checked : ['mode', 'obst'].includes(k) ? e.target.value : +e.target.value; if (k === 'mp') C().o.fm = true; if (k === 'interval') C().o.fi = true; redo(); });
$('name').oninput = e => { C().name = e.target.value; store(); };

/* Modul de fotografiere: la fiecare punct (pozele sunt în misiune, multe puncte) sau la interval (pornite de pilot, patru puncte pe linie) */
const bestT = (step, v) => { const L = Drona.intervale.filter(t => t >= Drona.interval[+C().o.mp]); return L.filter(t => v * t <= step + 1e-6).pop() ?? L[0]; };
function fixT() { const m = Drona.interval[+C().o.mp]; if (C().o.interval < m) { C().o.interval = m; if (C().o.mode === 'interval') note = `La ${C().o.mp} MP, intervalul cel mai scurt din DJI Fly este de ${m} s. L-am pus pe acesta.`; } }
function setMode(iv) {
  const o = C().o; if (iv === (o.mode === 'interval')) return; note = '';
  if (iv) { o.wp = o.mode; o.mode = 'interval'; o.fi = false; } else o.mode = o.wp || 'through';
  redo();
}
$('interval').append(...Drona.intervale.map(t => el('option', { value: t, textContent: t + ' s' }))); $('m_wp').onclick = () => setMode(false); $('m_iv').onclick = () => setMode(true);
const misN = n => n === 1 ? 'o misiune' : n + ' misiuni', ptN = n => n >= 20 && n % 100 < 20 && n % 100 > 0 || n < 20 ? `${ro(n)} puncte` : `${ro(n)} de puncte`;
let rcOpen = false;   // caseta „Setări dronă” rămâne cum a lăsat-o pilotul, și după recalculare
function modeBox(p) {
  const o = C().o, iv = o.mode === 'interval', box = $('mbox'), rc = $('rc2'); box.textContent = rc.textContent = '';
  $('m_wp').setAttribute('aria-pressed', !iv); $('m_iv').setAttribute('aria-pressed', iv); const say1 = (id, q) => { const B = $(id), t = B.querySelector('strong').textContent, st = (n, w) => el('span', {}, el('b', { textContent: ro(n) }), w); B.lastElementChild.replaceChildren(...(q?.single ? [st(q.single.pts, 'puncte'), st(q.parts.length, q.parts.length === 1 ? 'misiune' : 'misiuni')] : [])); B.setAttribute('aria-label', q?.single ? `${t}, ${ptN(q.single.pts)}, ${misN(q.parts.length)}` : t); };
  const other = p?.single ? Plan.make(C().poly, { ...opts(), mode: iv ? o.wp || 'through' : 'interval', interval: bestT(p.step, p.speed) }, C().home, demState === 'ok' ? Dem.get : null) : null, N = Drona.puncte;
  say1('m_wp', iv ? other : p); say1('m_iv', iv ? p : other);
  if (p?.single && !p.single.ok) {
    const x = el('div', { className: 'msg warn' }, `Peste ${N} de puncte, limita DJI Fly: împărțit în ${misN(p.parts.length)}. `);
    if (!iv && other?.single && other.single.pts < p.single.pts) { const b = el('button', { textContent: 'Treci la interval' }); b.onclick = () => setMode(true); x.append(el('br'), b); }
    else x.append(o.follow ? 'Pentru mai puține puncte, oprește urmărirea terenului sau zboară mai sus.' : 'Pentru mai puține puncte, zboară mai sus sau scade suprapunerea.'); box.append(x);
  }
  if (!p?.single) return;
  if (p.single.ok && p.parts.length > 1) box.append(el('p', { className: 'soft', textContent: `Punctele încap într-o singură misiune. Împărțirea în ${p.parts.length} vine de la durata maximă aleasă, ${o.maxMin} min pe baterie.` }));
  if (iv) {
  const t = bestT(p.step, p.speed); if (+o.interval > t && p.speed * t <= p.step + 1e-6) { const b = el('button', { textContent: `Pune intervalul de ${t} s` }); b.onclick = () => { o.fi = false; redo(); }; box.append(el('div', { className: 'msg warn' }, `La ${ro(p.speed, 1)} m/s, intervalul de ${o.interval} s este prea lung pentru suprapunerea cerută. `, el('br'), b)); }
  rc.append(el('div', { className: 'msg warn', }, el('strong', { textContent: 'Pornești tu pozele pe RC 2.' }), ' Viraje neîncercate în zbor: verifică în DJI Fly că liniile sunt drepte, apoi zboară proba.'));
  }
  const N3 = p.parts.map(q => ro(q.photos)), nr = `circa ${N3.length > 1 ? N3.slice(0, -1).join(', ') + ' și ' + N3.at(-1) : N3[0]} poze`, K = Drona.camera, W = Drona.px[o.mp], bold = t => el('strong', { textContent: t }), lst = (t, L) => el(t, {}, ...L.map(x => el('li', {}, x)));
  const ol = el('div', { id: 'rcl' }, el('h3', { textContent: 'Cameră' }), lst('ul', [
    `Rezoluție: ${o.mp} MP (${W} × ${W * 3 / 4})`, `Raport: ${K.raport}`, `Expunere: 1/${expo(p.shutter)} s sau mai scurtă`, `Distanță focală: ${K.focala} mm echivalent (real circa ${ro(K.focalaReala, 1)} mm), fixă; zoom 1×`, `Diafragmă: f/${ro(K.diafragma, 1)}, fixă`, `ISO ${K.iso}; focus și balans de alb blocate`]),
    el('h3', { textContent: 'Zbor' }), lst('ol', iv ? [`RC 2: Foto > Timed, ${o.interval} s`, `Global Speed: ${ro(p.speed, 1)} m/s`, bold('Pornește tu pozele, până la primul punct. Nu pornesc singure.'), `Contor: +1 la ${o.interval} s, ${nr}`, 'Opriri scurte la capete: normale', 'Oprește pozele după ultima linie']
      : ['RC 2: Foto > Single', `Global Speed: ${ro(p.speed, 1)} m/s`, 'Pozele pornesc singure, la fiecare punct', `Contor: ${nr}`])), b = el('button', { type: 'button', id: 'rcb', textContent: 'Setări dronă' });
  const sync = () => { ol.hidden = !rcOpen; b.setAttribute('aria-expanded', rcOpen); }; b.setAttribute('aria-controls', 'rcl'); b.onclick = () => { rcOpen = !rcOpen; sync(); }; sync(); rc.append(b, ol);
}

/* Timp de zbor: glisorul pe zone, etapele și viteza pentru un singur zbor */
const expo = s => Drona.timpi.find(t => t >= s / .5) ?? Drona.timpi.at(-1), ZN = ['Verde', 'Galben', 'Roșu'], ms1 = s => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, zoneOf = m => m <= Drona.zone[0] ? 0 : m <= Drona.zone[1] ? 1 : 2;
{ // bara colorată stă sub glisor; lățimile urmează minutele
  const f = document.querySelector('.num.wide'), R = $('maxMin'), [a, b] = Drona.minute, E = [a, ...Drona.zone], bar = el('div', { className: 'zbar' }), pct = m => (m - a) / (b - a) * 100;
  const seg = el('div', { className: 'zseg' }, ...['Sigur', 'La limită', 'Pericol'].map((t, i) => { const d = el('span', { className: 'z' + i, textContent: t }); d.style.width = (pct(E[i + 1]) - pct(E[i])) + '%'; return d; }));
  const tk = el('div', { className: 'ztk' }, ...E.map(m => { const s = el('span', { textContent: m }); s.style.left = pct(m) + '%'; return s; })); bar.append(el('div', { id: 'zmk' }), seg, R, tk); f.append(bar);
}
function timeBox(p) {
  const sum = $('tsum'), vb = $('vbox'), mk = $('zmk'), st = $('tst'), tb = $('tsp'); sum.textContent = vb.textContent = mk.textContent = st.textContent = tb.textContent = ''; $('tdet').hidden = !p?.parts?.length; if (!p?.parts?.length) return;
  const o = C().o, fast = p.front < o.front - .5, set = (v, m) => { note = ''; if (m) C().o.maxMin = Math.max(+C().o.maxMin, m); setNum('speed', v); };
  if (fast) { const x = el('div', { className: 'msg stop' }, `Prea rapid: la ${ro(p.speed, 1)} m/s suprapunerea frontală scade la ${ro(p.front)}%, sub ${o.front}% cerut. ` + (p.vOk >= Drona.viteza[0] ? `Viteza maximă care o respectă este ${ro(p.vOk, 1)} m/s.` : 'Nicio viteză nu o respectă la această înălțime. Zboară mai sus sau scade suprapunerea.')); if (p.vOk >= Drona.viteza[0]) { const y = el('button', { textContent: `Pune ${ro(p.vOk, 1)} m/s` }); y.onclick = () => set(p.vOk); x.append(el('br'), y); } vb.append(x); }
  vb.append(el('p', { className: 'soft', textContent: p.shutter ? `La 1/500 s imaginea se mișcă ${ro(p.shutter / 500, 1)} px. Ține expunerea la 1/${expo(p.shutter)} s sau mai scurtă.` : 'Drona stă pe loc la fiecare poză, deci viteza nu schimbă suprapunerea și nu mișcă imaginea.' }));
  const [a, b] = Drona.minute, T = p.parts.map(q => q.time / 60), m = Math.max(...T), k = Drona.factor(p.speed), z = zoneOf(m / k), s = p.single;
  const t = el('span', { textContent: ro(m) + ' min' }); t.style.left = Math.min(100, Math.max(0, (m - a) / (b - a) * 100)) + '%'; mk.append(t);
  sum.textContent = (T.length === 1 ? `Zborul durează circa ${ro(m)} min, în zona ${['verde', 'galbenă', 'roșie'][z]}.` : `Sunt ${T.length} zboruri: ${T.map(x => ro(x)).join(', ')} min. Într-unul singur, la aceeași viteză, ar dura ${ro(s.now.t / 60)} min.`) + (k < .995 ? ` La ${ro(p.speed, 1)} m/s bateria ține mai puțin, cel mult circa ${ro(b * k)} min.` : '');
  p.parts.forEach((q, i) => {
    const e = q.e, rows = [['Decolare și urcare', e.urcare], ['Drum până la primul punct', e.drum], ['Linii de fotografiere', e.linii], ['Viraje între linii', e.viraje], ...(e.opriri ? [['Opriri la poze', e.opriri]] : []), ['Întoarcere', e.retur], ['Coborâre și aterizare', e.aterizare], ['Total', q.time], [`Rămas până la ${ro(b * k)} min`, Math.max(0, b * k * 60 - q.time)]];
    if (T.length > 1) st.append(el('tr', {}, el('th', { colSpan: 2, textContent: `Zborul ${i + 1}` }))); rows.forEach(([n, v]) => st.append(el('tr', { className: n === 'Total' ? 'tot' : '' }, el('td', { textContent: n }), el('td', { textContent: ms1(v) }))));
  });
  if (!s.ok) { tb.append(el('tr', {}, el('td', { textContent: `Traseul are ${s.pts} puncte, iar DJI Fly acceptă ${Drona.puncte} pe misiune. Pentru un singur zbor, zboară mai sus${o.mode === 'interval' ? '' : ', alege fotografierea la interval'} sau scade suprapunerea.` }))); return; }
  tb.append(el('tr', {}, ...['Zona', 'm/s', 'Suprapunere', 'Expunere', ''].map(x => el('th', { textContent: x }))));
  s.zone.forEach((q, i) => { const low = q && q.front < C().o.front - .5, c = el('td', { textContent: q ? Math.max(0, Math.round(q.front)) + '%' : '' }); if (low) c.className = 'low';
    tb.append(el('tr', {}, el('td', {}, el('i', { className: 'z' + i }), ZN[i], el('br'), `${Drona.zone[i]} min`), ...(q ? [el('td', { textContent: ro(q.v, 1) }), c, el('td', { textContent: q.shutter ? `1/${expo(q.shutter)} s` : 'orice' }), el('td', {}, T.length === 1 && q.now ? 'încape' : el('button', { textContent: 'Pune', onclick: () => set(q.v, Drona.zone[i]) }))] : [el('td', { colSpan: 4, textContent: `nu încape nici la ${Drona.viteza[1]} m/s` })]))); });
}

/* Calcul și afișare */
const mm = s => s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min';
function calc(ask = true) {
  if (ask) askDem(); route.clearLayers(); plan = null; const P = C().poly, out = $('out'); out.textContent = '';
  if (P.length < 3) { timeBox(null); modeBox(null); if (!$('v3').hidden) close3(); out.append(el('p', { className: 'soft', textContent: 'Desenează terenul pe hartă sau introdu coordonatele lui. Calculele apar aici.' })); const b = el('button', { textContent: 'Arată un exemplu' }); b.onclick = () => { C().name = 'Exemplu'; C().home = [44.50790, 26.07300]; $('name').value = 'Exemplu'; setPoly([[44.50935, 26.07265], [44.50960, 26.07460], [44.50830, 26.07500], [44.50800, 26.07310]]); }; if (!P.length) out.append(b); $('reliefTxt').textContent = ''; return; }
  const dem = demState === 'ok' ? Dem.get : null; plan = Plan.make(P, opts(), C().home, dem); const p = plan;
  if (p.gsd) {
    const n = (v, t) => el('div', {}, el('b', { textContent: v }), el('span', { textContent: t }));
    out.append(el('div', { className: 'nums' }, n(ro(p.photos), 'fotografii'), n(mm(p.time), p.parts.length > 1 ? `zbor, ${p.parts.length} baterii` : 'zbor, o baterie'), n(p.area < 1e4 ? ro(p.area) + ' m²' : ro(p.area / 1e4, 2) + ' ha', 'suprafață'), n(ro(p.lines), 'linii'), n(ro(p.front) + '%', 'suprapunere frontală'), n(p.dist < 1e3 ? ro(p.dist) + ' m' : ro(p.dist / 1e3, 1) + ' km', 'de zburat')));
    $('shut').textContent = p.shutter ? `Timp de expunere de cel mult 1/${expo(p.shutter)} s, ca imaginea să nu fie mișcată.` : '';
  }
  p.stop.forEach(t => out.append(el('div', { className: 'msg stop', textContent: t }))); p.warn.forEach(t => out.append(el('div', { className: 'msg warn', textContent: t })));
  p.parts.forEach((q, i) => {
    const c = COL[i % COL.length], ll = Plan.curve(q.pts.map(x => [x.lat, x.lon, x.h])).map(x => [x[0], x[1]]);
    L.polyline(ll, { color: '#000', weight: 5, opacity: .45, interactive: false }).addTo(route); L.polyline(ll, { color: c, weight: 2.5, interactive: false }).addTo(route);
    q.pts.forEach(x => (x.photo || x.stop) && L.circleMarker([x.lat, x.lon], { radius: 2.6, color: '#000', weight: 1, fillColor: c, fillOpacity: 1, interactive: false }).addTo(route));
    L.circleMarker(ll[0], { radius: 8, color: '#000', weight: 2, fillColor: c, fillOpacity: 1, interactive: false }).addTo(route);
    const b = pair2('Trimite', 'Salvează KMZ', () => [[q, p, i]], p.stop.length > 0);
    const sw = el('i'); sw.style.background = c;
    out.append(el('div', { className: 'part' }, sw, el('div', {}, el('strong', { textContent: p.parts.length > 1 ? `Misiunea ${i + 1}` : 'Misiunea' }), el('br'), el('small', { textContent: `${q.pts.length} puncte, ${q.photos} poze, ${mm(q.time)}` })), b));
  });
  if (canSend && p.parts.length > 1) { const a = el('button', { className: 'pri', textContent: `Trimite toate cele ${p.parts.length} misiuni`, disabled: p.stop.length > 0 }); a.style.width = '100%'; a.onclick = () => send(p.parts.map((q, i) => [q, p, i])); out.append(a); }
  timeBox(p); modeBox(p); if (!$('v3').hidden && !ms.length) p.parts.length ? View3d.update(scene()) : close3();
  if (p.parts.length) {
    const g = el('button', { textContent: 'Fișier pentru Google Earth' }), v = el('button', { textContent: 'Vezi în 3D' }); v.onclick = open3; g.onclick = () => { const nm = fileName(); give(new Blob([View3d.kml(nm, plan, C().poly, home3(), cota(), COL)], { type: 'application/vnd.google-earth.kml+xml' }), nm + '_3D.kml'); };
    const r3 = el('div', { className: 'row' }, v, g); r3.style.margin = '6px 0 10px'; out.append(r3);
    const trial = () => { if (!C().home) return hint('Pune întâi punctul de decolare. Proba se face în jurul lui.', 5000); const o = { ...opts(), h: Math.max(30, opts().obst + 10), speed: 2, cross: false, follow: false, margin: false, angle: 0, front: 75, side: 65 }, k = Plan.make(Plan.square(C().home, 30), o, C().home, null); if (k.stop.length) return hint(k.stop[0], 7000); return [[k.parts[0], k, 0, 'Proba']]; };
    const t = el('div', { className: 'part' }, el('div', {}, el('strong', { textContent: 'Misiune de probă' }), el('br'), el('small', { textContent: '30 × 30 m' })), pair2('Trimite', 'Salvează KMZ', trial));
    out.append(t, el('p', { className: 'soft', textContent: 'Zboară întâi proba: câteva poze la cel puțin 30 m, chiar deasupra punctului de decolare.' }));
  }
  $('reliefTxt').textContent = !C().home ? 'Pune punctul de decolare ca să compar cotele.' : demState === 'load' ? 'Se încarcă cotele…' : !p.relief ? 'Cotele nu sunt disponibile fără internet sau în această pagină.' : `Față de decolare, terenul este între ${ro(p.relief[0])} și ${ro(p.relief[1])} m. Drona zboară la ${ro(p.agl[0])}–${ro(p.agl[1])} m deasupra lui. Cotele sunt orientative (pas de circa 30 m) și nu includ copaci sau clădiri.`;
}
/* 3D */
const home3 = () => C().home || C().poly[0], cota = () => demState === 'ok' ? Dem.get(...home3()) : null;
function scene() {
  if (ms.length) return sceneM();
  const z = cota(); $('n3').textContent = z == null ? (demState === 'load' ? 'Se încarcă relieful…' : 'Fără relief: cotele au nevoie de internet.') : C().home ? 'Clădirile portocalii nu au înălțime în hartă și pot fi mult mai înalte. Copacii, stâlpii și cablurile nu apar.' : 'Pune punctul de decolare: acum înălțimile sunt socotite de la primul colț al terenului.';
  return View3d.build(plan, C().poly, home3(), z, Dem.get, COL);
}
async function open3() {
  if (ms.length ? !seen().length : !plan?.parts.length) return hint(ms.length ? 'Bifează cel puțin o misiune.' : C().poly.length < 3 ? 'Pentru 3D, desenează întâi un teren sau deschide un KMZ.' : 'Nu există încă un traseu de arătat. Vezi mesajele din panou.', 6000); $('v3').hidden = false; $('n3').textContent = 'Se încarcă vederea 3D…';
  try { await View3d.open($('v3map'), scene()); } catch { close3(); hint('Vederea 3D nu s-a putut deschide. Verifică internetul și încearcă din nou.', 6000); }
}
function close3() { $('v3').hidden = true; View3d.close(); }
$('b3').onclick = open3; $('x3').onclick = close3; $('fit3').onclick = () => View3d.map && View3d.view(600);

/* Fișiere */
function fileName(pre, part = '') {
  const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  return `${(pre || C().name || 'Teren').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Teren'}${part}_${day}`;
}
async function pack([q, p, i, pre]) { const nm = fileName(pre, !pre && p.parts.length > 1 ? `_${i + 1}din${p.parts.length}` : ''); return [nm, await Kmz.zip(Kmz.xml({ name: nm, pts: q.pts, speed: p.speed, mode: C().o.mode, now: Date.now() }))]; }
async function save(job) {
  const [nm, blob] = await pack(job);
  if (saver) { try { await saver.save({ filename: nm + '.zip', data: blob }); hint('Salvat ca .zip, pentru că această pagină nu poate salva .kmz. Punte KMZ îl acceptă așa cum este.', 9000); } catch (e) { if (e?.code !== 'declined') hint('Fișierul nu a putut fi salvat aici.', 5000); } return; }
  navigator.standalone ? await give(blob, nm + '.kmz') : download(blob, nm + '.kmz');   // aplicația de pe Home Screen nu are Descărcări
}
/* Meniul Share primește fișierele direct, fără salvare; de acolo se alege scurtătura „To Dji Fly”. */
const canSend = navigator.maxTouchPoints > 1 && !!navigator.canShare && !!navigator.share;
async function send(jobs) {
  const out = []; for (const j of jobs) out.push(await pack(j)); return shareAll(out);
}
async function shareAll(out) {
  for (const [ext, type] of [['.kmz', 'application/vnd.google-earth.kmz'], ['.zip', 'application/zip']]) {
    const files = out.map(([n, b]) => new File([b], n + ext, { type })); if (!navigator.canShare({ files })) continue;
    try { await navigator.share({ files }); } catch (e) { if (e.name === 'NotAllowedError') hint('Safari nu a deschis meniul. Apasă încă o dată „Trimite”.', 6000); else if (e.name !== 'AbortError') hint('Trimiterea nu a reușit. Folosește „Salvează KMZ”.', 6000); } return;
  }
  hint('Browserul nu acceptă trimiterea acestui fișier. Folosește „Salvează KMZ”.', 7000);
}
/** Butoanele unei misiuni; jobs() întoarce misiunile sau nimic. */
function pair2(a, b, jobs, off = false) {
  const s = el('button', { textContent: b, disabled: off }), w = el('span', { className: 'row' }, s); s.onclick = () => { const j = jobs(); j && save(j[0]); };
  if (canSend) { const t = el('button', { textContent: a, className: 'pri', disabled: off }); t.onclick = () => { const j = jobs(); j && send(j); }; w.prepend(t); } else s.className = 'pri'; return w;
}
function download(blob, name) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); hint('Fișierul este în Descărcări: ' + name, 6000); }
async function give(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  download(blob, name);
}

/* Misiuni deschise din fișiere KMZ: se văd pe hartă și în 3D, iar terenul din planificator rămâne neatins. */
const mLay = L.layerGroup(), seen = () => ms.filter(m => m.on), mFirst = () => mHome || (m => m && [m.pts[0].lat, m.pts[0].lon])(seen()[0] || ms[0]), deg = n => ro(n) + '°';
const fitM = () => { const P = (seen().length ? seen() : ms).flatMap(m => m.pts.map(p => [p.lat, p.lon])); if (mHome) P.push(mHome); map.fitBounds(P, { padding: [50, 80], maxZoom: 20 }); };
$('kmzb').onclick = () => $('kmz').click();
$('kmz').onchange = async e => {
  const F = [...e.target.files], bad = []; e.target.value = ''; if (!F.length) return; hint('Citesc misiunile…'); let n = 0;
  for (const f of F) try { const buf = await f.arrayBuffer(), m = await Citeste.read(buf), name = f.name.replace(/\.(kmz|zip)$/i, ''), i = ms.findIndex(x => x.name === name), color = i >= 0 ? ms[i].color : COL.find(c => !ms.some(x => x.color === c)) || COL[ms.length % COL.length]; Object.assign(m, { name, color, on: true, blob: new Blob([buf]) }); i >= 0 ? ms[i] = m : ms.push(m); n++; } catch { bad.push(f.name); }
  if (n) { full(false); if (tool) setTool(tool); close3(); showM(); fitM(); } steady(); if (bad.length) hint(`Nu am găsit o misiune de zbor în: ${bad.join(', ')}.`, 9000);
};
function closeM(i) { i == null ? ms = [] : ms.splice(i, 1); if (!ms.length) { mHome = null; if (tool) setTool(tool); } showM(); steady(); if (!ms.length) { close3(); if (C().poly.length) fit(); } }
function askM() {
  const pts = [...ms.flatMap(m => [...m.pts, ...m.pois].map(p => [p.lat, p.lon])), ...(mHome ? [mHome] : [])], k = JSON.stringify(pts); if (!pts.length || k === mKey) return; mKey = k; mDem = 'load';
  const end = s => { if (k !== mKey) return; mDem = s; if (s === 'bad') mKey = ''; if (!$('v3').hidden && seen().length) View3d.update(sceneM()); }; Dem.need(pts).then(() => end('ok'), () => end('bad'));
}
const warnM = m => [
  m.mode === 'alt' ? 'Înălțimile sunt date față de elipsoid, iar planificatorul nu le poate arăta corect. Traseul apare lipit de sol.' : m.noH ? `${m.noH === m.pts.length ? 'Punctele nu au' : `${m.noH} din ${m.pts.length} puncte nu au`} înălțime în fișier, așa că apar lipite de sol.${m.global != null ? ` Fișierul are doar o înălțime generală de ${ro(m.global)} m, pe care nu am aplicat-o.` : ''} Nu zbura această misiune.` : '',
  m.mode === 'start' && m.pts.some(p => p.h > 120) ? 'Depășește 120 m față de decolare.' : '', m.pts.length > 200 ? 'Are peste 200 de puncte, limita din DJI Fly.' : '', m.more ? 'Fișierul are mai multe trasee. Îl vezi doar pe primul.' : '', m.noWay ? 'Lipsește fișierul waylines.wpml, pe care îl execută drona.' : '',
  m.manual ? 'La unele puncte direcția camerei nu este dată în fișier.' : ''].filter(Boolean);
function showM() {
  const on = ms.length > 0; document.body.classList.toggle('viz', on); $('plan').hidden = on; $('mis').hidden = !on; on ? lab('fit', 'Tot traseul', 'Traseu') : lab('fit', 'Tot terenul', 'Teren'); 
  for (const l of [lay, route]) on ? l.remove() : l.addTo(map); on ? mLay.addTo(map) : mLay.remove(); mLay.clearLayers(); const box = $('mlist'); box.textContent = ''; if (!on) return; askM();
  for (const m of ms) {
    const H = m.pts.map(p => p.h).filter(h => h != null), a = Math.min(...H), z = Math.max(...H), sw = el('i'), ck = el('input', { type: 'checkbox', checked: m.on }), x = el('button', { textContent: 'Închide' }), b = el('span', { className: 'row' }); sw.style.background = m.color; ck.setAttribute('aria-label', 'Arată ' + m.name);
    ck.onchange = () => { m.on = ck.checked; showM(); if (!$('v3').hidden) seen().length ? View3d.update(sceneM()) : close3(); }; x.onclick = () => { closeM(ms.indexOf(m)); if (!$('v3').hidden && seen().length) View3d.update(sceneM()); };
    if (canSend) { const t = el('button', { textContent: 'Trimite', className: 'pri', disabled: m.noH > 0 }); t.onclick = () => shareAll([[m.name, m.blob]]); b.append(t); } b.append(x);
    const P = m.pts.map(p => p.pitch).filter(p => p != null), p0 = Math.min(...P), p1 = Math.max(...P), ref = { start: 'față de decolare', msl: 'față de nivelul mării', sol: 'față de sol' }[m.mode];
    const info = [`${m.pts.length} puncte, ${m.interval ? 'poze la interval' : m.photos ? m.photos + ' poze' : m.video ? 'video' : 'fără poze'}, ${ro(m.dist)} m${m.time ? ', circa ' + ro(m.time / 60, 1) + ' min' : ''}`, H.length ? `Înălțime ${ro(a)}${z - a >= .5 ? '–' + ro(z) : ''} m ${ref}` : 'Înălțime necunoscută', P.length ? 'Camera ' + (p1 < -85 ? 'drept în jos' : p1 - p0 < 1 ? `la ${deg(p0)}` : `între ${deg(p1)} și ${deg(p0)}`) + (m.pois.length ? ', îndreptată spre țintă' : '') : ''].filter(Boolean);
    box.append(el('div', { className: 'part' }, ck, sw, el('div', {}, el('strong', { textContent: m.name }), ...info.map(t => el('small', { textContent: t }))), b), ...warnM(m).map(t => el('p', { className: 'msg warn', textContent: t })));
    if (!m.on) continue;
    const D = Math.min(8, Math.max(2.5, m.dist / m.pts.length * .6)), line = { color: '#000', weight: 6, opacity: .6, interactive: false }, ll = Plan.curve(m.pts.map(p => [p.lat, p.lon, p.h ?? 0])).map(x => [x[0], x[1]]); L.polyline(ll, line).addTo(mLay); L.polyline(ll, { ...line, color: m.color, weight: 3, opacity: 1 }).addTo(mLay);
    m.pts.forEach((p, i) => {
      if (p.yaw != null && p.pitch != null && p.pitch > -85) { const k = Citeste.cone(p.yaw, 0, D), g = j => [p.lat + k[j][1] / 111195, p.lon + k[j][0] / (111195 * Math.cos(p.lat * Math.PI / 180))]; L.polygon([[p.lat, p.lon], g(0), g(1)], { color: '#fff', weight: 1.5, fillColor: m.color, fillOpacity: .35, interactive: false }).addTo(mLay); }
      L.circleMarker([p.lat, p.lon], { radius: i ? 5 : 9, color: '#000', weight: 1.5, fillColor: m.color, fillOpacity: 1 }).addTo(mLay).bindPopup(() => el('div', {}, el('strong', { textContent: `Punctul ${i + 1} din ${m.pts.length}` }), ...[p.h == null ? 'Fără înălțime în fișier' : `Înălțime ${ro(p.h, 1)} m ${ref}`, p.pitch == null ? '' : p.pitch < -85 ? 'Camera drept în jos' : `Camera la ${deg(p.pitch)}${p.yaw == null ? '' : `, spre ${deg(p.yaw)} față de nord`}`, p.speed ? `Viteză ${ro(p.speed, 1)} m/s` : '', p.photo ? 'Face o poză' : ''].filter(Boolean).map(t => el('div', { textContent: t }))));
    });
    for (const t of m.pois) L.circleMarker([t.lat, t.lon], { radius: 8, color: m.color, weight: 4, fillColor: '#000', fillOpacity: .7 }).addTo(mLay).bindPopup(`Ținta camerei${t.h == null ? '' : `, la ${ro(t.h, 1)} m față de decolare`}`);
  }
  if (mHome) { const k = L.marker(mHome, { icon: icon('home', 34, 'D'), draggable: true, keyboard: false, zIndexOffset: 900, title: 'Decolare' }).addTo(mLay); k.on('dragend', () => { const q = k.getLatLng(); mHome = [q.lat, q.lng]; showM(); }); }
  $('mhome').textContent = mHome ? 'Înălțimile sunt socotite de la punctul D.' : 'Fișierele KMZ nu spun de unde decolezi. Până pui punctul „Decolare” pe hartă, vederea 3D socotește înălțimile de la solul de sub primul punct.';
}
function sceneM() {
  const z = mDem === 'ok' ? Dem.get(...mFirst()) : null, no = seen().some(m => m.noH);
  $('n3').textContent = z == null ? (mDem === 'load' ? 'Se încarcă relieful…' : 'Fără relief: cotele au nevoie de internet.') : (no ? 'Atenție: punctele fără înălțime în fișier apar lipite de sol. ' : '') + (mHome ? 'Înălțimile sunt socotite de la punctul D.' : 'Decolarea nu e pusă: înălțimile sunt socotite de la solul de sub primul punct.') + ' Conturul alb arată încotro privește camera. Un deget mută harta, două o rotesc și o înclină. Clădirile portocalii nu au înălțime în hartă și pot fi mult mai înalte.';
  return View3d.missions(seen(), mHome, z, Dem.get);
}
$('m3').onclick = open3; $('mall').onclick = () => closeM();

/* Terenuri salvate */
function list() { const L0 = $('list'); L0.textContent = ''; const T = saved.read().items; T.forEach(s => { const o = el('button', { textContent: 'Deschide' }), x = el('button', { textContent: 'Șterge' }); o.onclick = () => { snap(); S.cur = JSON.parse(JSON.stringify(s)); S.cur.o = norm({ ...DEF, ...S.cur.o }); S.cur.base = s.t || 0; delete S.cur.t; undo = []; $('undo').disabled = true; sel = null; form(); edit(); fit(); }; x.onclick = () => { if (x.textContent === 'Șterge') { x.textContent = 'Sigur?'; setTimeout(() => x.textContent = 'Șterge', 3000); return; } saved.del(s.name); list(); }; L0.append(el('div', { className: 'part' }, el('div', { textContent: s.name || 'Fără nume' }), o, x)); }); if (!T.length) L0.append(el('p', { className: 'soft', textContent: 'Niciun teren salvat încă. Terenul curent se păstrează singur.' })); }
let over = '';
$('save').onclick = () => {
  if (C().poly.length < 3) return hint('Nu există încă un teren de salvat.', 3000);
  const T = saved.read().items, c = JSON.parse(JSON.stringify(C())); if (!c.name) { let n = T.length + 1; while (T.some(s => s.name === 'Teren ' + n)) n++; c.name = 'Teren ' + n; }
  const was = T.find(s => s.name === c.name);
  if (was && (was.t || 0) !== c.base && over !== c.name) { over = c.name; setTimeout(() => over = '', 8000); return hint(`Există deja un teren salvat cu numele „${c.name}”, cu alt conținut. Schimbă numele sau apasă încă o dată „Salvează terenul” ca să îl înlocuiești.`, 8000); }
  over = ''; delete c.base; c.t = Date.now(); saved.put(c); C().name = c.name; C().base = c.t; store(); form(); list(); hint(noStore ? 'Browserul nu permite salvarea aici.' : 'Salvat în acest browser: ' + c.name, 3000);
};
/* O salvare sau o ștergere din altă filă apare aici imediat; la revenirea într-o filă adormită lista se citește din nou. */
addEventListener('storage', e => { if (!e.key || e.key === LT || e.key === LS && /"saved":\[\{/.test(e.newValue || '')) list(); });
addEventListener('pageshow', e => e.persisted && list()); document.addEventListener('visibilitychange', () => document.hidden || list());
$('new').onclick = () => { snap(); S.cur = { name: '', poly: [], home: null, o: { ...C().o } }; sel = null; form(); edit(); if (tool !== 'draw') setTool('draw'); if (phone.matches) full(true); };

/* După închiderea tastaturii, Safari și Chrome pe iPad pot lăsa pagina deplasată, iar atingerile cad alături. */
addEventListener('focusout', () => setTimeout(() => { if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) scrollTo(0, 0); }, 150));
layer(); form(); draw(); calc(); list(); steady(); if (!C().poly.length) { setTool('draw'); if (phone.matches) full(true); } window.APP_OK = true;
window.claude?.use?.('downloads').then(d => { saver = d; }).catch(() => { });
if ('serviceWorker' in navigator && !window.claude && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => { });
}
