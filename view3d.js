/* Vedere 3D: relief (Terrain Tiles, AWS), satelit (Esri), clădiri (OpenStreetMap prin OpenFreeMap) și traseul la înălțimea lui.
   MapLibre se încarcă abia la prima deschidere. Altitudinea unui punct = cota decolării + înălțimea din misiune. */
const View3d = (() => {
  const curve = P => (typeof module !== 'undefined' ? require('./plan.js') : Plan).curve(P);
  let lib = null, map = null, layer = null, data = null;
  const load = () => lib ||= new Promise((ok, no) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/maplibre-gl.css' }));
    document.head.append(Object.assign(document.createElement('script'), { src: 'vendor/maplibre-gl.js', onload: ok, onerror: () => { lib = null; no(Error('maplibre')); } }));
  });
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

  // Linii late desenate în spațiu. Coordonatele sunt relative la decolare, altfel precizia float32 ar fi de câțiva metri.
  class Lines {
    id = 'traseu3d'; type = 'custom'; renderingMode = '3d'; n = 0;
    onAdd(m, gl) {
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
      const p = this.p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
        uniform mat4 m; uniform vec2 v; in vec3 a; in vec3 b; in vec2 s; in vec4 c; out vec4 k; out vec2 e;
        void main() { vec4 A = m * vec4(a, 1.), B = m * vec4(b, 1.); vec2 d = (B.xy / max(B.w, 1e-6) - A.xy / max(A.w, 1e-6)) * v; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.);
          gl_Position = A + vec4(vec2(-d.y, d.x) * s.x * abs(s.y) / v * A.w, 0., 0.); k = vec4(c.rgb * c.a, c.a); e = vec2(s.x * sign(s.y), step(4., abs(s.y))); }`));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
        precision mediump float; in vec4 k; in vec2 e; out vec4 o; void main() { o = e.y > .5 && abs(e.x) > .58 ? vec4(0., 0., 0., .7) : k; }`));
      gl.linkProgram(p); this.buf = gl.createBuffer(); this.vao = gl.createVertexArray(); this.gl = gl;
      gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      [['a', 3], ['b', 3], ['s', 2], ['c', 4]].reduce((o, [n, k]) => { const i = gl.getAttribLocation(p, n); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 48, o); return o + k * 4; }, 0);
      gl.bindVertexArray(null); this.fill();
    }
    fill() {
      if (!this.gl || !data) return; const M = maplibregl.MercatorCoordinate, o = this.o = M.fromLngLat([data.home[1], data.home[0]], 0), out = [];
      const at = p => { const q = M.fromLngLat([p[1], p[0]], p[2]); return [q.x - o.x, q.y - o.y, q.z]; };
      for (const { a, b, w, c } of data.segs) { const A = at(a), B = at(b), v = (p, q, s, w) => out.push(...p, ...q, s, w, ...c);   // w negativ: capătul al doilea
        v(A, B, 1, w); v(A, B, -1, w); v(B, A, -1, -w); v(B, A, -1, -w); v(A, B, -1, w); v(B, A, 1, -w); }
      this.n = out.length / 12; const g = this.gl; g.bindBuffer(g.ARRAY_BUFFER, this.buf); g.bufferData(g.ARRAY_BUFFER, new Float32Array(out), g.STATIC_DRAW);
    }
    render(gl, args) {
      if (!this.n) return; const m = Array.from(args.defaultProjectionData.mainMatrix), o = this.o; for (let i = 0; i < 4; i++) m[12 + i] += m[i] * o.x + m[4 + i] * o.y;
      gl.useProgram(this.p); gl.uniformMatrix4fv(gl.getUniformLocation(this.p, 'm'), false, m); gl.uniform2f(gl.getUniformLocation(this.p, 'v'), gl.drawingBufferWidth / devicePixelRatio, gl.drawingBufferHeight / devicePixelRatio);
      gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, 0, this.n); gl.bindVertexArray(null);
    }
  }

  /** parts din Plan.make; z0 cota decolării (null: fără relief); dem(lat,lon) */
  function build(plan, poly, home, z0, dem, colors) {
    const base = z0 ?? 0, segs = [], ground = [], flat = z0 == null, zz = (a, b) => flat ? 0 : dem(a, b) ?? base;
    plan.parts.forEach((p, i) => {
      const c = rgb(colors[i % colors.length]), P = p.pts.map(x => [x.lat, x.lon, base + x.h]);
      const V = curve(P); for (let j = 1; j < V.length; j++) segs.push({ a: V[j - 1], b: V[j], w: 4.5, c: [...c, 1] });   // peste 4 px: cu margine neagră
      P.forEach((q, j) => segs.push({ a: q, b: [q[0], q[1], zz(q[0], q[1])], w: 1, c: [...c, p.pts[j].start || j === P.length - 1 ? .8 : .22] }));
      ground.push({ type: 'Feature', properties: { t: 'umbra' }, geometry: { type: 'LineString', coordinates: V.map(q => [q[1], q[0]]) } });
      if (!i) { const up = [home[0], home[1], P[0][2]]; segs.push({ a: [home[0], home[1], base], b: up, w: 3, c: [.95, .1, .2, 1] }, { a: up, b: P[0], w: 2, c: [1, 1, 1, .9] }); }
    });
    ground.push({ type: 'Feature', properties: { t: 'contur' }, geometry: { type: 'Polygon', coordinates: [[...poly, poly[0]].map(p => [p[1], p[0]])] } });
    return { segs, home, flat, geo: { type: 'FeatureCollection', features: ground } };
  }
  /** Misiuni deschise din fișiere. ms: [{pts,pois,mode,color}]; home null: decolarea nu e pusă, z0 e cota de la primul punct. */
  function missions(ms, home, z0, dem) {
    const segs = [], ground = [], flat = z0 == null, base = z0 ?? 0, sol = p => flat ? 0 : dem(p.lat, p.lon) ?? base, o = home || [ms[0].pts[0].lat, ms[0].pts[0].lon];
    for (const m of ms) {
      const c = rgb(m.color), alt = p => p.h == null ? sol(p) + 1 : m.mode === 'msl' ? (flat ? p.h - Math.min(...m.pts.map(x => x.h ?? p.h)) + 10 : p.h) : m.mode === 'sol' ? sol(p) + p.h : base + p.h, P = m.pts.map(p => [p.lat, p.lon, alt(p)]);
      const D = Math.min(8, Math.max(2.5, m.dist / m.pts.length * .6));
      const V = curve(P); for (let j = 1; j < V.length; j++) segs.push({ a: V[j - 1], b: V[j], w: 4.5, c: [...c, 1] });
      m.pts.forEach((p, i) => {
        const q = P[i];
        if (p.h == null) return; segs.push({ a: q, b: [q[0], q[1], sol(p)], w: 1, c: [...c, !i || i === P.length - 1 ? .8 : .2] });
        if (p.pitch == null || p.yaw == null && p.pitch > -89) return;
        const K = Citeste.cone(p.yaw ?? 0, p.pitch, D).map(([e, n, u]) => [q[0] + n / 111195, q[1] + e / (111195 * Math.cos(q[0] * Math.PI / 180)), q[2] + u]);
        for (let k = 0; k < 4; k++) segs.push({ a: q, b: K[k], w: 1.5, c: [1, 1, 1, .85] }, { a: K[k], b: K[(k + 1) % 4], w: k ? 1.5 : 3, c: k ? [1, 1, 1, .85] : [...c, 1] });
      });
      for (const t of m.pois) { const g = sol(t), z = t.h == null ? g : base + t.h, d = 1.5 / 111195, e = d / Math.cos(t.lat * Math.PI / 180); segs.push({ a: [t.lat, t.lon, g], b: [t.lat, t.lon, z], w: 2, c: [...c, 1] }, { a: [t.lat - d, t.lon, z], b: [t.lat + d, t.lon, z], w: 5, c: [...c, 1] }, { a: [t.lat, t.lon - e, z], b: [t.lat, t.lon + e, z], w: 5, c: [...c, 1] }); }
      if (P.length > 1) ground.push({ type: 'Feature', properties: { t: 'umbra' }, geometry: { type: 'LineString', coordinates: V.map(q => [q[1], q[0]]) } });
    }
    if (home) segs.push({ a: [...home, base], b: [...home, base + 10], w: 5, c: [.95, .1, .2, 1] });
    return { segs, home: o, flat, zoom: 20, geo: { type: 'FeatureCollection', features: ground } };
  }
  function bounds() { const b = new maplibregl.LngLatBounds(); data.segs.forEach(s => b.extend([s.a[1], s.a[0]])); return b; }
  const view = (ms = 0) => {   // traseul e deasupra solului, deci lasă loc sus și puțin în jur
    const H = map.getContainer().clientHeight, c = map.cameraForBounds(bounds(), { padding: 40, maxZoom: data.zoom ?? 18, bearing: map.getBearing() || 25 }); if (!c) return;
    map.easeTo({ center: c.center, zoom: c.zoom - .5, bearing: c.bearing, pitch: 60, offset: [0, H * .12], duration: ms });
  };

  async function open(box, d) {
    await load(); data = d; if (map) return update(d);
    map = new maplibregl.Map({
      container: box, maxPitch: 82, pixelRatio: Math.min(devicePixelRatio, 2), attributionControl: { compact: true }, center: [d.home[1], d.home[0]], zoom: 13, pitch: 0, bearing: 25,
      style: {
        version: 8, sources: {
          sat: { type: 'raster', tileSize: 256, maxzoom: 18, tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Imagini: Esri, Maxar, Earthstar Geographics' },
          dem: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 13, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], attribution: 'Relief: Terrain Tiles, EU-DEM' },
          osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
          geo: { type: 'geojson', data: d.geo }
        },
        ...(d.flat ? {} : { terrain: { source: 'dem', exaggeration: 1 } }),
        sky: { 'sky-color': '#7fb2e5', 'horizon-color': '#dfe9f2', 'fog-color': '#dfe9f2', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .9 },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#8b9480' } }, { id: 'sat', type: 'raster', source: 'sat' },
          { id: 'contur', type: 'fill', source: 'geo', filter: ['==', ['get', 't'], 'contur'], paint: { 'fill-color': '#1240e0', 'fill-opacity': .18 } },
          { id: 'margine', type: 'line', source: 'geo', filter: ['==', ['get', 't'], 'contur'], paint: { 'line-color': '#fff', 'line-width': 3 } },
          { id: 'umbra', type: 'line', source: 'geo', filter: ['==', ['get', 't'], 'umbra'], paint: { 'line-color': '#000', 'line-width': 2, 'line-opacity': .35 } },
          // OpenMapTiles pune 5 m când clădirea nu are nici înălțime, nici etaje: portocaliu, ca să nu pară joasă cu adevărat.
          { id: 'cladiri', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building', minzoom: 14, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': ['case', ['==', ['coalesce', ['get', 'render_height'], 5], 5], '#ff9a2e', '#e8e2d8'], 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .88 } }
        ]
      }
    });
    const m = map; m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right'); m.addControl(new maplibregl.ScaleControl(), 'bottom-right');
    m.on('error', () => { });   // o sursă lipsă (fără internet) nu oprește vederea
    await new Promise(r => m.once('style.load', r)); if (map !== m) return;
    layer = new Lines(); m.addLayer(layer); if (d.flat) view();
    // Până vine relieful, camera stă la cota 0 și ar ajunge sub munte: pornește de sus și coboară când apare solul (cel mult 12 s).
    if (!d.flat) { let k = 0; const t = setInterval(() => { if (map !== m || ++k > 100) return clearInterval(t); if (k > 60 || Math.abs(m.queryTerrainElevation(m.getCenter()) ?? 0) > .5) { clearInterval(t); view(); setTimeout(() => map === m && view(300), 900); } }, 200); }
    return m;
  }
  function update(d) { if (!map) return; data = d; map.getSource('geo')?.setData(d.geo); if (!map.getTerrain() !== d.flat) map.setTerrain(d.flat ? null : { source: 'dem', exaggeration: 1 }); layer?.fill(); map.triggerRepaint(); }
  function close() { map?.remove(); map = layer = data = null; }

  /** KML pentru Google Earth. Cu cota decolării, altitudinile sunt absolute; fără ea, față de teren. */
  function kml(name, plan, poly, home, z0, colors) {
    const esc = s => String(s).replace(/[\u0000-\u001f\u007f]/g, '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), mode = z0 == null ? 'relativeToGround' : 'absolute', n = (a, b, h) => `${b.toFixed(8)},${a.toFixed(8)},${h.toFixed(1)}`;
    const bgr = h => h.slice(5, 7) + h.slice(3, 5) + h.slice(1, 3);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>` +
      plan.parts.map((_, i) => { const c = bgr(colors[i % colors.length]); return `<Style id="m${i}"><LineStyle><color>ff${c}</color><width>3</width></LineStyle><PolyStyle><color>30${c}</color></PolyStyle></Style>`; }).join('') +
      `<Style id="t"><LineStyle><color>ffffffff</color><width>3</width></LineStyle><PolyStyle><color>30e04012</color></PolyStyle></Style>` +
      plan.parts.map((p, i) => `<Placemark><name>Misiunea ${i + 1}</name><styleUrl>#m${i}</styleUrl><LineString><extrude>1</extrude><altitudeMode>${mode}</altitudeMode><coordinates>${curve(p.pts.map(x => [x.lat, x.lon, x.h + (z0 ?? 0)])).map(x => n(...x)).join(' ')}</coordinates></LineString></Placemark>`).join('\n') +
      `<Placemark><name>Teren</name><styleUrl>#t</styleUrl><Polygon><altitudeMode>clampToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>${[...poly, poly[0]].map(p => n(p[0], p[1], 0)).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>` +
      `<Placemark><name>Decolare</name><Point><altitudeMode>clampToGround</altitudeMode><coordinates>${n(home[0], home[1], 0)}</coordinates></Point></Placemark></Document></kml>`;
  }
  return { open, update, close, build, missions, kml, view, get map() { return map; } };
})();
if (typeof module !== 'undefined') module.exports = View3d;
