/* Citește misiuni KMZ (ale noastre, Litchi, DJI) doar în browser. O valoare care lipsește rămâne null, nu se presupune. */
const Citeste = (() => {
  const DR = typeof module !== 'undefined' ? require('./drona.js') : Drona;
  const MAX = 30e6;
  async function unzip(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf), out = {}; if (b.length < 22 || b.length > MAX) throw Error('zip');
    let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('zip');
    for (let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); n-- > 0;) {
      if (v.getUint32(p, true) !== 0x02014b50) throw Error('zip');
      const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), o = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); if (!/\.(wpml|kml)$/i.test(name) || /__MACOSX/.test(name)) continue;
      if (us > MAX) throw Error('zip'); const s = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), d = b.slice(s, s + cs);
      if (m === 0) out[name] = new TextDecoder().decode(d); else if (m === 8) out[name] = await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); else throw Error('zip');
    }
    return out;
  }
  const R = Math.PI / 180, all = (x, t) => [...x.getElementsByTagNameNS('*', t)], txt = (x, t) => all(x, t)[0]?.textContent.trim() ?? '', num = (x, t) => { const s = txt(x, t); return s !== '' && isFinite(s) ? +s : null; };
  const dist = (a, b) => Math.hypot((b.lat - a.lat) * 111195, (b.lon - a.lon) * 111195 * Math.cos(a.lat * R));
  const course = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos(a.lat * R), b.lat - a.lat) / R + 360) % 360;
  const parse = s => { const d = new DOMParser().parseFromString(s, 'text/xml'); if (d.getElementsByTagName('parsererror').length) throw Error('xml'); return d; };

  /** {pts:[{lat,lon,h,yaw,pitch,photo,speed}], pois, mode, noH, ...}; yaw și pitch sunt ale camerei, null dacă fișierul nu le spune. */
  async function read(buf) {
    const f = await unzip(buf), key = r => Object.keys(f).find(k => r.test(k)), wk = key(/(^|\/)waylines\.wpml$/i), tk = key(/(^|\/)template\.kml$/i); if (!wk && !tk) throw Error('misiune');
    const doc = parse(f[wk || tk]), folders = all(doc, 'Folder'), root = folders[0] || doc, marks = all(root, 'Placemark').filter(p => txt(p, 'coordinates')); if (!marks.length || marks.length > 5000) throw Error('misiune');
    const speed = num(root, 'autoFlightSpeed'), raw = marks.map(m => {
      const [lon, lat] = txt(m, 'coordinates').split(',').map(parseFloat); if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) throw Error('misiune');
      return { m, lat, lon, h: num(m, 'executeHeight') ?? (wk ? null : num(m, 'height')), speed: num(m, 'waypointSpeed') ?? speed, photo: false, yaw: null, pitch: null };
    });
    const at = i => raw.find(p => num(p.m, 'index') === i) ?? raw[i], photosAt = new Set; let interval = false, video = false, manual = false;
    for (const p of raw) for (const g of all(p.m, 'actionGroup')) {
      const reach = /reachPoint/.test(txt(g, 'actionTriggerType')), a = at(num(g, 'actionGroupStartIndex') ?? -1) ?? p, z = at(num(g, 'actionGroupEndIndex') ?? -1) ?? p;
      for (const x of all(g, 'action')) { const k = txt(x, 'actionActuatorFunc'), gp = num(x, 'gimbalPitchRotateAngle');
        if (k === 'takePhoto' || k === 'orientedShoot') reach ? photosAt.add(a) : interval = true;
        else if (k === 'startRecord') video = true;
        else if (k === 'rotateYaw') a.turn = num(x, 'aircraftHeading');
        else if (k === 'gimbalRotate' && gp != null && txt(x, 'gimbalPitchRotateEnable') !== '0' && !photosAt.has(a)) a.act = gp;
        else if (k === 'gimbalEvenlyRotate' && gp != null) z.act = gp; }
    }
    const pois = []; let last = null;
    raw.forEach((p, i) => {
      const mode = txt(p.m, 'waypointHeadingMode'), w = num(p.m, 'waypointGimbalPitchAngle'), q = raw[i + 1], o = raw[i - 1]; p.photo = photosAt.has(p);
      p.pitch = last = p.act ?? (w || last != null ? w || last : w);
      const c = txt(p.m, 'waypointPoiPoint').split(',').map(parseFloat); let poi = null;
      if (mode === 'towardPOI' && c.length > 1 && (c[0] || c[1]) && c.slice(0, 2).every(isFinite)) {
        poi = { lat: c[0], lon: c[1], h: isFinite(c[2]) ? c[2] : null }; const r = { ...poi, lat: c[1], lon: c[0] }; if (dist(p, poi) > 5000 && dist(p, r) < 5000) poi = r;
        if (!pois.some(x => dist(x, poi) < .5 && x.h === poi.h)) pois.push(poi);
      }
      if (poi) { p.yaw = course(p, poi); if (p.h != null && poi.h != null) p.pitch = -Math.atan2(p.h - poi.h, dist(p, poi)) / R; }   // în acest mod DJI Fly ține camera pe țintă
      else if (mode === 'followWayline') p.yaw = q && dist(p, q) > .1 ? course(p, q) : o ? (dist(o, p) > .1 ? course(o, p) : o.yaw) : null;
      else if (mode === 'smoothTransition' || mode === 'fixed' && txt(p.m, 'waypointHeadingAngleEnable') === '1') p.yaw = num(p.m, 'waypointHeadingAngle');
      else manual = true;
      if (p.turn != null) p.yaw = p.turn;
    });
    const hm = txt(root, 'executeHeightMode') || txt(root, 'heightMode') || 'relativeToStartPoint';
    const mode = /relativeToStart/i.test(hm) ? 'start' : /EGM96/i.test(hm) ? 'msl' : /surface|ground/i.test(hm) ? 'sol' : 'alt';
    const pts = raw.map(({ m, act, turn, ...p }) => ({ ...p, h: mode === 'alt' ? null : p.h })), tpl = tk && wk ? parse(f[tk]) : doc;
    return { pts, pois: mode === 'start' ? pois : [], mode, noH: pts.filter(p => p.h == null).length, global: num(tpl, 'globalHeight'), photos: photosAt.size, interval, video, manual, more: folders.length > 1, noWay: !wk,
      time: num(root, 'duration') || null, dist: pts.reduce((s, p, i) => i ? s + Math.hypot(dist(pts[i - 1], p), (p.h ?? 0) - (pts[i - 1].h ?? 0)) : 0, 0) };
  }
  /** Vârfurile câmpului vizual (4:3) la adâncimea D, în metri est, nord, sus față de dronă. Ultimul e axul. */
  function cone(yaw, pitch, D) {
    const y = yaw * R, t = pitch * R, f = [Math.sin(y) * Math.cos(t), Math.cos(y) * Math.cos(t), Math.sin(t)], r = [Math.cos(y), -Math.sin(y), 0], u = [-Math.sin(y) * Math.sin(t), -Math.cos(y) * Math.sin(t), Math.cos(t)];
    return [[-1, 1], [1, 1], [1, -1], [-1, -1], [0, 0]].map(([a, b]) => f.map((_, i) => D * (f[i] + a * DR.lat / 2 * r[i] + b * DR.lung / 2 * u[i])));
  }
  return { read, unzip, cone, dist };
})();
if (typeof module !== 'undefined') module.exports = Citeste;
